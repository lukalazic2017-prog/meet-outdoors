create extension if not exists pg_net with schema extensions;
create table private.booking_email_dispatch_tokens (
 token_hash bytea primary key,
 purpose text not null check(purpose in ('run','probe')),
 expires_at timestamptz not null
);
alter table private.booking_email_dispatch_tokens enable row level security;
revoke all on private.booking_email_dispatch_tokens from public,anon,authenticated;
create function public.consume_booking_email_dispatch(p_token text)
returns text language plpgsql security definer set search_path='' as $$
declare v text;
begin
 if p_token is null or p_token !~ '^[0-9a-f]{64}$' then return null; end if;
 delete from private.booking_email_dispatch_tokens
 where token_hash=extensions.digest(p_token,'sha256') and expires_at>now()
 returning purpose into v;
 return v;
end; $$;
revoke all on function public.consume_booking_email_dispatch(text) from public,anon,authenticated;
grant execute on function public.consume_booking_email_dispatch(text) to service_role;
create function private.dispatch_booking_email(p_probe boolean default false)
returns bigint language plpgsql security definer set search_path='' as $$
declare token text; request_id bigint;
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('booking-email-dispatch',0));
 delete from private.booking_email_dispatch_tokens where expires_at<=now();
 if not p_probe and not exists(select 1 from private.booking_email_outbox where (state='queued' and next_attempt_at<=now()) or (state='sending' and leased_until<now())) then return null; end if;
 token:=encode(extensions.gen_random_bytes(32),'hex');
 insert into private.booking_email_dispatch_tokens values(extensions.digest(token,'sha256'),case when p_probe then 'probe' else 'run' end,now()+interval '3 minutes');
 select net.http_post(url:='https://gvdhpruhnwzsnrjeekmd.supabase.co/functions/v1/booking-email',headers:=jsonb_build_object('Content-Type','application/json','X-Booking-Dispatch',token),body:='{}'::jsonb,timeout_milliseconds:=90000) into request_id;
 return request_id;
end; $$;
revoke all on function private.dispatch_booking_email(boolean) from public,anon,authenticated;
-- Restrict queued request headers to privileged database roles.
revoke all on net.http_request_queue from public,anon,authenticated;
revoke all on net._http_response from public,anon,authenticated;
