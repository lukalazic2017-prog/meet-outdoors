
-- Full resource closures; no changes to financial automation.
CREATE TABLE private.host_availability_blocks (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), package_id uuid NOT NULL REFERENCES public.packages(id) ON DELETE CASCADE,
 host_id uuid NOT NULL, starts_at timestamptz NOT NULL, ends_at timestamptz NOT NULL,
 reason text NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 200), created_at timestamptz NOT NULL DEFAULT now(),
 CHECK (isfinite(starts_at) AND isfinite(ends_at) AND starts_at < ends_at)
);
ALTER TABLE private.host_availability_blocks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.host_availability_blocks FROM PUBLIC, anon, authenticated;
CREATE INDEX host_availability_blocks_host_time ON private.host_availability_blocks(host_id, starts_at, ends_at);
CREATE INDEX host_availability_blocks_package_time ON private.host_availability_blocks(package_id, starts_at, ends_at);

CREATE FUNCTION private.booking_resources_conflict(p_left uuid,p_right uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
 SELECT EXISTS(SELECT 1 FROM public.packages a JOIN public.packages b ON b.id=p_right
 WHERE a.id=p_left AND a.host_id=b.host_id AND (
 private.get_booking_resource_key(a.id)=private.get_booking_resource_key(b.id)
 OR (a.booking_category='accommodation' AND b.booking_category='accommodation' AND a.accommodation_id=b.accommodation_id
 AND (a.accommodation_unit_id IS NULL OR b.accommodation_unit_id IS NULL))));
$$;
REVOKE ALL ON FUNCTION private.booking_resources_conflict(uuid,uuid) FROM PUBLIC, anon, authenticated;
CREATE FUNCTION private.has_host_availability_block(p_package_id uuid,p_start timestamptz,p_end timestamptz)
RETURNS boolean LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path TO '' AS $$
 SELECT EXISTS(SELECT 1 FROM private.host_availability_blocks b JOIN public.packages p ON p.id=p_package_id AND p.host_id=b.host_id
 WHERE b.starts_at<p_end AND b.ends_at>p_start AND private.booking_resources_conflict(p.id,b.package_id));
$$;
REVOKE ALL ON FUNCTION private.has_host_availability_block(uuid,timestamptz,timestamptz) FROM PUBLIC, anon, authenticated;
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
CREATE FUNCTION private.require_calendar_host() RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE u uuid:=auth.uid();
BEGIN
 IF u IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=u AND p.role='host' AND p.account_status='active' AND p.onboarding_required IS NOT TRUE)
 THEN RAISE EXCEPTION 'Pristup je dostupan samo aktivnim domaćinima.'; END IF;
 RETURN u;
END; $$;
REVOKE ALL ON FUNCTION private.require_calendar_host() FROM PUBLIC, anon, authenticated;
CREATE FUNCTION public.get_my_availability_calendar(p_start timestamptz,p_end timestamptz)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE u uuid:=private.require_calendar_host();
BEGIN
 IF p_start IS NULL OR p_end IS NULL OR NOT isfinite(p_start) OR NOT isfinite(p_end) OR p_end<=p_start OR p_end-p_start>interval '100 days' THEN RAISE EXCEPTION 'Izaberite period do 100 dana.'; END IF;
 RETURN jsonb_build_object(
 'packages',coalesce((SELECT jsonb_agg(jsonb_build_object('id',p.id,'title',p.title,'category',p.booking_category,'timezone',p.booking_timezone) ORDER BY p.title,p.id)
 FROM public.packages p WHERE p.host_id=u AND p.is_active AND p.booking_category IN ('adventure','accommodation','service','rental')),'[]'::jsonb),
 'blocks',coalesce((SELECT jsonb_agg(jsonb_build_object('id',b.id,'package_id',b.package_id,'title',p.title,'starts_at',b.starts_at,'ends_at',b.ends_at,'reason',b.reason) ORDER BY b.starts_at)
 FROM private.host_availability_blocks b JOIN public.packages p ON p.id=b.package_id WHERE b.host_id=u AND b.starts_at<p_end AND b.ends_at>p_start),'[]'::jsonb),
 'bookings',coalesce((SELECT jsonb_agg(jsonb_build_object('id',b.id,'package_id',b.package_id,'title',p.title,'starts_at',b.scheduled_start_at,'ends_at',b.scheduled_end_at,'status',b.status,'quantity',b.quantity,'guests',b.guests) ORDER BY b.scheduled_start_at)
 FROM public.bookings b JOIN public.packages p ON p.id=b.package_id WHERE b.host_id=u AND b.status IN ('pending','approved','confirmed') AND b.scheduled_start_at<p_end AND b.scheduled_end_at>p_start),'[]'::jsonb));
END; $$;
REVOKE ALL ON FUNCTION public.get_my_availability_calendar(timestamptz,timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_availability_calendar(timestamptz,timestamptz) TO authenticated;
CREATE FUNCTION public.add_my_availability_block(p_package_id uuid,p_start_local timestamp,p_end_local timestamp,p_reason text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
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
 IF EXISTS(SELECT 1 FROM public.bookings b WHERE b.host_id=u AND b.status IN ('pending','approved','confirmed') AND b.scheduled_start_at<e AND b.scheduled_end_at>s AND private.booking_resources_conflict(p.id,b.package_id)) THEN
 RAISE EXCEPTION 'U tom periodu već postoji aktivna rezervacija. Ne možete je blokirati.'; END IF;
 IF private.has_host_availability_block(p.id,s,e) THEN RAISE EXCEPTION 'Termin se preklapa sa postojećom blokadom.'; END IF;
 INSERT INTO private.host_availability_blocks(package_id,host_id,starts_at,ends_at,reason) VALUES(p.id,u,s,e,btrim(p_reason)) RETURNING id INTO new_id;
 RETURN new_id;
END; $$;
REVOKE ALL ON FUNCTION public.add_my_availability_block(uuid,timestamp,timestamp,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.add_my_availability_block(uuid,timestamp,timestamp,text) TO authenticated;
CREATE FUNCTION public.remove_my_availability_block(p_block_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE u uuid:=private.require_calendar_host(); pkg uuid;
BEGIN
 SELECT package_id INTO pkg FROM private.host_availability_blocks WHERE id=p_block_id AND host_id=u;
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM private.lock_booking_resource(pkg);
 DELETE FROM private.host_availability_blocks WHERE id=p_block_id AND host_id=u;
 RETURN FOUND;
END; $$;
REVOKE ALL ON FUNCTION public.remove_my_availability_block(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.remove_my_availability_block(uuid) TO authenticated;
