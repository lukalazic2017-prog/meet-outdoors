-- Phase 2: keep legal consent explicit and enforce it in the booking backend.
-- No business records, acceptances, invoice changes, or new cron schedules.
CREATE OR REPLACE FUNCTION private.booking_legal_ready(p_profile uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=p_profile
   AND p.account_status='active' AND p.onboarding_required IS NOT TRUE
   AND p.terms_accepted IS TRUE AND p.privacy_accepted IS TRUE AND p.legal_consent_at IS NOT NULL
   AND (p.role='user' OR (p.role='host' AND p.host_terms_accepted IS TRUE AND p.safety_rules_accepted IS TRUE)));
$$;
CREATE OR REPLACE FUNCTION private.host_ready_for_bookings(p_host uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT private.is_profile_complete(p_host) AND private.booking_legal_ready(p_host) AND EXISTS (
 SELECT 1 FROM public.profiles p JOIN private.host_commercial_acceptances a ON a.host_id=p.id
 WHERE p.id=p_host AND p.role='host' AND p.account_status='active' AND a.version='2026-12-07-v1')
$$;
CREATE OR REPLACE FUNCTION private.create_booking(p_package_id uuid, p_first_name text, p_last_name text, p_email text, p_guests integer, p_quantity integer DEFAULT 1, p_start_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_end_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_note text DEFAULT NULL::text)
 RETURNS bookings
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_user_id uuid := auth.uid();
    v_package public.packages%ROWTYPE;
    v_booking public.bookings%ROWTYPE;

    v_first_name text;
    v_last_name text;
    v_email text;
    v_phone text;
    v_note text;

    v_start timestamptz;
    v_end timestamptz;

    v_quantity integer;
    v_required integer;
    v_available integer;

BEGIN

    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Morate biti prijavljeni.';
    END IF;

    IF NOT private.is_profile_complete(v_user_id) THEN
        RAISE EXCEPTION
            'Kompletirajte profil pre rezervacije.';
    END IF;

    IF NOT private.booking_legal_ready(v_user_id) THEN
        RAISE EXCEPTION 'Prihvatite uslove koriscenja pre rezervacije.';
    END IF;

    v_first_name := btrim(coalesce(p_first_name, ''));
    v_last_name := btrim(coalesce(p_last_name, ''));
    v_email := lower(btrim(coalesce(p_email, '')));
    v_note := nullif(btrim(coalesce(p_note, '')), '');

    IF v_first_name = '' OR v_last_name = '' THEN
        RAISE EXCEPTION 'Unesite ime i prezime.';
    END IF;

    IF v_email = ''
       OR position('@' IN v_email) < 2
    THEN
        RAISE EXCEPTION 'Unesite ispravnu email adresu.';
    END IF;

    SELECT btrim(coalesce(c.phone, ''))
    INTO v_phone
    FROM public.profile_private_contacts c
    WHERE c.profile_id = v_user_id;

    IF coalesce(v_phone, '') = '' THEN
        RAISE EXCEPTION
            'Dodajte broj telefona u svoj profil.';
    END IF;

    IF length(v_first_name) > 100
       OR length(v_last_name) > 100
       OR length(v_email) > 254
       OR length(v_phone) > 50
       OR length(coalesce(v_note, '')) > 2000
    THEN
        RAISE EXCEPTION 'Uneti podaci su predugacki.';
    END IF;

    IF p_guests IS NULL OR p_guests < 1 THEN
        RAISE EXCEPTION 'Neispravan broj osoba.';
    END IF;

    IF p_quantity IS NULL OR p_quantity < 1 THEN
        RAISE EXCEPTION 'Neispravna kolicina.';
    END IF;

    SELECT *
    INTO v_package
    FROM public.packages
    WHERE id = p_package_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Ponuda nije pronadjena.';
    END IF;

    IF v_package.is_active IS NOT TRUE THEN
        RAISE EXCEPTION 'Ponuda nije aktivna.';
    END IF;

    IF v_package.host_id = v_user_id THEN
        RAISE EXCEPTION
            'Ne mozete rezervisati sopstvenu ponudu.';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.profiles p
        WHERE p.id = v_package.host_id
        AND p.role = 'host'
        AND p.account_status = 'active'
        AND p.onboarding_required IS NOT TRUE
    ) THEN
        RAISE EXCEPTION
            'Domacin trenutno nije dostupan.';
    END IF;

    IF NOT private.host_ready_for_bookings(v_package.host_id) THEN
        RAISE EXCEPTION 'Domacin mora kompletirati profil i prihvatiti komercijalne uslove.';
    END IF;
    IF v_package.booking_category='adventure' AND NOT EXISTS (
        SELECT 1 FROM public.events e WHERE e.id=v_package.event_id AND e.host_id=v_package.host_id AND e.is_active AND e.status='active'
    ) THEN RAISE EXCEPTION 'Avantura nije dostupna.'; END IF;
    PERFORM private.lock_booking_resource(p_package_id);

    CASE v_package.booking_mode

        WHEN 'fixed' THEN

            v_start := v_package.start_date;
            v_end := v_package.end_date;

        WHEN 'on_request' THEN

            IF p_start_at IS NULL THEN
                RAISE EXCEPTION
                    'Izaberite datum i vreme.';
            END IF;

            IF v_package.duration_minutes IS NULL
               OR v_package.duration_minutes <= 0
            THEN
                RAISE EXCEPTION
                    'Trajanje ponude nije definisano.';
            END IF;

            v_start := p_start_at;

            v_end := v_start + make_interval(
                mins => v_package.duration_minutes
            );

        WHEN 'flexible' THEN

            v_start := p_start_at;
            v_end := p_end_at;

        ELSE

            RAISE EXCEPTION
                'Nepoznat rezim rezervisanja.';

    END CASE;

    IF v_start IS NULL
       OR v_end IS NULL
       OR NOT isfinite(v_start)
       OR NOT isfinite(v_end)
       OR v_end <= v_start
       OR v_start <= clock_timestamp()
    THEN
        RAISE EXCEPTION
            'Izabrani termin nije validan.';
    END IF;

    IF v_package.start_date IS NOT NULL
       AND v_start < v_package.start_date
    THEN
        RAISE EXCEPTION
            'Termin je van perioda dostupnosti.';
    END IF;

    IF v_package.end_date IS NOT NULL
       AND v_end > v_package.end_date
    THEN
        RAISE EXCEPTION
            'Termin je van perioda dostupnosti.';
    END IF;

    IF v_package.booking_category = 'adventure' THEN

        IF p_quantity <> 1 THEN
            RAISE EXCEPTION
                'Za avanturu se bira broj ucesnika.';
        END IF;

        v_quantity := 1;
        v_required := p_guests;

    ELSIF v_package.booking_category IN (
        'accommodation', 'service', 'rental'
    ) THEN

        v_quantity := p_quantity;
        v_required := p_quantity;

    ELSE

        RAISE EXCEPTION
            'Nepoznata kategorija rezervacije.';

    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.bookings b
        WHERE b.package_id = p_package_id
        AND b.user_id = v_user_id
        AND b.status IN (
            'pending', 'approved', 'confirmed'
        )
        AND b.scheduled_start_at < v_end
        AND b.scheduled_end_at > v_start
    ) THEN
        RAISE EXCEPTION
            'Vec imate rezervaciju ove ponude u tom terminu.';
    END IF;

    v_available :=
        private.get_available_shared_capacity(
            p_package_id,
            v_start,
            v_end
        );

    IF v_required > v_available THEN
        RAISE EXCEPTION
            'Nema dovoljno slobodnog kapaciteta. Dostupno: %',
            v_available;
    END IF;

    INSERT INTO public.bookings (
        package_id,
        host_id,
        user_id,
        first_name,
        last_name,
        email,
        phone,
        guests,
        quantity,
        booking_category,
        note,
        status,
        payment_status,
        total_amount,
        currency,
        scheduled_start_at,
        scheduled_end_at
    )
    VALUES (
        v_package.id,
        v_package.host_id,
        v_user_id,
        v_first_name,
        v_last_name,
        v_email,
        v_phone,
        p_guests,
        v_quantity,
        v_package.booking_category,
        v_note,
        'pending',
        'unpaid',
        0,
        v_package.currency,
        v_start,
        v_end
    )
    RETURNING *
    INTO v_booking;

    RETURN v_booking;

END;
$function$;

-- A private checklist uses the same predicates as the live booking API.
CREATE OR REPLACE FUNCTION private.host_booking_listing_status(p_host uuid)
RETURNS TABLE(category text,resource_id bigint,title text,bookable boolean,issue text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT 'adventure'::text,e.id,e.title,coalesce(d.booking_enabled,false),
 CASE WHEN e.booking_mode='on_request' AND coalesce(e.duration_minutes,0)<=0 THEN 'duration'
      WHEN e.booking_mode='fixed' AND (e.start_date IS NULL OR e.end_date IS NULL OR e.end_date<=e.start_date OR e.start_date<=now()) THEN 'dates'
      WHEN e.end_date IS NOT NULL AND e.end_date<=now() THEN 'dates'
      WHEN coalesce(d.booking_enabled,false) THEN NULL
      WHEN NOT private.host_ready_for_bookings(p_host) THEN 'host_setup'
      ELSE 'listing_setup' END
 FROM public.events e LEFT JOIN LATERAL public.get_event_booking_details(e.id) d ON true
 WHERE e.host_id=p_host AND e.is_active IS TRUE AND e.status='active'
 UNION ALL
 SELECT 'accommodation',a.id,a.title, EXISTS(SELECT 1 FROM public.get_resource_booking_packages('accommodation',a.id)),
 CASE WHEN EXISTS(SELECT 1 FROM public.get_resource_booking_packages('accommodation',a.id)) THEN NULL WHEN NOT private.host_ready_for_bookings(p_host) THEN 'host_setup' ELSE 'listing_setup' END
 FROM public.host_accommodations a WHERE a.host_id=p_host AND a.is_active
 UNION ALL
 SELECT o.offer_type,o.id,o.title, EXISTS(SELECT 1 FROM public.get_resource_booking_packages(o.offer_type,o.id)),
 CASE WHEN EXISTS(SELECT 1 FROM public.get_resource_booking_packages(o.offer_type,o.id)) THEN NULL WHEN NOT private.host_ready_for_bookings(p_host) THEN 'host_setup' ELSE 'listing_setup' END
 FROM public.host_offers o WHERE o.host_id=p_host AND o.is_active;
$$;

CREATE OR REPLACE FUNCTION public.get_my_host_booking_setup()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=auth.uid() AND role='host' AND account_status='active') THEN RAISE EXCEPTION 'Nemate dozvolu.'; END IF;
 RETURN jsonb_build_object(
 'profile_complete',private.is_profile_complete(auth.uid()),
 'legal_accepted',private.booking_legal_ready(auth.uid()),
 'commercial_accepted',EXISTS(SELECT 1 FROM private.host_commercial_acceptances WHERE host_id=auth.uid() AND version='2026-12-07-v1'),
 'can_receive_bookings',private.host_ready_for_bookings(auth.uid()),
 'billing_details',(SELECT details FROM private.host_billing_details WHERE host_id=auth.uid()),
 'commercial_version','2026-12-07-v1',
 'listings',coalesce((SELECT jsonb_agg(to_jsonb(s) ORDER BY s.category,s.resource_id) FROM private.host_booking_listing_status(auth.uid()) s),'[]'::jsonb));
END; $$;

CREATE OR REPLACE FUNCTION public.admin_host_booking_readiness()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=auth.uid() AND is_admin AND account_status='active') THEN RAISE EXCEPTION 'Nemate administratorsku dozvolu.'; END IF;
 RETURN coalesce((SELECT jsonb_agg(jsonb_build_object(
 'host_id',p.id,'name',p.full_name,'username',p.username,
 'profile_complete',private.is_profile_complete(p.id),'legal_accepted',private.booking_legal_ready(p.id),
 'commercial_accepted',EXISTS(SELECT 1 FROM private.host_commercial_acceptances WHERE host_id=p.id AND version='2026-12-07-v1'),
 'ready',private.host_ready_for_bookings(p.id),
 'listings',coalesce((SELECT jsonb_agg(to_jsonb(s) ORDER BY s.category,s.resource_id) FROM private.host_booking_listing_status(p.id) s),'[]'::jsonb))
 ORDER BY p.full_name,p.id) FROM public.profiles p WHERE p.role='host' AND p.account_status='active'),'[]'::jsonb);
END; $$;

-- Revalidate all values the guest saw, atomically, through the existing booking
-- engine and capacity locks. A mismatch raises and rolls back the new row and notifications.
CREATE OR REPLACE FUNCTION public.create_confirmed_booking(
 p_package_id uuid,p_first_name text,p_last_name text,p_email text,
 p_guests integer,p_quantity integer,p_start_at timestamptz,p_end_at timestamptz,
 p_expected_total numeric,p_expected_currency text,p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE b public.bookings%ROWTYPE;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Morate biti prijavljeni.'; END IF;
 IF p_expected_total IS NULL OR p_expected_total<0 OR p_expected_total::text IN ('NaN','Infinity','-Infinity')
 OR p_expected_currency IS NULL OR p_expected_currency NOT IN ('EUR','RSD')
 OR p_start_at IS NULL OR p_end_at IS NULL OR NOT isfinite(p_start_at) OR NOT isfinite(p_end_at) OR p_end_at<=p_start_at
 THEN RAISE EXCEPTION 'Proverite cenu i termin pre rezervacije.'; END IF;
 b:=private.create_booking(p_package_id,p_first_name,p_last_name,p_email,p_guests,p_quantity,p_start_at,p_end_at,p_note);
 IF b.total_amount IS DISTINCT FROM p_expected_total OR b.currency IS DISTINCT FROM p_expected_currency
 OR b.scheduled_start_at IS DISTINCT FROM p_start_at OR b.scheduled_end_at IS DISTINCT FROM p_end_at
 THEN RAISE EXCEPTION USING ERRCODE='PT409',MESSAGE='Cena ili termin su promenjeni. Osvezite ponudu i potvrdite nove podatke.'; END IF;
 RETURN jsonb_build_object('id',b.id,'total_amount',b.total_amount,'currency',b.currency,'status',b.status,'scheduled_start_at',b.scheduled_start_at,'scheduled_end_at',b.scheduled_end_at);
END; $$;

-- Extend the already enabled, weekly-deduplicated in-app reminder. No new
-- cron job, mail, or manual delivery is initiated in this migration.
CREATE OR REPLACE FUNCTION private.send_host_profile_completion_reminders()
RETURNS integer LANGUAGE plpgsql SET search_path='' AS $$
DECLARE sent_count integer; setup_count integer;
BEGIN
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('meetoutdoors'),pg_catalog.hashtext('host-profile-completion'));
 INSERT INTO public.notifications(user_id,type,title,message,is_read)
 SELECT p.id,'host_profile_completion','Dopuni profil domaćina','Dopuni obavezne podatke profila da bi mogao da aktiviraš rezervacije.',false
 FROM public.profiles p WHERE p.role='host' AND p.account_status='active' AND NOT private.is_profile_complete(p.id)
 AND NOT EXISTS(SELECT 1 FROM public.notifications n WHERE n.user_id=p.id AND n.type='host_profile_completion' AND n.from_user_id IS NULL AND (n.is_read IS NOT TRUE OR n.created_at>=now()-interval '7 days'));
 GET DIAGNOSTICS sent_count=ROW_COUNT;
 INSERT INTO public.notifications(user_id,type,title,message,is_read)
 SELECT p.id,'host_booking_setup','Završi podešavanje rezervacija',
 CASE WHEN NOT private.host_ready_for_bookings(p.id) THEN 'Otvori poslovni panel i samostalno potvrdi potrebne uslove za primanje rezervacija.'
 ELSE 'Neke tvoje objavljene ponude još nisu dostupne za rezervisanje. Otvori poslovni panel i proveri podešavanja.' END,false
 FROM public.profiles p WHERE p.role='host' AND p.account_status='active' AND private.is_profile_complete(p.id)
 AND (NOT private.host_ready_for_bookings(p.id) OR EXISTS(SELECT 1 FROM private.host_booking_listing_status(p.id) s WHERE NOT s.bookable))
 AND NOT EXISTS(SELECT 1 FROM public.notifications n WHERE n.user_id=p.id AND n.type='host_booking_setup' AND n.from_user_id IS NULL AND (n.is_read IS NOT TRUE OR n.created_at>=now()-interval '7 days'));
 GET DIAGNOSTICS setup_count=ROW_COUNT;
 RETURN sent_count+setup_count;
END; $$;
REVOKE ALL ON FUNCTION private.booking_legal_ready(uuid),private.host_booking_listing_status(uuid) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.admin_host_booking_readiness(),public.create_confirmed_booking(uuid,text,text,text,integer,integer,timestamptz,timestamptz,numeric,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.admin_host_booking_readiness(),public.create_confirmed_booking(uuid,text,text,text,integer,integer,timestamptz,timestamptz,numeric,text,text) TO authenticated;

