-- Operational CRM; external guests need not be MeetOutdoors accounts.
create table private.host_clients (
 id uuid primary key default gen_random_uuid(),
 host_id uuid not null references public.profiles(id) on delete cascade,
 full_name text not null check(char_length(btrim(full_name)) between 1 and 150),
 phone text check(char_length(phone)<=50),
 email text check(char_length(email)<=254),
 notes text check(char_length(notes)<=2000),
 archived_at timestamptz,
 created_at timestamptz not null default now(),
 unique(host_id,id)
);
create table private.host_manual_bookings (
 id uuid primary key default gen_random_uuid(),
 host_id uuid not null references public.profiles(id) on delete cascade,
 client_id uuid not null,
 package_id uuid not null references public.packages(id) on delete restrict,
 confirmation_code text not null default private.next_booking_confirmation_code() unique,
 scheduled_start_at timestamptz not null,
 scheduled_end_at timestamptz not null check(scheduled_end_at>scheduled_start_at),
 guests integer not null check(guests>0),
 quantity integer not null check(quantity>0),
 status text not null default 'confirmed' check(status in ('confirmed','cancelled','completed')),
 source text not null check(source in ('phone','instagram','walk_in','other')),
 total_amount numeric(14,2) not null check(total_amount>=0 and total_amount::text not in ('NaN','Infinity','-Infinity')),
 currency text not null check(currency in ('EUR','RSD')),
 note text check(char_length(note)<=2000),
 created_at timestamptz not null default now(),
 foreign key(host_id,client_id) references private.host_clients(host_id,id)
);
alter table private.host_clients enable row level security;
alter table private.host_manual_bookings enable row level security;
revoke all on private.host_clients,private.host_manual_bookings from public,anon,authenticated;
create index host_clients_owner_idx on private.host_clients(host_id,full_name);
create index host_manual_capacity_idx on private.host_manual_bookings(package_id,scheduled_start_at,scheduled_end_at) where status='confirmed';
create index host_manual_owner_idx on private.host_manual_bookings(host_id,scheduled_start_at desc);
-- No PII, no finance/commission path; only shared capacity and calendar consumers.
create view private.capacity_booking_rows as
 select id,host_id,package_id,scheduled_start_at,scheduled_end_at,guests,quantity,status,'platform'::text as source from public.bookings
 union all
 select id,host_id,package_id,scheduled_start_at,scheduled_end_at,guests,quantity,status,source from private.host_manual_bookings;
revoke all on private.capacity_booking_rows from public,anon,authenticated;
CREATE OR REPLACE FUNCTION private.guard_event_booking_integrity()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_package_id uuid;
    v_peak_reserved bigint;
BEGIN

    IF NEW.host_id IS DISTINCT FROM OLD.host_id THEN
        RAISE EXCEPTION
            'Vlasnik avanture ne moze se menjati.';
    END IF;

    IF NEW.capacity IS DISTINCT FROM OLD.capacity THEN

        SELECT p.id
        INTO v_package_id
        FROM public.packages p
        WHERE p.event_id = OLD.id
        FOR UPDATE;

        IF FOUND THEN

            WITH active_bookings AS (
                SELECT
                    scheduled_start_at,
                    scheduled_end_at,
                    guests
                FROM private.capacity_booking_rows
                WHERE package_id = v_package_id
                AND status IN (
                    'pending',
                    'approved',
                    'confirmed'
                )
                AND scheduled_end_at > now()
            ),
            occupancy AS (
                SELECT
                    a.scheduled_start_at,
                    sum(b.guests) AS reserved
                FROM active_bookings a
                JOIN active_bookings b
                    ON b.scheduled_start_at
                        <= a.scheduled_start_at
                    AND b.scheduled_end_at
                        > a.scheduled_start_at
                GROUP BY a.scheduled_start_at
            )
            SELECT coalesce(max(reserved), 0)
            INTO v_peak_reserved
            FROM occupancy;

            IF v_peak_reserved > 0
               AND coalesce(NEW.capacity, 0)
                   < v_peak_reserved
            THEN
                RAISE EXCEPTION
                    'Kapacitet ne moze biti manji od % rezervisanih mesta.',
                    v_peak_reserved;
            END IF;

        END IF;

    END IF;

    RETURN NEW;

END;
$function$;

CREATE OR REPLACE FUNCTION private.get_available_package_capacity(p_package_id uuid, p_start_at timestamp with time zone, p_end_at timestamp with time zone)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_capacity integer;
    v_category text;
    v_reserved bigint;
BEGIN

    IF p_start_at IS NULL
       OR p_end_at IS NULL
       OR NOT isfinite(p_start_at)
       OR NOT isfinite(p_end_at)
       OR p_end_at <= p_start_at
    THEN
        RAISE EXCEPTION 'Neispravan termin.';
    END IF;

    SELECT
        p.capacity,
        p.booking_category
    INTO
        v_capacity,
        v_category
    FROM public.packages p
    WHERE p.id = p_package_id
    AND p.is_active = true;

    IF NOT FOUND
       OR v_capacity IS NULL
       OR v_capacity < 1
    THEN
        RETURN 0;
    END IF;

    WITH overlapping AS (

        SELECT
            b.scheduled_start_at AS start_at,
            b.scheduled_end_at AS end_at,

            CASE
                WHEN v_category = 'adventure'
                THEN greatest(coalesce(b.guests, 1), 1)

                ELSE greatest(coalesce(b.quantity, 1), 1)

            END AS reserved_quantity

        FROM private.capacity_booking_rows b

        WHERE b.package_id = p_package_id

        AND b.status IN (
            'pending',
            'approved',
            'confirmed'
        )

        AND b.scheduled_start_at < p_end_at
        AND b.scheduled_end_at > p_start_at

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

    RETURN greatest(
        v_capacity::bigint - v_reserved,
        0
    )::integer;

END;
$function$;

CREATE OR REPLACE FUNCTION private.guard_offer_variant_capacity_changes()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN

    IF NEW.offer_id IS DISTINCT FROM OLD.offer_id
       OR NEW.host_id IS DISTINCT FROM OLD.host_id
    THEN
        RAISE EXCEPTION
            'Nije dozvoljena promena vlasnistva ili pripadnosti varijante.';
    END IF;

    IF NEW.quantity IS NOT DISTINCT FROM OLD.quantity THEN
        RETURN NEW;
    END IF;

    PERFORM pg_catalog.pg_advisory_xact_lock(
        pg_catalog.hashtextextended(
            'offer:' || OLD.offer_id::text,
            0
        )
    );

    PERFORM pg_catalog.pg_advisory_xact_lock(
        pg_catalog.hashtextextended(
            'offer_variant:' || OLD.id::text,
            0
        )
    );

    IF NEW.quantity IS NULL
       OR OLD.quantity IS NULL
       OR NEW.quantity < OLD.quantity
    THEN

        IF EXISTS (
            SELECT 1
            FROM private.capacity_booking_rows b
            JOIN public.packages p
                ON p.id = b.package_id
            WHERE p.offer_variant_id = OLD.id
            AND b.status IN (
                'pending',
                'approved',
                'confirmed'
            )
            AND (
                b.scheduled_end_at IS NULL
                OR b.scheduled_end_at > now()
            )
        )
        THEN
            RAISE EXCEPTION
                'Kolicinu nije moguce smanjiti ili ukloniti dok postoje aktivne rezervacije.';
        END IF;

    END IF;

    RETURN NEW;

END;
$function$;

CREATE OR REPLACE FUNCTION private.guard_offer_capacity_changes()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN

    IF NEW.booking_capacity IS NOT DISTINCT FROM OLD.booking_capacity
       AND NEW.capacity_mode IS NOT DISTINCT FROM OLD.capacity_mode
    THEN
        RETURN NEW;
    END IF;

    PERFORM pg_catalog.pg_advisory_xact_lock(
        pg_catalog.hashtextextended(
            'offer:' || OLD.id::text,
            0
        )
    );

    IF NEW.capacity_mode IS DISTINCT FROM OLD.capacity_mode
       OR NEW.booking_capacity < OLD.booking_capacity
    THEN

        IF EXISTS (
            SELECT 1
            FROM private.capacity_booking_rows b
            JOIN public.packages p
                ON p.id = b.package_id
            WHERE p.offer_id = OLD.id
            AND b.status IN (
                'pending',
                'approved',
                'confirmed'
            )
            AND (
                b.scheduled_end_at IS NULL
                OR b.scheduled_end_at > now()
            )
        )
        THEN
            RAISE EXCEPTION
                'Kapacitet ili rezim kapaciteta nije moguce promeniti dok postoje aktivne rezervacije.';
        END IF;

    END IF;

    RETURN NEW;

END;
$function$;

CREATE OR REPLACE FUNCTION private.guard_accommodation_capacity_changes()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN

    IF NEW.booking_capacity IS NOT DISTINCT FROM
       OLD.booking_capacity
    THEN
        RETURN NEW;
    END IF;

    PERFORM pg_catalog.pg_advisory_xact_lock(
        pg_catalog.hashtextextended(
            'accommodation:' || OLD.id::text,
            0
        )
    );

    IF NEW.booking_capacity < OLD.booking_capacity THEN

        IF EXISTS (
            SELECT 1
            FROM private.capacity_booking_rows b
            JOIN public.packages p
                ON p.id = b.package_id
            WHERE p.accommodation_id = OLD.id
            AND b.status IN (
                'pending',
                'approved',
                'confirmed'
            )
            AND (
                b.scheduled_end_at IS NULL
                OR b.scheduled_end_at > now()
            )
        )
        THEN
            RAISE EXCEPTION
                'Kapacitet smestaja nije moguce smanjiti dok postoje aktivne rezervacije.';
        END IF;

    END IF;

    RETURN NEW;

END;
$function$;

CREATE OR REPLACE FUNCTION private.guard_accommodation_unit_capacity_changes()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN

    IF NEW.accommodation_id IS DISTINCT FROM
       OLD.accommodation_id
       OR NEW.host_id IS DISTINCT FROM OLD.host_id
    THEN
        RAISE EXCEPTION
            'Nije dozvoljena promena pripadnosti ili vlasnistva smestajne jedinice.';
    END IF;

    IF NEW.booking_capacity IS NOT DISTINCT FROM
       OLD.booking_capacity
    THEN
        RETURN NEW;
    END IF;

    PERFORM pg_catalog.pg_advisory_xact_lock(
        pg_catalog.hashtextextended(
            'accommodation:' ||
            OLD.accommodation_id::text,
            0
        )
    );

    PERFORM pg_catalog.pg_advisory_xact_lock(
        pg_catalog.hashtextextended(
            'accommodation_unit:' || OLD.id::text,
            0
        )
    );

    IF NEW.booking_capacity < OLD.booking_capacity THEN

        IF EXISTS (
            SELECT 1
            FROM private.capacity_booking_rows b
            JOIN public.packages p
                ON p.id = b.package_id
            WHERE p.accommodation_unit_id = OLD.id
            AND b.status IN (
                'pending',
                'approved',
                'confirmed'
            )
            AND (
                b.scheduled_end_at IS NULL
                OR b.scheduled_end_at > now()
            )
        )
        THEN
            RAISE EXCEPTION
                'Kapacitet smestajne jedinice nije moguce smanjiti dok postoje aktivne rezervacije.';
        END IF;

    END IF;

    RETURN NEW;

END;
$function$;

CREATE OR REPLACE FUNCTION public.add_my_availability_block(p_package_id uuid, p_start_local timestamp without time zone, p_end_local timestamp without time zone, p_reason text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE u uuid:=private.require_calendar_host(); p public.packages%rowtype; s timestamptz; e timestamptz; new_id uuid; tz text;
BEGIN
 SELECT * INTO p FROM public.packages WHERE id=p_package_id AND host_id=u AND is_active FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Ponuda nije dostupna.'; END IF;
 IF p.booking_category NOT IN ('adventure','accommodation','service','rental') THEN RAISE EXCEPTION 'Nepoznata kategorija.'; END IF;
 tz:=coalesce(p.booking_timezone,'Europe/Belgrade');
 s:=p_start_local AT TIME ZONE tz; e:=p_end_local AT TIME ZONE tz;
 IF s IS NULL OR e IS NULL OR NOT isfinite(s) OR NOT isfinite(e) OR e<=s OR e<=clock_timestamp() OR e-s>interval '366 days' THEN RAISE EXCEPTION 'Izaberite validan budući period do 366 dana.'; END IF;
 IF p_reason IS NULL OR char_length(btrim(p_reason)) NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'Unesite razlog do 200 karaktera.'; END IF;
 PERFORM private.lock_booking_resource(p.id);
 IF EXISTS(SELECT 1 FROM private.capacity_booking_rows b WHERE b.host_id=u AND b.status IN ('pending','approved','confirmed') AND b.scheduled_start_at<e AND b.scheduled_end_at>s AND private.booking_resources_conflict(p.id,b.package_id)) THEN
 RAISE EXCEPTION 'U tom periodu već postoji aktivna rezervacija. Ne možete je blokirati.'; END IF;
 IF private.has_host_availability_block(p.id,s,e) THEN RAISE EXCEPTION 'Termin se preklapa sa postojećom blokadom.'; END IF;
 INSERT INTO private.host_availability_blocks(package_id,host_id,starts_at,ends_at,reason) VALUES(p.id,u,s,e,btrim(p_reason)) RETURNING id INTO new_id;
 RETURN new_id;
END; $function$;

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

    RETURN greatest(
        v_capacity::bigint - v_reserved,
        0
    )::integer;

END;
$function$;
CREATE OR REPLACE FUNCTION public.get_my_availability_calendar(p_start timestamp with time zone, p_end timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE u uuid:=private.require_calendar_host();
BEGIN
 IF p_start IS NULL OR p_end IS NULL OR NOT isfinite(p_start) OR NOT isfinite(p_end) OR p_end<=p_start OR p_end-p_start>interval '100 days' THEN RAISE EXCEPTION 'Izaberite period do 100 dana.'; END IF;
 RETURN jsonb_build_object(
 'packages',coalesce((SELECT jsonb_agg(jsonb_build_object('id',p.id,'title',p.title,'category',p.booking_category,'timezone',p.booking_timezone) ORDER BY p.title,p.id)
 FROM public.packages p WHERE p.host_id=u AND p.is_active AND p.booking_category IN ('adventure','accommodation','service','rental')),'[]'::jsonb),
 'blocks',coalesce((SELECT jsonb_agg(jsonb_build_object('id',b.id,'package_id',b.package_id,'title',p.title,'starts_at',b.starts_at,'ends_at',b.ends_at,'reason',b.reason) ORDER BY b.starts_at)
 FROM private.host_availability_blocks b JOIN public.packages p ON p.id=b.package_id WHERE b.host_id=u AND b.starts_at<p_end AND b.ends_at>p_start),'[]'::jsonb),
 'bookings',coalesce((SELECT jsonb_agg(jsonb_build_object('id',b.id,'package_id',b.package_id,'title',p.title,'starts_at',b.scheduled_start_at,'ends_at',b.scheduled_end_at,'status',b.status,'quantity',b.quantity,'guests',b.guests,'source',b.source) ORDER BY b.scheduled_start_at)
 FROM private.capacity_booking_rows b JOIN public.packages p ON p.id=b.package_id WHERE b.host_id=u AND b.status IN ('pending','approved','confirmed') AND b.scheduled_start_at<p_end AND b.scheduled_end_at>p_start),'[]'::jsonb));
END; $function$;
CREATE OR REPLACE FUNCTION private.preview_manual_resource_booking(p_package_id uuid, p_guests integer, p_quantity integer, p_start_local timestamp without time zone, p_end_local timestamp without time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p public.packages%rowtype; a public.host_accommodations%rowtype; u public.accommodation_units%rowtype; o public.host_offers%rowtype; v public.host_offer_variants%rowtype; tz text; s timestamptz; e timestamptz; units numeric; available integer; ci time; co time; nights integer; mins numeric; q jsonb;
begin

select * into p from public.packages where id=p_package_id and is_active and booking_category in ('accommodation','service','rental');
if not found or p.host_id IS DISTINCT FROM auth.uid() then raise exception 'Ponuda nije dostupna.'; end if;
if not exists(select 1 from public.profiles where id=p.host_id and role='host' and account_status='active' and onboarding_required is not true) then raise exception 'Domacin nije dostupan.'; end if;
if not private.host_ready_for_bookings(p.host_id) then raise exception 'Domacin mora kompletirati profil i prihvatiti komercijalne uslove.'; end if;
if p_guests is null or p_guests<1 or p_quantity is null or p_quantity<1 then raise exception 'Neispravan broj osoba ili kolicina.'; end if;
if p.booking_category='accommodation' then
select * into a from public.host_accommodations where id=p.accommodation_id and is_active and host_id=p.host_id;
if not found then raise exception 'Ponuda nije dostupna.'; end if;
if p.accommodation_unit_id is not null then select * into u from public.accommodation_units where id=p.accommodation_unit_id and is_active and accommodation_id=a.id and host_id=p.host_id; if not found then raise exception 'Ponuda nije dostupna.'; end if; end if;
tz:=a.booking_timezone; ci:=coalesce(u.check_in_time,a.check_in_time); co:=coalesce(u.check_out_time,a.check_out_time);
s:=(p_start_local::date+ci) at time zone tz; e:=(p_end_local::date+co) at time zone tz;
nights:=p_end_local::date-p_start_local::date;
if nights<coalesce(u.min_nights,a.min_nights) or nights>coalesce(u.max_nights,a.max_nights) or p_guests::bigint>coalesce(u.max_guests,a.max_guests)::bigint*p_quantity then raise exception 'Termin ili broj gostiju ne odgovara pravilima smestaja.'; end if;
else
select * into o from public.host_offers where id=p.offer_id and is_active and host_id=p.host_id; if not found then raise exception 'Ponuda nije dostupna.'; end if;
if p.offer_variant_id is not null then select * into v from public.host_offer_variants where id=p.offer_variant_id and is_active and offer_id=o.id and host_id=p.host_id; if not found then raise exception 'Ponuda nije dostupna.'; end if; end if;
tz:=o.booking_timezone;
s:=p_start_local at time zone tz; e:=p_end_local at time zone tz;
end if;
if p.booking_mode='fixed' then s:=p.start_date;e:=p.end_date; elsif p.booking_mode='on_request' then e:=s+make_interval(mins=>p.duration_minutes); elsif p.booking_mode is distinct from 'flexible' then raise exception 'Nepoznat rezim rezervisanja.'; end if;
if s is null or e is null or not isfinite(s) or not isfinite(e) or e<=s or s<=clock_timestamp() or s<p.start_date or e>p.end_date then raise exception 'Neispravan termin.'; end if;
if p.booking_category in ('service','rental') and o.category='Ski časovi' then
  if not private.ski_booking_allows(coalesce(v.ski_lesson,o.ski_lesson),s,e,tz,p_guests,p_quantity) then raise exception 'Termin ili broj učesnika ne odgovara pravilima ski časova.'; end if;
end if;
if p.booking_category in ('service','rental') then mins:=extract(epoch from e-s)/60;
if mins<coalesce(v.min_booking_minutes,o.min_booking_minutes) or mins>coalesce(v.max_booking_minutes,o.max_booking_minutes) or p_quantity>coalesce(v.max_quantity_per_booking,o.max_quantity_per_booking) or p_guests::bigint>v.max_people::bigint*p_quantity or s<clock_timestamp()+make_interval(mins=>coalesce(v.min_advance_minutes,o.min_advance_minutes,0)) then raise exception 'Termin ili kolicina ne odgovara pravilima ponude.'; end if; end if;
if (p.min_booking_minutes is not null and extract(epoch from e-s)/60<p.min_booking_minutes) or (p.max_booking_minutes is not null and extract(epoch from e-s)/60>p.max_booking_minutes) then raise exception 'Termin ne odgovara pravilima ponude.'; end if;
if p.price is null or p.price<0 or p.price::text in ('NaN','Infinity','-Infinity') or p.currency not in ('EUR','RSD') then raise exception 'Neispravna cena.'; end if;
available:=private.get_available_shared_capacity(p.id,s,e);
if p.booking_category='accommodation' and exists(
 select 1 FROM private.capacity_booking_rows b join public.packages bp on bp.id=b.package_id
 where bp.booking_category='accommodation' and bp.accommodation_id=p.accommodation_id
 and b.status in ('pending','approved','confirmed') and b.scheduled_start_at<e and b.scheduled_end_at>s
 and ((p.accommodation_unit_id is null and bp.accommodation_unit_id is not null) or (p.accommodation_unit_id is not null and bp.accommodation_unit_id is null))
) then available:=0; end if;
units:=private.calculate_booking_billable_units(p.pricing_unit,s,e,tz);
q:=private.calculate_booking_price_quote(p.id,p.pricing_unit,tz,s,e,p_guests,p_quantity,units);
return jsonb_build_object('available',available,'can_book',available>=p_quantity,'total',(q->>'total')::numeric,'price_breakdown',q,'currency',p.currency,'billable_units',units,'start_at',s,'end_at',e,'timezone',tz);
end; $function$;
revoke all on function private.preview_manual_resource_booking(uuid,integer,integer,timestamp without time zone,timestamp without time zone) from public,anon,authenticated;
create function public.save_my_host_client(p_id uuid,p_name text,p_phone text,p_email text,p_notes text)
returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=private.require_calendar_host(); result uuid;
begin
 if nullif(btrim(p_name),'') is null or length(btrim(p_name))>150 or length(coalesce(p_phone,''))>50 or length(coalesce(p_email,''))>254 or length(coalesce(p_notes,''))>2000 then raise exception 'Proverite podatke klijenta.'; end if;
 if nullif(btrim(p_email),'') is not null and p_email !~ '^[^[:space:]<>@]+@[^[:space:]<>@]+\.[^[:space:]<>@]+$' then raise exception 'Neispravan email.'; end if;
 if p_id is null then
 insert into private.host_clients(host_id,full_name,phone,email,notes) values(u,btrim(p_name),nullif(btrim(p_phone),''),nullif(btrim(p_email),''),nullif(btrim(p_notes),'')) returning id into result;
 else
 update private.host_clients set full_name=btrim(p_name),phone=nullif(btrim(p_phone),''),email=nullif(btrim(p_email),''),notes=nullif(btrim(p_notes),'') where id=p_id and host_id=u returning id into result;
 if not found then raise exception 'Klijent nije dostupan.'; end if;
 end if;
 return result;
end; $$;
create function public.archive_my_host_client(p_id uuid,p_archive boolean)
returns boolean language plpgsql security definer set search_path='' as $$
declare u uuid:=private.require_calendar_host();
begin
 update private.host_clients set archived_at=case when p_archive then now() else null end where id=p_id and host_id=u;
 return found;
end; $$;
create function public.get_my_host_clients()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=private.require_calendar_host();
begin
 return coalesce((select jsonb_agg(to_jsonb(c)||jsonb_build_object('booking_count',(select count(*) from private.host_manual_bookings b where b.host_id=u and b.client_id=c.id)) order by c.full_name,c.id) from private.host_clients c where c.host_id=u),'[]'::jsonb);
end; $$;
create function public.get_my_manual_bookings()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=private.require_calendar_host();
begin
 return coalesce((select jsonb_agg(to_jsonb(b)||jsonb_build_object('title',p.title,'category',p.booking_category,'client_name',c.full_name,'timezone',p.booking_timezone) order by b.scheduled_start_at desc,b.id) from private.host_manual_bookings b join private.host_clients c on c.id=b.client_id and c.host_id=u join public.packages p on p.id=b.package_id where b.host_id=u),'[]'::jsonb);
end; $$;
create function public.get_my_manual_booking_packages()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=private.require_calendar_host();
begin
 return coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'title',p.title,'category',p.booking_category,'mode',p.booking_mode,'timezone',p.booking_timezone,'currency',p.currency,'price',p.price) order by p.title,p.id) from public.packages p where p.host_id=u and p.is_active and p.booking_category in ('adventure','accommodation','service','rental')),'[]'::jsonb);
end; $$;
create function public.save_my_manual_booking(p_id uuid,p_client_id uuid,p_package_id uuid,p_guests integer,p_quantity integer,p_start_local timestamp without time zone,p_end_local timestamp without time zone,p_source text,p_total numeric,p_note text)
returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=private.require_calendar_host(); p public.packages%rowtype; oldrow private.host_manual_bookings%rowtype; s timestamptz; e timestamptz; q jsonb; result uuid; available integer;
begin
 if p_guests is null or p_guests not between 1 and 10000 or p_quantity is null or p_quantity not between 1 and 10000 or p_source is null or p_source not in ('phone','instagram','walk_in','other') or p_total is null or p_total<0 or p_total>=1e12 or p_total::text in ('NaN','Infinity','-Infinity') or length(coalesce(p_note,''))>2000 then raise exception 'Neispravni podaci rezervacije.'; end if;
 if not exists(select 1 from private.host_clients where id=p_client_id and host_id=u and archived_at is null) then raise exception 'Izaberite aktivnog klijenta.'; end if;
 select * into p from public.packages where id=p_package_id and host_id=u and is_active for update;
 if not found then raise exception 'Ponuda nije dostupna.'; end if;
 perform private.lock_booking_resource(p.id);
 if p_id is not null then
 select * into oldrow from private.host_manual_bookings where id=p_id and host_id=u and package_id=p.id and status='confirmed' for update;
 if not found or oldrow.scheduled_start_at<=now() then raise exception 'Možete menjati samo buduću aktivnu rezervaciju iste ponude.'; end if;
 -- Temporarily exclude this row within this transaction only. Failure rolls back.
 update private.host_manual_bookings set status='cancelled' where id=p_id;
 end if;
 if p.booking_category='adventure' then
 if p_quantity<>1 or not exists(select 1 from public.events where id=p.event_id and host_id=u and is_active and status='active') then raise exception 'Avantura nije dostupna.'; end if;
 if p.booking_mode='fixed' then s:=p.start_date;e:=p.end_date;
 elsif p.booking_mode='on_request' and p.duration_minutes>0 then s:=p_start_local at time zone p.booking_timezone;e:=s+make_interval(mins=>p.duration_minutes);
 else raise exception 'Trajanje avanture nije podešeno.'; end if;
 if s is null or e is null or not isfinite(s) or not isfinite(e) or e<=s or s<=clock_timestamp() or s<p.start_date or e>p.end_date then raise exception 'Neispravan termin.'; end if;
 available:=private.get_available_shared_capacity(p.id,s,e);
 if (p.min_booking_minutes is not null and extract(epoch from e-s)/60<p.min_booking_minutes) or (p.max_booking_minutes is not null and extract(epoch from e-s)/60>p.max_booking_minutes) then raise exception 'Trajanje ne odgovara ponudi.'; end if;
 if available<p_guests then raise exception 'Nema dovoljno mesta: %',available; end if;
 else
 q:=private.preview_manual_resource_booking(p.id,p_guests,p_quantity,p_start_local,p_end_local);
 if not coalesce((q->>'can_book')::boolean,false) then raise exception 'Nema dovoljno slobodnog kapaciteta.'; end if;
 s:=(q->>'start_at')::timestamptz;e:=(q->>'end_at')::timestamptz;
 end if;
 if p_id is null then
 insert into private.host_manual_bookings(host_id,client_id,package_id,scheduled_start_at,scheduled_end_at,guests,quantity,source,total_amount,currency,note) values(u,p_client_id,p.id,s,e,p_guests,p_quantity,p_source,round(p_total,2),p.currency,nullif(btrim(p_note),'')) returning id into result;
 else
 update private.host_manual_bookings set client_id=p_client_id,scheduled_start_at=s,scheduled_end_at=e,guests=p_guests,quantity=p_quantity,source=p_source,total_amount=round(p_total,2),currency=p.currency,note=nullif(btrim(p_note),''),status='confirmed' where id=p_id returning id into result;
 end if;
 return result;
end; $$;
create function public.finish_my_manual_booking(p_id uuid,p_status text)
returns boolean language plpgsql security definer set search_path='' as $$
declare u uuid:=private.require_calendar_host(); pkg uuid;
begin
 if p_status not in ('cancelled','completed') or p_status is null then raise exception 'Neispravan status.'; end if;
 select package_id into pkg from private.host_manual_bookings where id=p_id and host_id=u;
 if not found then return false; end if;
 perform 1 from public.packages where id=pkg and host_id=u for update;
 perform private.lock_booking_resource(pkg);
 update private.host_manual_bookings set status=p_status where id=p_id and host_id=u and status='confirmed' and (p_status='cancelled' or scheduled_end_at<=now());
 return found;
end; $$;
revoke all on function public.save_my_host_client(uuid,text,text,text,text) from public,anon,authenticated;
grant execute on function public.save_my_host_client(uuid,text,text,text,text) to authenticated;
revoke all on function public.archive_my_host_client(uuid,boolean) from public,anon,authenticated;
grant execute on function public.archive_my_host_client(uuid,boolean) to authenticated;
revoke all on function public.get_my_host_clients() from public,anon,authenticated;
grant execute on function public.get_my_host_clients() to authenticated;
revoke all on function public.get_my_manual_bookings() from public,anon,authenticated;
grant execute on function public.get_my_manual_bookings() to authenticated;
revoke all on function public.get_my_manual_booking_packages() from public,anon,authenticated;
grant execute on function public.get_my_manual_booking_packages() to authenticated;
revoke all on function public.save_my_manual_booking(uuid,uuid,uuid,integer,integer,timestamp without time zone,timestamp without time zone,text,numeric,text) from public,anon,authenticated;
grant execute on function public.save_my_manual_booking(uuid,uuid,uuid,integer,integer,timestamp without time zone,timestamp without time zone,text,numeric,text) to authenticated;
revoke all on function public.finish_my_manual_booking(uuid,text) from public,anon,authenticated;
grant execute on function public.finish_my_manual_booking(uuid,text) to authenticated;

CREATE OR REPLACE FUNCTION private.preview_search_resource_booking(p_package_id uuid, p_guests integer, p_quantity integer, p_start_local timestamp without time zone, p_end_local timestamp without time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p public.packages%rowtype; a public.host_accommodations%rowtype; u public.accommodation_units%rowtype; o public.host_offers%rowtype; v public.host_offer_variants%rowtype; tz text; s timestamptz; e timestamptz; units numeric; available integer; ci time; co time; nights integer; mins numeric; q jsonb;
begin

select * into p from public.packages where id=p_package_id and is_active and booking_category in ('accommodation','service','rental');
if not found or p.host_id=auth.uid() then raise exception 'Ponuda nije dostupna.'; end if;
if not exists(select 1 from public.profiles where id=p.host_id and role='host' and account_status='active' and onboarding_required is not true) then raise exception 'Domacin nije dostupan.'; end if;
if not private.host_ready_for_bookings(p.host_id) then raise exception 'Domacin mora kompletirati profil i prihvatiti komercijalne uslove.'; end if;
if p_guests is null or p_guests<1 or p_quantity is null or p_quantity<1 then raise exception 'Neispravan broj osoba ili kolicina.'; end if;
if p.booking_category='accommodation' then
select * into a from public.host_accommodations where id=p.accommodation_id and is_active and host_id=p.host_id;
if not found then raise exception 'Ponuda nije dostupna.'; end if;
if p.accommodation_unit_id is not null then select * into u from public.accommodation_units where id=p.accommodation_unit_id and is_active and accommodation_id=a.id and host_id=p.host_id; if not found then raise exception 'Ponuda nije dostupna.'; end if; end if;
tz:=a.booking_timezone; ci:=coalesce(u.check_in_time,a.check_in_time); co:=coalesce(u.check_out_time,a.check_out_time);
s:=(p_start_local::date+ci) at time zone tz; e:=(p_end_local::date+co) at time zone tz;
nights:=p_end_local::date-p_start_local::date;
if nights<coalesce(u.min_nights,a.min_nights) or nights>coalesce(u.max_nights,a.max_nights) or p_guests::bigint>coalesce(u.max_guests,a.max_guests)::bigint*p_quantity then raise exception 'Termin ili broj gostiju ne odgovara pravilima smestaja.'; end if;
else
select * into o from public.host_offers where id=p.offer_id and is_active and host_id=p.host_id; if not found then raise exception 'Ponuda nije dostupna.'; end if;
if p.offer_variant_id is not null then select * into v from public.host_offer_variants where id=p.offer_variant_id and is_active and offer_id=o.id and host_id=p.host_id; if not found then raise exception 'Ponuda nije dostupna.'; end if; end if;
tz:=o.booking_timezone;
s:=p_start_local at time zone tz; e:=p_end_local at time zone tz;
end if;
if p.booking_mode='fixed' then s:=p.start_date;e:=p.end_date; elsif p.booking_mode='on_request' then e:=s+make_interval(mins=>p.duration_minutes); elsif p.booking_mode is distinct from 'flexible' then raise exception 'Nepoznat rezim rezervisanja.'; end if;
if s is null or e is null or not isfinite(s) or not isfinite(e) or e<=s or s<=clock_timestamp() or s<p.start_date or e>p.end_date then raise exception 'Neispravan termin.'; end if;
if p.booking_category in ('service','rental') and o.category='Ski časovi' then
  if not private.ski_booking_allows(coalesce(v.ski_lesson,o.ski_lesson),s,e,tz,p_guests,p_quantity) then raise exception 'Termin ili broj učesnika ne odgovara pravilima ski časova.'; end if;
end if;
if p.booking_category in ('service','rental') then mins:=extract(epoch from e-s)/60;
if mins<coalesce(v.min_booking_minutes,o.min_booking_minutes) or mins>coalesce(v.max_booking_minutes,o.max_booking_minutes) or p_quantity>coalesce(v.max_quantity_per_booking,o.max_quantity_per_booking) or p_guests::bigint>v.max_people::bigint*p_quantity or s<clock_timestamp()+make_interval(mins=>coalesce(v.min_advance_minutes,o.min_advance_minutes,0)) then raise exception 'Termin ili kolicina ne odgovara pravilima ponude.'; end if; end if;
if (p.min_booking_minutes is not null and extract(epoch from e-s)/60<p.min_booking_minutes) or (p.max_booking_minutes is not null and extract(epoch from e-s)/60>p.max_booking_minutes) then raise exception 'Termin ne odgovara pravilima ponude.'; end if;
if p.price is null or p.price<0 or p.price::text in ('NaN','Infinity','-Infinity') or p.currency not in ('EUR','RSD') then raise exception 'Neispravna cena.'; end if;
available:=private.get_available_shared_capacity(p.id,s,e);
if p.booking_category='accommodation' and exists(
 select 1 FROM private.capacity_booking_rows b join public.packages bp on bp.id=b.package_id
 where bp.booking_category='accommodation' and bp.accommodation_id=p.accommodation_id
 and b.status in ('pending','approved','confirmed') and b.scheduled_start_at<e and b.scheduled_end_at>s
 and ((p.accommodation_unit_id is null and bp.accommodation_unit_id is not null) or (p.accommodation_unit_id is not null and bp.accommodation_unit_id is null))
) then available:=0; end if;
units:=private.calculate_booking_billable_units(p.pricing_unit,s,e,tz);
q:=private.calculate_booking_price_quote(p.id,p.pricing_unit,tz,s,e,p_guests,p_quantity,units);
return jsonb_build_object('available',available,'can_book',available>=p_quantity,'total',(q->>'total')::numeric,'price_breakdown',q,'currency',p.currency,'billable_units',units,'start_at',s,'end_at',e,'timezone',tz);
end; $function$;

CREATE OR REPLACE FUNCTION private.guard_accommodation_booking_overlap()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_package public.packages%ROWTYPE;
BEGIN

    SELECT *
    INTO v_package
    FROM public.packages
    WHERE id = NEW.package_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Paket nije pronadjen.';
    END IF;

    IF v_package.booking_category <> 'accommodation' THEN
        RETURN NEW;
    END IF;

    PERFORM private.lock_booking_resource(
        NEW.package_id
    );

    IF EXISTS (

        SELECT 1
        FROM private.capacity_booking_rows b

        JOIN public.packages p
            ON p.id = b.package_id

        WHERE p.booking_category = 'accommodation'

        AND p.accommodation_id =
            v_package.accommodation_id

        AND b.status IN (
            'pending',
            'approved',
            'confirmed'
        )

        AND b.scheduled_start_at <
            NEW.scheduled_end_at

        AND b.scheduled_end_at >
            NEW.scheduled_start_at

        AND (

            (
                v_package.accommodation_unit_id IS NULL
                AND p.accommodation_unit_id IS NOT NULL
            )

            OR

            (
                v_package.accommodation_unit_id IS NOT NULL
                AND p.accommodation_unit_id IS NULL
            )

        )

    )
    THEN

        RAISE EXCEPTION
            'Smestaj nije dostupan u izabranom terminu zbog postojece rezervacije.';

    END IF;

    RETURN NEW;

END;
$function$;

CREATE OR REPLACE FUNCTION public.get_package_remaining_capacity(target_package_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  package_capacity integer;
  reserved_guests integer;
begin
  select greatest(coalesce(p.capacity, 1), 1)
  into package_capacity
  from public.packages p
  where p.id = target_package_id
    and coalesce(p.is_active, true) = true;

  if package_capacity is null then
    return 0;
  end if;

  select coalesce(sum(greatest(coalesce(b.guests, 1), 1)), 0)::integer
  into reserved_guests
  FROM private.capacity_booking_rows b
  where b.package_id = target_package_id
    and b.status in ('pending', 'approved', 'confirmed');

  return greatest(package_capacity - reserved_guests, 0);
end;
$function$;

-- Associate recorded payments with either booking source, never a different host.
alter table public.host_cash_entries add column manual_booking_id uuid references private.host_manual_bookings(id) on delete set null;
alter table public.host_cash_entries add constraint host_cash_one_booking_source check(booking_id is null or manual_booking_id is null);
grant insert(manual_booking_id) on public.host_cash_entries to authenticated;
create function private.owns_manual_cash_booking(p_id uuid,p_host uuid,p_currency text) returns boolean
language sql stable security definer set search_path='' as $$
 select auth.uid()=p_host and exists(select 1 from private.host_manual_bookings b where b.id=p_id and b.host_id=p_host and b.currency=p_currency)
$$;
revoke all on function private.owns_manual_cash_booking(uuid,uuid,text) from public,anon;
grant execute on function private.owns_manual_cash_booking(uuid,uuid,text) to authenticated;
drop policy host_cash_insert on public.host_cash_entries;
create policy host_cash_insert on public.host_cash_entries for insert to authenticated with check(
 host_id=(select auth.uid()) and (select private.current_user_is_host())
 and (booking_id is null or exists(select 1 from public.bookings b where b.id=host_cash_entries.booking_id and b.host_id=(select auth.uid()) and b.currency=host_cash_entries.currency))
 and (manual_booking_id is null or private.owns_manual_cash_booking(manual_booking_id,host_id,currency))
);
