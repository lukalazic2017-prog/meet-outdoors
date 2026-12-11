
-- Optional weekly opening hours for a specific timed package. No rule means
-- unrestricted hours, preserving existing offers. Existing reservations remain unchanged.
CREATE TABLE private.host_booking_weekly_hours(
 package_id uuid PRIMARY KEY REFERENCES public.packages(id) ON DELETE CASCADE,
 hours jsonb NOT NULL CHECK(jsonb_typeof(hours)='array' AND jsonb_array_length(hours)=7),
 updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE private.host_booking_weekly_hours ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.host_booking_weekly_hours FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.get_my_booking_weekly_hours(p_package_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE u uuid:=private.require_calendar_host(); p public.packages%rowtype; w jsonb; tz text;
BEGIN
 SELECT * INTO p FROM public.packages WHERE id=p_package_id AND host_id=u AND booking_category IN('adventure','service','rental') AND booking_mode IN('on_request','flexible');
 IF NOT FOUND THEN RAISE EXCEPTION 'Ponuda nije dostupna.'; END IF;
 tz:=p.booking_timezone;
 IF p.booking_category IN('service','rental') THEN SELECT booking_timezone INTO tz FROM public.host_offers WHERE id=p.offer_id AND host_id=u; END IF;
 SELECT hours INTO w FROM private.host_booking_weekly_hours WHERE package_id=p.id;
 RETURN jsonb_build_object('enabled',w IS NOT NULL,'hours',w,'timezone',tz);
END; $$;
REVOKE ALL ON FUNCTION public.get_my_booking_weekly_hours(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_booking_weekly_hours(uuid) TO authenticated;

CREATE FUNCTION public.set_my_booking_weekly_hours(p_package_id uuid,p_enabled boolean,p_hours jsonb)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE u uuid:=private.require_calendar_host(); pkg uuid; x jsonb; a numeric; b numeric;
BEGIN
 IF p_enabled IS NULL THEN RAISE EXCEPTION 'Izaberite režim radnog vremena.'; END IF;
 SELECT id INTO pkg FROM public.packages WHERE id=p_package_id AND host_id=u AND is_active AND booking_category IN('adventure','service','rental') AND booking_mode IN('on_request','flexible') FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Ponuda nije dostupna.'; END IF;
 IF NOT p_enabled THEN DELETE FROM private.host_booking_weekly_hours WHERE package_id=pkg; RETURN true; END IF;
 IF p_hours IS NULL OR jsonb_typeof(p_hours)<>'array' OR jsonb_array_length(p_hours)<>7 THEN RAISE EXCEPTION 'Potrebno je sedam dana radnog vremena.'; END IF;
 FOR x IN SELECT value FROM jsonb_array_elements(p_hours) LOOP
  IF x='null'::jsonb THEN CONTINUE; END IF;
  IF jsonb_typeof(x)<>'object' OR jsonb_typeof(x->'start') IS DISTINCT FROM 'number' OR jsonb_typeof(x->'end') IS DISTINCT FROM 'number' THEN RAISE EXCEPTION 'Neispravno radno vreme.'; END IF;
  a:=(x->>'start')::numeric; b:=(x->>'end')::numeric;
  IF a<>trunc(a) OR b<>trunc(b) OR a<0 OR b>1440 OR a>=b THEN RAISE EXCEPTION 'Početak mora biti pre završetka, u okviru istog dana.'; END IF;
 END LOOP;
 INSERT INTO private.host_booking_weekly_hours(package_id,hours) VALUES(pkg,p_hours)
 ON CONFLICT(package_id) DO UPDATE SET hours=excluded.hours,updated_at=now();
 RETURN true;
END; $$;
REVOKE ALL ON FUNCTION public.set_my_booking_weekly_hours(uuid,boolean,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.set_my_booking_weekly_hours(uuid,boolean,jsonb) TO authenticated;

CREATE FUNCTION private.booking_weekly_hours_allow(p_package_id uuid,p_start_at timestamptz,p_end_at timestamptz)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
DECLARE w jsonb; p public.packages%rowtype; tz text; d date; first_day date; last_day date; x jsonb; day_start timestamptz; day_end timestamptz; open_at timestamptz; close_at timestamptz; segment_start timestamptz; segment_end timestamptz;
BEGIN
 SELECT hours INTO w FROM private.host_booking_weekly_hours WHERE package_id=p_package_id;
 IF NOT FOUND THEN RETURN true; END IF;
 SELECT * INTO p FROM public.packages WHERE id=p_package_id;
 IF p.booking_category NOT IN('adventure','service','rental') OR p.booking_mode NOT IN('on_request','flexible') THEN RETURN true; END IF;
 IF p_start_at IS NULL OR p_end_at IS NULL OR NOT isfinite(p_start_at) OR NOT isfinite(p_end_at) OR p_end_at<=p_start_at THEN RETURN false; END IF;
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(w) t(v) WHERE v='null'::jsonb OR (v->>'start')::int<>0 OR (v->>'end')::int<>1440) THEN RETURN true; END IF;
 tz:=p.booking_timezone;
 IF p.booking_category IN('service','rental') THEN SELECT booking_timezone INTO tz FROM public.host_offers WHERE id=p.offer_id AND host_id=p.host_id; END IF;
 IF tz IS NULL THEN RETURN false; END IF;
 first_day:=(p_start_at AT TIME ZONE tz)::date; last_day:=((p_end_at-interval '1 microsecond') AT TIME ZONE tz)::date;
 IF last_day-first_day>7 THEN RETURN false; END IF;
 FOR d IN SELECT generate_series(first_day::timestamp,last_day::timestamp,interval '1 day')::date LOOP
  day_start:=d::timestamp AT TIME ZONE tz; day_end:=(d+1)::timestamp AT TIME ZONE tz;
  segment_start:=greatest(p_start_at,day_start);segment_end:=least(p_end_at,day_end);
  IF segment_end<=segment_start THEN CONTINUE; END IF;
  x:=w->(extract(isodow from d)::int-1);
  IF x IS NULL OR x='null'::jsonb THEN RETURN false; END IF;
  open_at:=(d::timestamp+make_interval(mins=>(x->>'start')::int)) AT TIME ZONE tz;
  close_at:=(d::timestamp+make_interval(mins=>(x->>'end')::int)) AT TIME ZONE tz;
  IF segment_start<open_at OR segment_end>close_at THEN RETURN false; END IF;
 END LOOP;
 RETURN true;
END; $$;
REVOKE ALL ON FUNCTION private.booking_weekly_hours_allow(uuid,timestamptz,timestamptz) FROM PUBLIC,anon,authenticated;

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

        FROM public.bookings b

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
