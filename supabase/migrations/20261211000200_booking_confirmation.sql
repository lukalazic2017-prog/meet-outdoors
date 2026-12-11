
-- Confirmation mode is separate from booking_mode (fixed / flexible / on_request schedule).
CREATE TABLE private.host_booking_confirmation_settings(
 package_id uuid PRIMARY KEY REFERENCES public.packages(id) ON DELETE CASCADE,
 confirmation_mode text NOT NULL CHECK(confirmation_mode IN ('request','instant')),
 response_hours integer NOT NULL CHECK(response_hours IN (2,6,12,24,48)),
 updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE private.host_booking_confirmation_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.host_booking_confirmation_settings FROM PUBLIC,anon,authenticated;
ALTER TABLE public.bookings ADD COLUMN confirmation_mode text NOT NULL DEFAULT 'request' CHECK(confirmation_mode IN ('request','instant')),
 ADD COLUMN response_deadline_at timestamptz;
CREATE INDEX bookings_pending_response_deadline_idx ON public.bookings(response_deadline_at) WHERE status='pending';

CREATE FUNCTION public.get_my_booking_confirmation_settings() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE u uuid:=private.require_calendar_host();
BEGIN
 RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('package_id',p.id,'title',p.title,'category',p.booking_category,'confirmation_mode',coalesce(s.confirmation_mode,'request'),'response_hours',coalesce(s.response_hours,24)) ORDER BY p.title,p.id)
 FROM public.packages p LEFT JOIN private.host_booking_confirmation_settings s ON s.package_id=p.id WHERE p.host_id=u AND p.is_active),'[]'::jsonb);
END; $$;
REVOKE ALL ON FUNCTION public.get_my_booking_confirmation_settings() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_booking_confirmation_settings() TO authenticated;

CREATE FUNCTION public.set_my_booking_confirmation_setting(p_package_id uuid,p_mode text,p_response_hours integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE u uuid:=private.require_calendar_host(); p public.packages%rowtype;
BEGIN
 IF p_mode IS NULL OR p_mode NOT IN ('request','instant') OR p_response_hours IS NULL OR p_response_hours NOT IN (2,6,12,24,48) THEN RAISE EXCEPTION 'Neispravna podešavanja rezervacije.'; END IF;
 SELECT * INTO p FROM public.packages WHERE id=p_package_id AND host_id=u AND is_active FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Ponuda nije dostupna.'; END IF;
 IF p_mode='instant' AND NOT private.host_ready_for_bookings(u) THEN RAISE EXCEPTION 'Za instant rezervacije prvo kompletirajte profil i prihvatite komercijalne uslove.'; END IF;
 INSERT INTO private.host_booking_confirmation_settings(package_id,confirmation_mode,response_hours) VALUES(p.id,p_mode,p_response_hours)
 ON CONFLICT(package_id) DO UPDATE SET confirmation_mode=excluded.confirmation_mode,response_hours=excluded.response_hours,updated_at=now();
 RETURN jsonb_build_object('confirmation_mode',p_mode,'response_hours',p_response_hours);
END; $$;
REVOKE ALL ON FUNCTION public.set_my_booking_confirmation_setting(uuid,text,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.set_my_booking_confirmation_setting(uuid,text,integer) TO authenticated;

CREATE FUNCTION public.get_booking_confirmation_setting(p_package_id uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
 SELECT jsonb_build_object('confirmation_mode',coalesce(s.confirmation_mode,'request'),'response_hours',coalesce(s.response_hours,24))
 FROM public.packages p LEFT JOIN private.host_booking_confirmation_settings s ON s.package_id=p.id
 WHERE auth.uid() IS NOT NULL AND p.id=p_package_id AND p.is_active;
$$;
REVOKE ALL ON FUNCTION public.get_booking_confirmation_setting(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_booking_confirmation_setting(uuid) TO authenticated;

-- The existing insert guard requires pending. This trigger runs AFTER that guard
-- and AFTER the price/capacity validation, before INSERT completes.
CREATE FUNCTION private.apply_booking_confirmation_snapshot() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE m text; hours integer;
BEGIN
 IF TG_OP='UPDATE' THEN
  IF NEW.confirmation_mode IS DISTINCT FROM OLD.confirmation_mode OR NEW.response_deadline_at IS DISTINCT FROM OLD.response_deadline_at THEN RAISE EXCEPTION 'Pravila potvrde rezervacije ne mogu se naknadno menjati.'; END IF;
  RETURN NEW;
 END IF;
 SELECT s.confirmation_mode,s.response_hours INTO m,hours FROM private.host_booking_confirmation_settings s WHERE s.package_id=NEW.package_id;
 NEW.confirmation_mode:=coalesce(m,'request');
 IF NEW.confirmation_mode='instant' THEN
  IF NOT private.host_ready_for_bookings(NEW.host_id) THEN RAISE EXCEPTION 'Domaćin trenutno ne ispunjava uslove za rezervacije.'; END IF;
  NEW.status:='approved';NEW.approved_at:=clock_timestamp();NEW.response_deadline_at:=NULL;
 ELSE
  NEW.response_deadline_at:=least(NEW.scheduled_start_at,clock_timestamp()+make_interval(hours=>coalesce(hours,24)));
 END IF;
 RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION private.apply_booking_confirmation_snapshot() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER zzzzzzz_booking_confirmation_snapshot BEFORE INSERT OR UPDATE ON public.bookings FOR EACH ROW EXECUTE FUNCTION private.apply_booking_confirmation_snapshot();

CREATE FUNCTION private.notify_instant_booking() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
BEGIN
 INSERT INTO public.booking_checkin_tokens(booking_id) VALUES(NEW.id) ON CONFLICT(booking_id) DO NOTHING;
 INSERT INTO public.notifications(user_id,type,title,message,booking_id,is_read) VALUES
 (NEW.user_id,'booking_approved','Rezervacija je odmah potvrđena','Kontakt domaćina i QR kod dostupni su u sekciji Moje rezervacije.',NEW.id,false),
 (NEW.host_id,'booking_request','Nova potvrđena rezervacija','Instant rezervacija je potvrđena. Pregledajte detalje u panelu rezervacija.',NEW.id,false);
 RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION private.notify_instant_booking() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER notify_instant_booking AFTER INSERT ON public.bookings FOR EACH ROW WHEN (NEW.confirmation_mode='instant' AND NEW.status='approved') EXECUTE FUNCTION private.notify_instant_booking();

CREATE OR REPLACE FUNCTION private.guard_booking_approval_time()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN

    IF OLD.status IS NOT DISTINCT FROM NEW.status THEN
        RETURN NEW;
    END IF;

    IF OLD.status = 'pending'
       AND NEW.status IN ('approved', 'confirmed')
    THEN

        IF OLD.scheduled_start_at IS NULL
           OR OLD.scheduled_end_at IS NULL
        THEN
            RAISE EXCEPTION
                'Rezervacija nema validan zakazani termin.';
        END IF;

        IF clock_timestamp() >= least(OLD.scheduled_start_at,coalesce(OLD.response_deadline_at,OLD.scheduled_start_at)) THEN
            RAISE EXCEPTION
                'Rok za odobravanje rezervacije je istekao.';
        END IF;

    END IF;

    RETURN NEW;

END;
$function$;
CREATE OR REPLACE FUNCTION private.guard_booking_status_transition()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_actor uuid := auth.uid();
BEGIN

    IF NEW.status IS NOT DISTINCT FROM OLD.status THEN
        RETURN NEW;
    END IF;

    

        IF OLD.status IN ('approved', 'confirmed')
           AND NEW.status IN ('completed', 'not_completed')
           AND OLD.scheduled_end_at IS NOT NULL
           AND clock_timestamp() >= OLD.scheduled_end_at
           AND private.has_admin_booking_resolution(
               OLD.id,
               NEW.status
           )
        THEN
            RETURN NEW;
        END IF;

        

        -- BOOKING_EXPIRATION_GUARD

        IF NEW.status = 'expired' THEN

            IF v_actor IS NOT NULL
               OR OLD.status <> 'pending'
               OR OLD.scheduled_start_at IS NULL
               OR clock_timestamp() < least(OLD.scheduled_start_at,coalesce(OLD.response_deadline_at,OLD.scheduled_start_at))
            THEN
                RAISE EXCEPTION
                    'Zahtev ne ispunjava uslove za automatski istek.';
            END IF;

            RETURN NEW;

        END IF;

        IF v_actor IS NULL OR NOT EXISTS (

        

        
        SELECT 1
        FROM public.profiles
        WHERE id = v_actor
        AND account_status = 'active'
    ) THEN
        RAISE EXCEPTION 'Nalog nije aktivan.';
    END IF;

    IF v_actor IS DISTINCT FROM OLD.host_id
       AND v_actor IS DISTINCT FROM OLD.user_id
    THEN
        RAISE EXCEPTION 'Nemate pristup rezervaciji.';
    END IF;

    IF NEW.status IN ('approved', 'confirmed', 'rejected')
       AND v_actor IS DISTINCT FROM OLD.host_id
    THEN
        RAISE EXCEPTION
            'Samo domacin moze doneti ovu odluku.';
    END IF;

    IF NEW.status = 'not_completed' THEN

        IF OLD.status NOT IN ('approved', 'confirmed')
           OR OLD.scheduled_end_at IS NULL
           OR clock_timestamp() < OLD.scheduled_end_at
        THEN
            RAISE EXCEPTION
                'Rezervacija ne ispunjava uslove.';
        END IF;

        IF NOT EXISTS (
            SELECT 1
            FROM public.booking_completion_confirmations c
            WHERE c.booking_id = OLD.id
            AND c.participant_role = 'host'
            AND c.confirmed_by = OLD.host_id
            AND c.outcome = 'not_completed'
            AND c.confirmed_at >= OLD.scheduled_end_at
        ) OR NOT EXISTS (
            SELECT 1
            FROM public.booking_completion_confirmations c
            WHERE c.booking_id = OLD.id
            AND c.participant_role = 'user'
            AND c.confirmed_by = OLD.user_id
            AND c.outcome = 'not_completed'
            AND c.confirmed_at >= OLD.scheduled_end_at
        ) THEN
            RAISE EXCEPTION
                'Potrebne su dve negativne potvrde.';
        END IF;

        RETURN NEW;

    END IF;

    IF (
        OLD.status = 'pending'
        AND NEW.status IN (
            'approved', 'confirmed', 'rejected', 'cancelled'
        )
    ) OR (
        OLD.status = 'approved'
        AND NEW.status IN (
            'confirmed', 'completed', 'cancelled'
        )
    ) OR (
        OLD.status = 'confirmed'
        AND NEW.status IN ('completed', 'cancelled')
    ) THEN

        RETURN NEW;

    END IF;

    RAISE EXCEPTION
        'Promena statusa rezervacije nije dozvoljena.';

END;
$function$;
CREATE OR REPLACE FUNCTION public.process_expired_bookings()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_booking record;
    v_count integer := 0;
    v_now timestamptz := clock_timestamp();
BEGIN

    IF auth.uid() IS NOT NULL THEN
        RAISE EXCEPTION
            'Funkcija je namenjena sistemskim procesima.';
    END IF;

    FOR v_booking IN

        SELECT
            b.id,
            b.user_id,
            b.host_id

        FROM public.bookings b

        WHERE b.status = 'pending'

        AND b.scheduled_start_at IS NOT NULL

        AND least(b.scheduled_start_at,coalesce(b.response_deadline_at,b.scheduled_start_at)) <= v_now

        ORDER BY least(b.scheduled_start_at,coalesce(b.response_deadline_at,b.scheduled_start_at)), b.id

        LIMIT 200

        FOR UPDATE OF b SKIP LOCKED

    LOOP

        UPDATE public.bookings
        SET status = 'expired'
        WHERE id = v_booking.id
        AND status = 'pending';

        IF FOUND THEN

            INSERT INTO public.notifications (
                user_id,
                type,
                title,
                message,
                booking_id,
                is_read
            )
            VALUES (
                v_booking.user_id,
                'booking_expired',
                'Zahtev za rezervaciju je istekao',
                'Domacin nije prihvatio vas zahtev '
                || 'u predvidjenom roku.',
                v_booking.id,
                false
            );

            v_count := v_count + 1;

        END IF;

    END LOOP;

    RETURN v_count;

END;
$function$;
REVOKE EXECUTE ON FUNCTION public.process_expired_bookings() FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.create_confirmed_booking(p_package_id uuid, p_first_name text, p_last_name text, p_email text, p_guests integer, p_quantity integer, p_start_at timestamp with time zone, p_end_at timestamp with time zone, p_expected_total numeric, p_expected_currency text, p_note text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
 RETURN jsonb_build_object('id',b.id,'total_amount',b.total_amount,'currency',b.currency,'status',b.status,'response_deadline_at',b.response_deadline_at,'confirmation_mode',b.confirmation_mode,'scheduled_start_at',b.scheduled_start_at,'scheduled_end_at',b.scheduled_end_at);
END; $function$;

-- A changed confirmation mode must be reviewed by the guest, just like changed price.
CREATE FUNCTION public.create_booking_with_confirmation(p_package_id uuid,p_first_name text,p_last_name text,p_email text,p_guests integer,p_quantity integer,p_start_at timestamptz,p_end_at timestamptz,p_expected_total numeric,p_expected_currency text,p_expected_mode text,p_expected_response_hours integer,p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE settings jsonb; result jsonb;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Morate biti prijavljeni.'; END IF;
 PERFORM 1 FROM public.packages WHERE id=p_package_id FOR UPDATE;
 settings:=public.get_booking_confirmation_setting(p_package_id);
 IF settings IS NULL OR settings->>'confirmation_mode' IS DISTINCT FROM p_expected_mode OR (settings->>'response_hours')::integer IS DISTINCT FROM p_expected_response_hours THEN
  RAISE EXCEPTION USING ERRCODE='PT409',MESSAGE='Pravila potvrde su promenjena. Osvežite ponudu i ponovo potvrdite rezervaciju.';
 END IF;
 result:=public.create_confirmed_booking(p_package_id,p_first_name,p_last_name,p_email,p_guests,p_quantity,p_start_at,p_end_at,p_expected_total,p_expected_currency,p_note);
 RETURN result;
END; $$;
REVOKE ALL ON FUNCTION public.create_booking_with_confirmation(uuid,text,text,text,integer,integer,timestamptz,timestamptz,numeric,text,text,integer,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.create_booking_with_confirmation(uuid,text,text,text,integer,integer,timestamptz,timestamptz,numeric,text,text,integer,text) TO authenticated;

-- Enable only non-financial expiration after the migration and tests, separately.
