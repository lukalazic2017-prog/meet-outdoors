-- Shared resources: individually scheduled staff/equipment, grouped into interchangeable pools.
create table private.host_resource_pools (
 id uuid primary key default gen_random_uuid(),
 host_id uuid not null references public.profiles(id) on delete cascade,
 name text not null check(char_length(btrim(name)) between 1 and 100),
 kind text not null check(kind in ('staff','equipment','vehicle','space')),
 unique(host_id,id),unique(host_id,name)
);
create table private.host_resource_units (
 id uuid primary key default gen_random_uuid(),
 host_id uuid not null, pool_id uuid not null,
 name text not null check(char_length(btrim(name)) between 1 and 100),
 member_id uuid unique references public.host_team_members(id) on delete restrict,
 active boolean not null default true,
 weekdays integer[] not null default array[1,2,3,4,5,6,7] check(cardinality(weekdays) between 1 and 7 and weekdays <@ array[1,2,3,4,5,6,7] and array_position(weekdays,null) is null),
 opens time, closes time,
 check((opens is null and closes is null) or (opens is not null and closes is not null and closes>opens)),
 foreign key(host_id,pool_id) references private.host_resource_pools(host_id,id),
 unique(host_id,id),unique(pool_id,name)
);
create table private.host_resource_blocks (
 id uuid primary key default gen_random_uuid(),host_id uuid not null,unit_id uuid not null,
 starts_at timestamptz not null,ends_at timestamptz not null check(ends_at>starts_at),
 reason text not null check(char_length(btrim(reason)) between 1 and 200),
 foreign key(host_id,unit_id) references private.host_resource_units(host_id,id)
);
create table private.host_resource_requirements (
 host_id uuid not null,package_id uuid not null references public.packages(id) on delete cascade,
 pool_id uuid not null,units integer not null check(units between 1 and 100),
 mode text not null check(mode in ('fixed','per_quantity')),
 primary key(package_id,pool_id),
 foreign key(host_id,pool_id) references private.host_resource_pools(host_id,id)
);
create table private.host_resource_allocations (
 id uuid primary key default gen_random_uuid(),host_id uuid not null,unit_id uuid not null,
 booking_id uuid not null,booking_source text not null check(booking_source in ('platform','manual')),
 package_id uuid not null references public.packages(id) on delete restrict,
 starts_at timestamptz not null,ends_at timestamptz not null check(ends_at>starts_at),
 active boolean not null default true,created_at timestamptz not null default now(),
 foreign key(host_id,unit_id) references private.host_resource_units(host_id,id)
);
create unique index resource_active_allocation_unique on private.host_resource_allocations(booking_source,booking_id,unit_id) where active;
create index resource_allocations_overlap_idx on private.host_resource_allocations(unit_id,starts_at,ends_at) where active;
create index resource_blocks_overlap_idx on private.host_resource_blocks(unit_id,starts_at,ends_at);
alter table private.host_resource_pools enable row level security;
revoke all on private.host_resource_pools from public,anon,authenticated;
alter table private.host_resource_units enable row level security;
revoke all on private.host_resource_units from public,anon,authenticated;
alter table private.host_resource_blocks enable row level security;
revoke all on private.host_resource_blocks from public,anon,authenticated;
alter table private.host_resource_requirements enable row level security;
revoke all on private.host_resource_requirements from public,anon,authenticated;
alter table private.host_resource_allocations enable row level security;
revoke all on private.host_resource_allocations from public,anon,authenticated;
create function private.lock_host_resources(p_host uuid) returns void language sql volatile set search_path='' as $$
 select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('host-resources:'||p_host::text,0));
$$;
create function private.free_resource_units(p_pool uuid,p_start timestamptz,p_end timestamptz)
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
 order by u.id;
$$;
create function private.limit_by_shared_resources(p_package uuid,p_start timestamptz,p_end timestamptz,p_capacity integer)
returns integer language plpgsql stable security definer set search_path='' as $$
declare r record;n integer;cap integer:=p_capacity;
begin
 for r in select * from private.host_resource_requirements where package_id=p_package loop
 select count(*) into n from private.free_resource_units(r.pool_id,p_start,p_end);
 if r.mode='fixed' then if n<r.units then return 0; end if;
 else cap:=least(cap,n/r.units); end if;
 end loop;
 return cap;
end; $$;
CREATE OR REPLACE FUNCTION private.get_available_shared_capacity(p_package_id uuid, p_start_at timestamp with time zone, p_end_at timestamp with time zone)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_package public.packages%ROWTYPE;
    v_resource_key text;
    v_capacity integer;
    v_reserved bigint;
    v_capacity_mode text;
BEGIN

    IF p_start_at IS NULL
       OR p_end_at IS NULL
       OR NOT isfinite(p_start_at)
       OR NOT isfinite(p_end_at)
       OR p_end_at <= p_start_at
    THEN
        RAISE EXCEPTION 'Neispravan termin.';
    END IF;

    SELECT *
    INTO v_package
    FROM public.packages
    WHERE id = p_package_id
    AND is_active = true;

    IF NOT FOUND THEN
        RETURN 0;
    END IF;

    IF private.has_host_availability_block(p_package_id, p_start_at, p_end_at) THEN RETURN 0; END IF;
    IF NOT private.booking_weekly_hours_allow(p_package_id,p_start_at,p_end_at) THEN RETURN 0; END IF;
    v_resource_key :=
        private.get_booking_resource_key(p_package_id);

    CASE v_package.booking_category

        WHEN 'adventure' THEN

            v_capacity := v_package.capacity;

        WHEN 'accommodation' THEN

            IF v_package.accommodation_unit_id IS NOT NULL THEN

                SELECT booking_capacity
                INTO v_capacity
                FROM public.accommodation_units
                WHERE id = v_package.accommodation_unit_id;

            ELSE

                SELECT booking_capacity
                INTO v_capacity
                FROM public.host_accommodations
                WHERE id = v_package.accommodation_id;

            END IF;

        WHEN 'service', 'rental' THEN

            SELECT capacity_mode, booking_capacity
            INTO v_capacity_mode, v_capacity
            FROM public.host_offers
            WHERE id = v_package.offer_id;

            IF v_capacity_mode = 'independent'
               AND v_package.offer_variant_id IS NOT NULL
            THEN

                SELECT quantity
                INTO v_capacity
                FROM public.host_offer_variants
                WHERE id = v_package.offer_variant_id;

            END IF;

        ELSE

            RETURN 0;

    END CASE;

    IF v_capacity IS NULL OR v_capacity < 1 THEN
        RETURN 0;
    END IF;

    WITH overlapping AS (

        SELECT
            b.scheduled_start_at AS start_at,
            b.scheduled_end_at AS end_at,

            CASE
                WHEN p.booking_category = 'adventure'
                THEN b.guests
                ELSE coalesce(b.quantity, 1)
            END AS reserved_quantity

        FROM private.capacity_booking_rows b

        JOIN public.packages p
            ON p.id = b.package_id

        WHERE b.status IN (
            'pending',
            'approved',
            'confirmed'
        )

        AND b.scheduled_start_at < p_end_at
        AND b.scheduled_end_at > p_start_at

        AND private.get_booking_resource_key(p.id)
            = v_resource_key

    ),

    checkpoints AS (

        SELECT p_start_at AS moment

        UNION

        SELECT start_at
        FROM overlapping
        WHERE start_at > p_start_at
        AND start_at < p_end_at

    ),

    occupancy AS (

        SELECT
            c.moment,
            coalesce(
                sum(o.reserved_quantity), 0
            ) AS reserved

        FROM checkpoints c

        LEFT JOIN overlapping o
            ON o.start_at <= c.moment
            AND o.end_at > c.moment

        GROUP BY c.moment

    )

    SELECT coalesce(max(reserved), 0)
    INTO v_reserved
    FROM occupancy;

    RETURN private.limit_by_shared_resources(p_package_id,p_start_at,p_end_at,greatest(v_capacity::bigint-v_reserved,0)::integer);

END;
$function$;
-- Bookings reserve all required pools atomically. No partial assignment survives a failed transaction.
create function private.sync_resource_allocations() returns trigger
language plpgsql security definer set search_path='' as $$
declare src text:=case when TG_TABLE_NAME='bookings' then 'platform' else 'manual' end;
 r record; u uuid; need bigint; assigned integer; qty integer; was_active boolean:=false;
begin
 if TG_OP='DELETE' then
  perform private.lock_host_resources(old.host_id);
  update private.host_resource_allocations set active=false where booking_source=src and booking_id=old.id and active;
  return old;
 end if;
 if TG_OP='UPDATE' then
  was_active:=coalesce(old.status in ('pending','approved','confirmed'),false);
  if was_active and new.status in ('pending','approved','confirmed') and old.package_id=new.package_id and old.scheduled_start_at is not distinct from new.scheduled_start_at and old.scheduled_end_at is not distinct from new.scheduled_end_at and old.guests is not distinct from new.guests and old.quantity is not distinct from new.quantity then return new; end if;
 end if;
 if new.host_id is null then return new; end if;
 perform private.lock_host_resources(new.host_id);
 update private.host_resource_allocations set active=false where booking_source=src and booking_id=new.id and active;
 if new.status is null or new.status not in ('pending','approved','confirmed') then return new; end if;
 select case when p.booking_category='adventure' then new.guests else new.quantity end into qty from public.packages p where p.id=new.package_id and p.host_id=new.host_id;
 for r in select * from private.host_resource_requirements where package_id=new.package_id and host_id=new.host_id order by pool_id loop
  need:=r.units::bigint*case when r.mode='per_quantity' then greatest(coalesce(qty,1),1) else 1 end;
  if need>10000 or new.scheduled_start_at is null or new.scheduled_end_at is null then raise exception 'Neispravna potreba za resursima.'; end if;
  assigned:=0;
  for u in select x from private.free_resource_units(r.pool_id,new.scheduled_start_at,new.scheduled_end_at) x limit need loop
   insert into private.host_resource_allocations(host_id,unit_id,booking_id,booking_source,package_id,starts_at,ends_at)
   values(new.host_id,u,new.id,src,new.package_id,new.scheduled_start_at,new.scheduled_end_at);
   assigned:=assigned+1;
  end loop;
  if assigned<need then raise exception 'Nema dovoljno slobodnih instruktora ili opreme za ovaj termin.' using errcode='PT409'; end if;
 end loop;
 return new;
end; $$;
create trigger sync_platform_resources after insert or update of status,scheduled_start_at,scheduled_end_at,quantity,guests or delete on public.bookings for each row execute function private.sync_resource_allocations();
create trigger sync_manual_resources after insert or update of status,scheduled_start_at,scheduled_end_at,quantity,guests or delete on private.host_manual_bookings for each row execute function private.sync_resource_allocations();

create function public.save_my_resource_pool(p_id uuid,p_name text,p_kind text)
returns uuid language plpgsql security definer set search_path='' as $$
declare h uuid:=private.require_calendar_host(); result uuid;
begin
 perform private.lock_host_resources(h);
 if p_id is null then insert into private.host_resource_pools(host_id,name,kind) values(h,btrim(p_name),p_kind) returning id into result;
 else update private.host_resource_pools set name=btrim(p_name) where id=p_id and host_id=h and kind=p_kind returning id into result;
 if not found then raise exception 'Grupa nije dostupna.'; end if; end if;
 return result;
end; $$;
create function public.save_my_resource_unit(p_id uuid,p_pool uuid,p_name text,p_member uuid,p_active boolean,p_days integer[],p_opens time,p_closes time)
returns uuid language plpgsql security definer set search_path='' as $$
declare h uuid:=private.require_calendar_host(); k text; result uuid;
begin
 perform private.lock_host_resources(h);
 select kind into k from private.host_resource_pools where id=p_pool and host_id=h;
 if not found then raise exception 'Grupa nije dostupna.'; end if;
 if (k='staff')<>(p_member is not null) or (p_member is not null and not exists(select 1 from public.host_team_members where id=p_member and host_id=h and is_active)) then raise exception 'Izaberite aktivnog člana svog tima.'; end if;
 if p_id is null then
 insert into private.host_resource_units(host_id,pool_id,name,member_id,active,weekdays,opens,closes) values(h,p_pool,btrim(p_name),p_member,p_active,p_days,p_opens,p_closes) returning id into result;
 else
 if exists(select 1 from private.host_resource_allocations where unit_id=p_id and host_id=h and active and ends_at>now()) then raise exception 'Prvo preraspodelite buduće rezervacije ovog resursa.'; end if;
 update private.host_resource_units set name=btrim(p_name),active=p_active,weekdays=p_days,opens=p_opens,closes=p_closes where id=p_id and host_id=h and pool_id=p_pool and member_id is not distinct from p_member returning id into result;
 if not found then raise exception 'Resurs nije dostupan.'; end if; end if;
 return result;
end; $$;
create function public.set_my_resource_requirement(p_package uuid,p_pool uuid,p_units integer,p_mode text)
returns boolean language plpgsql security definer set search_path='' as $$
declare h uuid:=private.require_calendar_host();
begin
 perform 1 from public.packages where id=p_package and host_id=h for update;
 if not found then raise exception 'Ponuda nije dostupna.'; end if;
 perform private.lock_host_resources(h);
 if not exists(select 1 from private.host_resource_pools where id=p_pool and host_id=h) then raise exception 'Grupa nije dostupna.'; end if;
 if exists(select 1 from private.capacity_booking_rows where package_id=p_package and host_id=h and status in ('pending','approved','confirmed') and scheduled_end_at>now()) then raise exception 'Prvo završite ili otkažite aktivne rezervacije ponude.'; end if;
 if p_units=0 then delete from private.host_resource_requirements where package_id=p_package and pool_id=p_pool and host_id=h;
 else insert into private.host_resource_requirements(host_id,package_id,pool_id,units,mode) values(h,p_package,p_pool,p_units,p_mode) on conflict(package_id,pool_id) do update set units=excluded.units,mode=excluded.mode; end if;
 return true;
end; $$;
create function public.add_my_resource_block(p_unit uuid,p_start timestamp,p_end timestamp,p_reason text)
returns uuid language plpgsql security definer set search_path='' as $$
declare h uuid:=private.require_calendar_host();s timestamptz:=p_start at time zone 'Europe/Belgrade';e timestamptz:=p_end at time zone 'Europe/Belgrade';result uuid;
begin
 perform private.lock_host_resources(h);
 if not exists(select 1 from private.host_resource_units where id=p_unit and host_id=h) or s is null or e is null or not isfinite(s) or not isfinite(e) or e<=s or e<=now() or e-s>interval '366 days' then raise exception 'Neispravan resurs ili termin.'; end if;
 if exists(select 1 from private.host_resource_allocations where unit_id=p_unit and active and starts_at<e and ends_at>s) then raise exception 'Resurs već ima rezervaciju u tom terminu.'; end if;
 insert into private.host_resource_blocks(host_id,unit_id,starts_at,ends_at,reason) values(h,p_unit,s,e,btrim(p_reason)) returning id into result;return result;
end; $$;
create function public.remove_my_resource_block(p_id uuid) returns boolean language plpgsql security definer set search_path='' as $$
declare h uuid:=private.require_calendar_host();
begin perform private.lock_host_resources(h);delete from private.host_resource_blocks where id=p_id and host_id=h;return found;end; $$;
create function public.reassign_my_resource(p_id uuid,p_unit uuid) returns boolean language plpgsql security definer set search_path='' as $$
declare h uuid:=private.require_calendar_host();a private.host_resource_allocations%rowtype;pool uuid;
begin
 perform private.lock_host_resources(h);
 select * into a from private.host_resource_allocations where id=p_id and host_id=h and active and starts_at>now();
 if not found then raise exception 'Dodela više nije dostupna.'; end if;
 select pool_id into pool from private.host_resource_units where id=a.unit_id and host_id=h;
 if p_unit=a.unit_id then return true; end if;
 if not exists(select 1 from private.free_resource_units(pool,a.starts_at,a.ends_at) x where x=p_unit) then raise exception 'Izabrani resurs nije slobodan u tom terminu.'; end if;
 update private.host_resource_allocations set active=false where id=a.id;
 insert into private.host_resource_allocations(host_id,unit_id,booking_id,booking_source,package_id,starts_at,ends_at) values(h,p_unit,a.booking_id,a.booking_source,a.package_id,a.starts_at,a.ends_at);
 return true;
end; $$;
create function private.guard_team_resource_change() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if old.is_active and not new.is_active then
 perform private.lock_host_resources(old.host_id);
 if exists(select 1 from private.host_resource_units u join private.host_resource_allocations a on a.unit_id=u.id where u.member_id=old.id and a.active and a.ends_at>now()) then raise exception 'Član tima ima buduće dodeljene termine.'; end if; end if;
 return new;
end; $$;
create trigger guard_team_resource_change before update of is_active on public.host_team_members for each row execute function private.guard_team_resource_change();
create function public.get_my_resource_workspace()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare h uuid:=private.require_calendar_host();
begin
 return jsonb_build_object(
 'pools',coalesce((select jsonb_agg(to_jsonb(p) order by p.name) from private.host_resource_pools p where p.host_id=h),'[]'::jsonb),
 'units',coalesce((select jsonb_agg(to_jsonb(u) order by u.name) from private.host_resource_units u where u.host_id=h),'[]'::jsonb),
 'blocks',coalesce((select jsonb_agg(to_jsonb(b) order by b.starts_at) from private.host_resource_blocks b where b.host_id=h and b.ends_at>=now()-interval '30 days'),'[]'::jsonb),
 'requirements',coalesce((select jsonb_agg(to_jsonb(r)) from private.host_resource_requirements r where r.host_id=h),'[]'::jsonb),
 'members',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'name',m.full_name,'active',m.is_active) order by m.full_name) from public.host_team_members m where m.host_id=h),'[]'::jsonb),
 'packages',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'title',p.title,'category',p.booking_category) order by p.title) from public.packages p where p.host_id=h and p.is_active),'[]'::jsonb),
 'allocations',coalesce((select jsonb_agg(to_jsonb(a)||jsonb_build_object('title',p.title,'code',coalesce(b.confirmation_code,m.confirmation_code)) order by a.starts_at) from private.host_resource_allocations a join public.packages p on p.id=a.package_id left join public.bookings b on a.booking_source='platform' and b.id=a.booking_id left join private.host_manual_bookings m on a.booking_source='manual' and m.id=a.booking_id where a.host_id=h and a.active and a.ends_at>=now()-interval '30 days'),'[]'::jsonb)
 );
end; $$;
revoke all on function public.save_my_resource_pool(uuid,text,text) from public,anon,authenticated;
grant execute on function public.save_my_resource_pool(uuid,text,text) to authenticated;
revoke all on function public.save_my_resource_unit(uuid,uuid,text,uuid,boolean,integer[],time,time) from public,anon,authenticated;
grant execute on function public.save_my_resource_unit(uuid,uuid,text,uuid,boolean,integer[],time,time) to authenticated;
revoke all on function public.set_my_resource_requirement(uuid,uuid,integer,text) from public,anon,authenticated;
grant execute on function public.set_my_resource_requirement(uuid,uuid,integer,text) to authenticated;
revoke all on function public.add_my_resource_block(uuid,timestamp,timestamp,text) from public,anon,authenticated;
grant execute on function public.add_my_resource_block(uuid,timestamp,timestamp,text) to authenticated;
revoke all on function public.remove_my_resource_block(uuid) from public,anon,authenticated;
grant execute on function public.remove_my_resource_block(uuid) to authenticated;
revoke all on function public.reassign_my_resource(uuid,uuid) from public,anon,authenticated;
grant execute on function public.reassign_my_resource(uuid,uuid) to authenticated;
revoke all on function public.get_my_resource_workspace() from public,anon,authenticated;
grant execute on function public.get_my_resource_workspace() to authenticated;
revoke all on function private.lock_host_resources(uuid) from public,anon,authenticated;
revoke all on function private.free_resource_units(uuid,timestamptz,timestamptz) from public,anon,authenticated;
revoke all on function private.limit_by_shared_resources(uuid,timestamptz,timestamptz,integer) from public,anon,authenticated;
revoke all on function private.sync_resource_allocations() from public,anon,authenticated;
revoke all on function private.guard_team_resource_change() from public,anon,authenticated;

-- Reveal only the assigned public-facing staff identity to the authenticated guest.
create function public.get_my_booking_assigned_staff(p_booking_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=auth.uid();
begin
 if u is null or not exists(select 1 from public.bookings b where b.id=p_booking_id and b.user_id=u and b.status in ('approved','confirmed')) then return '[]'::jsonb; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'name',m.full_name,'role',m.role_name,'photo_path',case when m.public_visible then m.photo_path else null end) order by m.full_name)
 from private.host_resource_allocations a join private.host_resource_units ru on ru.id=a.unit_id and ru.host_id=a.host_id join public.host_team_members m on m.id=ru.member_id and m.host_id=a.host_id
 where a.booking_id=p_booking_id and a.booking_source='platform' and a.active),'[]'::jsonb);
end; $$;
revoke all on function public.get_my_booking_assigned_staff(uuid) from public,anon,authenticated;
grant execute on function public.get_my_booking_assigned_staff(uuid) to authenticated;
