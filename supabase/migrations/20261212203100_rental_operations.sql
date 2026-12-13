-- Physical rental operations, separate from platform commission and payment status.
create table private.rental_handovers (
 id uuid primary key default gen_random_uuid(),host_id uuid not null references public.profiles(id) on delete cascade,
 booking_id uuid not null,source text not null check(source in ('platform','manual')),
 code text not null,title text not null,due_at timestamptz not null,
 picked_at timestamptz not null default clock_timestamp(),returned_at timestamptz,
 pickup_condition text not null check(length(btrim(pickup_condition)) between 1 and 1000),
 return_condition text check(length(return_condition)<=1000),
 currency text not null check(currency in ('EUR','RSD')),
 deposit_received numeric(14,2) not null check(deposit_received>=0 and deposit_received::text not in ('NaN','Infinity','-Infinity')),
 deposit_returned numeric(14,2),deposit_retained numeric(14,2),deposit_note text,deposit_settled_at timestamptz,
 check(deposit_returned is null or deposit_returned>=0),check(deposit_retained is null or deposit_retained>=0),
 unique(source,booking_id)
);
create table private.rental_handover_items (
 handover_id uuid not null references private.rental_handovers(id) on delete cascade,
 unit_id uuid not null references private.host_resource_units(id) on delete restrict,unit_name text not null,
 primary key(handover_id,unit_id)
);
create table private.resource_service_records (
 id uuid primary key default gen_random_uuid(),host_id uuid not null,unit_id uuid not null,
 reason text not null check(length(btrim(reason)) between 1 and 500),opened_at timestamptz not null default clock_timestamp(),
 closed_at timestamptz,resolution text check(length(resolution)<=1000),
 foreign key(host_id,unit_id) references private.host_resource_units(host_id,id)
);
create unique index service_one_open_per_unit on private.resource_service_records(unit_id) where closed_at is null;
create index handover_items_unit on private.rental_handover_items(unit_id);
alter table private.rental_handovers enable row level security;
revoke all on private.rental_handovers from public,anon,authenticated;
alter table private.rental_handover_items enable row level security;
revoke all on private.rental_handover_items from public,anon,authenticated;
alter table private.resource_service_records enable row level security;
revoke all on private.resource_service_records from public,anon,authenticated;
create or replace function private.free_resource_units(p_pool uuid,p_start timestamptz,p_end timestamptz)
returns setof uuid language sql stable security definer set search_path='' as $$
 select u.id from private.host_resource_units u
 left join public.host_team_members m on m.id=u.member_id and m.host_id=u.host_id
 where u.pool_id=p_pool and u.active and (u.member_id is null or m.is_active)
 and (
 (u.opens is null and u.weekdays @> array[1,2,3,4,5,6,7])
 or ((p_start at time zone 'Europe/Belgrade')::date=((p_end-interval '1 microsecond') at time zone 'Europe/Belgrade')::date
 and extract(isodow from p_start at time zone 'Europe/Belgrade')::integer=any(u.weekdays)
 and (u.opens is null or ((p_start at time zone 'Europe/Belgrade')::time>=u.opens
 and (p_end at time zone 'Europe/Belgrade')::date=(p_start at time zone 'Europe/Belgrade')::date
 and (p_end at time zone 'Europe/Belgrade')::time<=u.closes)))
 )
 and not exists(select 1 from private.host_resource_blocks b where b.unit_id=u.id and b.starts_at<p_end and b.ends_at>p_start)
 and not exists(select 1 from private.host_resource_allocations a where a.unit_id=u.id and a.active and a.starts_at<p_end and a.ends_at>p_start)
 and not exists(select 1 from private.rental_handover_items i join private.rental_handovers h on h.id=i.handover_id where i.unit_id=u.id and h.returned_at is null and (h.due_at<=now() or (h.picked_at<p_end and h.due_at>p_start)))
 and not exists(select 1 from private.resource_service_records s where s.unit_id=u.id and s.closed_at is null)
 order by u.id;
$$;
create function public.record_my_rental_pickup(p_booking uuid,p_source text,p_condition text,p_deposit numeric)
returns uuid language plpgsql security definer set search_path='' as $$
declare h uuid:=private.require_calendar_host(); b record; result uuid;
begin
 perform private.lock_host_resources(h);
 if p_source='platform' then
 select x.id,x.package_id,x.status,x.scheduled_start_at,x.scheduled_end_at,x.confirmation_code,x.currency,p.title into b
 from public.bookings x join public.packages p on p.id=x.package_id where x.id=p_booking and x.host_id=h and p.booking_category='rental';
 elsif p_source='manual' then
 select x.id,x.package_id,x.status,x.scheduled_start_at,x.scheduled_end_at,x.confirmation_code,x.currency,p.title into b
 from private.host_manual_bookings x join public.packages p on p.id=x.package_id where x.id=p_booking and x.host_id=h and p.booking_category='rental';
 else raise exception 'Nepoznat izvor rezervacije.'; end if;
 if not found or b.status not in ('approved','confirmed') or b.scheduled_start_at>clock_timestamp() or b.scheduled_end_at<=clock_timestamp() then raise exception 'Preuzimanje je dostupno samo tokom potvrđenog termina najma.'; end if;
 if p_deposit is null or p_deposit<0 or p_deposit>=1e12 or p_deposit::text in ('NaN','Infinity','-Infinity') or nullif(btrim(p_condition),'') is null then raise exception 'Proverite depozit i stanje opreme.'; end if;
 if exists(select 1 from private.host_resource_allocations a join private.rental_handover_items i on i.unit_id=a.unit_id join private.rental_handovers r on r.id=i.handover_id where a.host_id=h and a.booking_source=p_source and a.booking_id=p_booking and a.active and r.returned_at is null) then raise exception 'Dodeljena oprema još nije vraćena iz prethodnog najma.'; end if;
 if exists(select 1 from private.host_resource_allocations a join private.resource_service_records s on s.unit_id=a.unit_id where a.host_id=h and a.booking_source=p_source and a.booking_id=p_booking and a.active and s.closed_at is null) then raise exception 'Dodeljena oprema je na servisu.'; end if;
 insert into private.rental_handovers(host_id,booking_id,source,code,title,due_at,pickup_condition,currency,deposit_received)
 values(h,p_booking,p_source,b.confirmation_code,b.title,b.scheduled_end_at,btrim(p_condition),b.currency,round(p_deposit,2)) returning id into result;
 insert into private.rental_handover_items(handover_id,unit_id,unit_name)
 select result,u.id,u.name from private.host_resource_allocations a join private.host_resource_units u on u.id=a.unit_id and u.host_id=h join private.host_resource_pools p on p.id=u.pool_id and p.host_id=h
 where a.host_id=h and a.booking_source=p_source and a.booking_id=p_booking and a.active and p.kind in ('equipment','vehicle');
 return result;
end; $$;
create function public.record_my_rental_return(p_id uuid,p_condition text,p_service boolean)
returns boolean language plpgsql security definer set search_path='' as $$
declare h uuid:=private.require_calendar_host();
begin
 perform private.lock_host_resources(h);
 if nullif(btrim(p_condition),'') is null then raise exception 'Unesite stanje opreme pri vraćanju.'; end if;
 update private.rental_handovers set returned_at=clock_timestamp(),return_condition=btrim(p_condition) where id=p_id and host_id=h and returned_at is null;
 if not found then raise exception 'Najam nije otvoren.'; end if;
 if p_service then
 insert into private.resource_service_records(host_id,unit_id,reason)
 select h,i.unit_id,left(btrim(p_condition),500) from private.rental_handover_items i where i.handover_id=p_id
 on conflict(unit_id) where closed_at is null do nothing;
 end if;
 return true;
end; $$;
create function public.settle_my_rental_deposit(p_id uuid,p_returned numeric,p_retained numeric,p_note text)
returns boolean language plpgsql security definer set search_path='' as $$
declare h uuid:=private.require_calendar_host();
begin
 if p_returned is null or p_retained is null or p_returned<0 or p_retained<0 or p_returned::text in ('NaN','Infinity','-Infinity') or p_retained::text in ('NaN','Infinity','-Infinity') or length(coalesce(p_note,''))>1000 or (p_retained>0 and nullif(btrim(p_note),'') is null) then raise exception 'Proverite iznose i razlog zadržavanja.'; end if;
 update private.rental_handovers set deposit_returned=round(p_returned,2),deposit_retained=round(p_retained,2),deposit_note=nullif(btrim(p_note),''),deposit_settled_at=clock_timestamp()
 where id=p_id and host_id=h and returned_at is not null and deposit_settled_at is null and round(p_returned,2)+round(p_retained,2)=deposit_received;
 if not found then raise exception 'Depozit nije otvoren ili zbir ne odgovara primljenom iznosu.'; end if;
 return true;
end; $$;
create function public.open_my_resource_service(p_unit uuid,p_reason text)
returns uuid language plpgsql security definer set search_path='' as $$
declare h uuid:=private.require_calendar_host();result uuid;
begin
 perform private.lock_host_resources(h);
 if not exists(select 1 from private.host_resource_units u join private.host_resource_pools p on p.id=u.pool_id where u.id=p_unit and u.host_id=h and p.kind in ('equipment','vehicle')) then raise exception 'Oprema nije dostupna.'; end if;
 insert into private.resource_service_records(host_id,unit_id,reason) values(h,p_unit,btrim(p_reason)) returning id into result;return result;
end; $$;
create function public.close_my_resource_service(p_id uuid,p_resolution text)
returns boolean language plpgsql security definer set search_path='' as $$
declare h uuid:=private.require_calendar_host();
begin
 perform private.lock_host_resources(h);
 if nullif(btrim(p_resolution),'') is null then raise exception 'Unesite opis izvršenog servisa.'; end if;
 update private.resource_service_records set closed_at=clock_timestamp(),resolution=btrim(p_resolution) where id=p_id and host_id=h and closed_at is null;return found;
end; $$;
create function public.get_my_rental_operations()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare h uuid:=private.require_calendar_host();
begin
 return jsonb_build_object(
 'eligible',coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'source',b.source,'code',b.code,'title',p.title,'start',b.scheduled_start_at,'end',b.scheduled_end_at,'currency',b.currency) order by b.scheduled_start_at)
 from (select id,package_id,host_id,status,scheduled_start_at,scheduled_end_at,confirmation_code as code,currency,'platform'::text as source from public.bookings where host_id=h
 union all select id,package_id,host_id,status,scheduled_start_at,scheduled_end_at,confirmation_code,currency,'manual'::text from private.host_manual_bookings where host_id=h) b
 join public.packages p on p.id=b.package_id and p.host_id=h
 where p.booking_category='rental' and b.status in ('approved','confirmed') and b.scheduled_end_at>now() and not exists(select 1 from private.rental_handovers r where r.booking_id=b.id and r.source=b.source)),'[]'::jsonb),
 'handovers',coalesce((select jsonb_agg(to_jsonb(r)||jsonb_build_object('items',coalesce((select jsonb_agg(i.unit_name) from private.rental_handover_items i where i.handover_id=r.id),'[]'::jsonb)) order by r.picked_at desc) from private.rental_handovers r where r.host_id=h),'[]'::jsonb),
 'assets',coalesce((select jsonb_agg(jsonb_build_object('id',u.id,'name',u.name) order by u.name) from private.host_resource_units u join private.host_resource_pools p on p.id=u.pool_id where u.host_id=h and p.kind in ('equipment','vehicle')),'[]'::jsonb),
 'service',coalesce((select jsonb_agg(to_jsonb(s)||jsonb_build_object('unit_name',u.name,'future_assignments',(select count(*) from private.host_resource_allocations a where a.unit_id=s.unit_id and a.active and a.ends_at>now())) order by s.opened_at desc) from private.resource_service_records s join private.host_resource_units u on u.id=s.unit_id and u.host_id=h where s.host_id=h),'[]'::jsonb)
 );
end; $$;
revoke all on function public.record_my_rental_pickup(uuid,text,text,numeric) from public,anon,authenticated;
grant execute on function public.record_my_rental_pickup(uuid,text,text,numeric) to authenticated;
revoke all on function public.record_my_rental_return(uuid,text,boolean) from public,anon,authenticated;
grant execute on function public.record_my_rental_return(uuid,text,boolean) to authenticated;
revoke all on function public.settle_my_rental_deposit(uuid,numeric,numeric,text) from public,anon,authenticated;
grant execute on function public.settle_my_rental_deposit(uuid,numeric,numeric,text) to authenticated;
revoke all on function public.open_my_resource_service(uuid,text) from public,anon,authenticated;
grant execute on function public.open_my_resource_service(uuid,text) to authenticated;
revoke all on function public.close_my_resource_service(uuid,text) from public,anon,authenticated;
grant execute on function public.close_my_resource_service(uuid,text) to authenticated;
revoke all on function public.get_my_rental_operations() from public,anon,authenticated;
grant execute on function public.get_my_rental_operations() to authenticated;
