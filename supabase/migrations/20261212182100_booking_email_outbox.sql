-- Queue booking emails in the booking transaction; delivery is separate.
create table private.booking_email_outbox (
 id uuid primary key default gen_random_uuid(),
 booking_id uuid not null references public.bookings(id) on delete cascade,
 recipient_role text not null check(recipient_role in ('guest','host')),
 recipient text not null,
 event_status text not null check(event_status in ('pending','approved','confirmed','cancelled','rejected','expired')),
 document jsonb not null,
 state text not null default 'queued' check(state in ('queued','sending','accepted','failed','review')),
 attempts integer not null default 0,
 created_at timestamptz not null default now(),
 first_attempt_at timestamptz,
 next_attempt_at timestamptz not null default now(),
 lease uuid,
 leased_until timestamptz,
 provider_id text,
 error_code text,
 unique(booking_id,recipient_role,event_status)
);
alter table private.booking_email_outbox enable row level security;
revoke all on private.booking_email_outbox from public,anon,authenticated;
create index booking_email_queue_idx on private.booking_email_outbox(state,next_attempt_at);

create function private.enqueue_booking_email() returns trigger
language plpgsql security definer set search_path='' as $$
declare doc jsonb; person record;
begin
 if tg_op='UPDATE' then
  if old.status is not distinct from new.status then return new; end if;
 end if;
 if new.status not in ('pending','approved','confirmed','cancelled','rejected','expired') then return new; end if;
 select jsonb_build_object('id',new.id,'confirmation_code',new.confirmation_code,'status',new.status,
 'category',new.booking_category,'title',p.title,'host_name',h.full_name,'location',p.location,
 'start_at',new.scheduled_start_at,'end_at',new.scheduled_end_at,'timezone',coalesce(p.booking_timezone,'Europe/Belgrade'),
 'guests',new.guests,'quantity',new.quantity,'total',new.total_amount,'currency',new.currency,
 'response_deadline_at',new.response_deadline_at,'cancellation_deadline_at',new.cancellation_deadline_at)
 into doc from public.packages p join public.profiles h on h.id=new.host_id where p.id=new.package_id;
 if doc is null then return new; end if;
 for person in select v.role_name,u.email from (values ('guest',new.user_id),('host',new.host_id)) v(role_name,user_id)
 join auth.users u on u.id=v.user_id where u.email_confirmed_at is not null and u.email is not null
 and length(u.email)<=254 and u.email ~ '^[^[:space:]<>@]+@[^[:space:]<>@]+\.[^[:space:]<>@]+$'
 loop
  insert into private.booking_email_outbox(booking_id,recipient_role,recipient,event_status,document)
  values(new.id,person.role_name,person.email,new.status,doc) on conflict do nothing;
 end loop;
 return new;
end; $$;
revoke all on function private.enqueue_booking_email() from public,anon,authenticated;
create trigger queue_booking_email after insert or update of status on public.bookings
for each row execute function private.enqueue_booking_email();

-- Only a server-side worker can claim or finish messages. Stable provider key per row.
create function public.claim_booking_email()
returns jsonb language plpgsql security definer set search_path='' as $$
declare r private.booking_email_outbox%rowtype;
begin
 update private.booking_email_outbox set state='review',error_code='retry_window_expired'
 where state in ('queued','sending') and first_attempt_at<now()-interval '20 hours'
 and (leased_until is null or leased_until<now());
 select * into r from private.booking_email_outbox
 where ((state='queued' and next_attempt_at<=now()) or (state='sending' and leased_until<now()))
 and (first_attempt_at is null or first_attempt_at>=now()-interval '20 hours')
 order by created_at,id limit 1 for update skip locked;
 if not found then return null; end if;
 update private.booking_email_outbox set state='sending',lease=gen_random_uuid(),
 leased_until=now()+interval '2 minutes',attempts=attempts+1,first_attempt_at=coalesce(first_attempt_at,now())
 where id=r.id returning * into r;
 return jsonb_build_object('id',r.id,'lease',r.lease,'recipient',r.recipient,'recipient_role',r.recipient_role,'document',r.document);
end; $$;
revoke all on function public.claim_booking_email() from public,anon,authenticated;
grant execute on function public.claim_booking_email() to service_role;

create function public.finish_booking_email(p_id uuid,p_lease uuid,p_outcome text,p_provider_id text,p_error_code text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if p_outcome not in ('accepted','failed','retry') then raise exception 'Invalid outcome'; end if;
 update private.booking_email_outbox set state=case when p_outcome='retry' then 'queued' else p_outcome end,
 next_attempt_at=now()+interval '5 minutes',lease=null,leased_until=null,
 provider_id=left(p_provider_id,150),error_code=left(p_error_code,100)
 where id=p_id and lease=p_lease and state='sending';
 return found;
end; $$;
revoke all on function public.finish_booking_email(uuid,uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.finish_booking_email(uuid,uuid,text,text,text) to service_role;
