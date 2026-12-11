
-- Notice deadlines are informational; no penalty, charge, or refund is calculated.
CREATE TABLE private.host_booking_cancellation_settings(
 package_id uuid PRIMARY KEY REFERENCES public.packages(id) ON DELETE CASCADE,
 notice_hours integer NOT NULL CHECK(notice_hours IN(0,24,48,72,168)),
 updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE private.host_booking_cancellation_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.host_booking_cancellation_settings FROM PUBLIC,anon,authenticated;
ALTER TABLE public.bookings ADD COLUMN cancellation_notice_hours integer NOT NULL DEFAULT 0 CHECK(cancellation_notice_hours IN(0,24,48,72,168)),
 ADD COLUMN cancellation_deadline_at timestamptz,
 ADD COLUMN cancellation_actor text CHECK(cancellation_actor IN('guest','host')),
 ADD COLUMN cancellation_reason_code text CHECK(cancellation_reason_code IN('change_of_plans','weather','safety','host_unavailable','other','unspecified')),
 ADD COLUMN cancellation_reason text CHECK(char_length(cancellation_reason)<=500),
 ADD COLUMN cancellation_classification text CHECK(cancellation_classification IN('withdrawn','within_notice','late_notice','host_cancelled','weather_or_safety'));
GRANT SELECT(cancellation_notice_hours,cancellation_deadline_at,cancellation_actor,cancellation_reason_code,cancellation_reason,cancellation_classification) ON public.bookings TO authenticated;

CREATE FUNCTION public.get_my_booking_cancellation_settings() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE u uuid:=private.require_calendar_host();
BEGIN
 RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('package_id',p.id,'title',p.title,'category',p.booking_category,'notice_hours',coalesce(c.notice_hours,0)) ORDER BY p.title,p.id) FROM public.packages p LEFT JOIN private.host_booking_cancellation_settings c ON c.package_id=p.id WHERE p.host_id=u AND p.is_active),'[]'::jsonb);
END; $$;
REVOKE ALL ON FUNCTION public.get_my_booking_cancellation_settings() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_booking_cancellation_settings() TO authenticated;
CREATE FUNCTION public.set_my_booking_cancellation_setting(p_package_id uuid,p_notice_hours integer) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE u uuid:=private.require_calendar_host(); pkg uuid;
BEGIN
 IF p_notice_hours IS NULL OR p_notice_hours NOT IN(0,24,48,72,168) THEN RAISE EXCEPTION 'Neispravan rok za otkazivanje.'; END IF;
 SELECT id INTO pkg FROM public.packages WHERE id=p_package_id AND host_id=u AND is_active FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Ponuda nije dostupna.'; END IF;
 INSERT INTO private.host_booking_cancellation_settings(package_id,notice_hours) VALUES(pkg,p_notice_hours)
 ON CONFLICT(package_id) DO UPDATE SET notice_hours=excluded.notice_hours,updated_at=now();
 RETURN true;
END; $$;
REVOKE ALL ON FUNCTION public.set_my_booking_cancellation_setting(uuid,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.set_my_booking_cancellation_setting(uuid,integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_booking_confirmation_setting(p_package_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT jsonb_build_object('confirmation_mode',coalesce(s.confirmation_mode,'request'),'response_hours',coalesce(s.response_hours,24),'cancellation_hours',coalesce((SELECT c.notice_hours FROM private.host_booking_cancellation_settings c WHERE c.package_id=p.id),0))
 FROM public.packages p LEFT JOIN private.host_booking_confirmation_settings s ON s.package_id=p.id
 WHERE auth.uid() IS NOT NULL AND p.id=p_package_id AND p.is_active;
$function$;

CREATE FUNCTION private.snapshot_booking_cancellation_policy() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE actor uuid:=auth.uid();
BEGIN
 IF TG_OP='INSERT' THEN
  NEW.cancellation_notice_hours:=coalesce((SELECT notice_hours FROM private.host_booking_cancellation_settings WHERE package_id=NEW.package_id),0);
  NEW.cancellation_deadline_at:=NEW.scheduled_start_at-make_interval(hours=>NEW.cancellation_notice_hours);
  NEW.cancellation_actor:=NULL; NEW.cancellation_reason_code:=NULL; NEW.cancellation_reason:=NULL; NEW.cancellation_classification:=NULL;
  RETURN NEW;
 END IF;
 IF NEW.cancellation_notice_hours IS DISTINCT FROM OLD.cancellation_notice_hours OR NEW.cancellation_deadline_at IS DISTINCT FROM OLD.cancellation_deadline_at THEN RAISE EXCEPTION 'Uslovi otkazivanja ne mogu se naknadno menjati.'; END IF;
 IF NEW.status='cancelled' AND OLD.status IN('pending','approved','confirmed') THEN
  IF actor=OLD.host_id THEN NEW.cancellation_actor:='host'; ELSIF actor=OLD.user_id THEN NEW.cancellation_actor:='guest'; ELSE RAISE EXCEPTION 'Nemate pristup rezervaciji.'; END IF;
  NEW.cancellation_reason_code:=coalesce(NEW.cancellation_reason_code,'unspecified');
  IF NEW.cancellation_reason_code='host_unavailable' AND NEW.cancellation_actor<>'host' THEN RAISE EXCEPTION 'Neispravan razlog otkazivanja.'; END IF;
  NEW.cancellation_reason:=nullif(btrim(NEW.cancellation_reason),'');
  IF NEW.cancellation_reason_code='other' AND coalesce(char_length(NEW.cancellation_reason),0)<3 THEN RAISE EXCEPTION 'Navedite razlog otkazivanja.'; END IF;
  NEW.cancellation_classification:=CASE WHEN OLD.status='pending' THEN 'withdrawn'
   WHEN NEW.cancellation_reason_code IN('weather','safety') THEN 'weather_or_safety'
   WHEN NEW.cancellation_actor='host' THEN 'host_cancelled'
   WHEN clock_timestamp()<=coalesce(OLD.cancellation_deadline_at,OLD.scheduled_start_at) THEN 'within_notice'
   ELSE 'late_notice' END;
  RETURN NEW;
 END IF;
 IF NEW.cancellation_actor IS DISTINCT FROM OLD.cancellation_actor OR NEW.cancellation_reason_code IS DISTINCT FROM OLD.cancellation_reason_code OR NEW.cancellation_reason IS DISTINCT FROM OLD.cancellation_reason OR NEW.cancellation_classification IS DISTINCT FROM OLD.cancellation_classification THEN RAISE EXCEPTION 'Evidencija otkazivanja se ne može menjati.'; END IF;
 RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION private.snapshot_booking_cancellation_policy() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER zzzzzzzz_booking_cancellation_snapshot BEFORE INSERT OR UPDATE ON public.bookings FOR EACH ROW EXECUTE FUNCTION private.snapshot_booking_cancellation_policy();

-- Price, confirmation and cancellation policy are rechecked under the same package lock.
CREATE FUNCTION public.create_booking_with_policies(p_package_id uuid,p_first_name text,p_last_name text,p_email text,p_guests integer,p_quantity integer,p_start_at timestamptz,p_end_at timestamptz,p_expected_total numeric,p_expected_currency text,p_expected_mode text,p_expected_response_hours integer,p_expected_cancellation_hours integer,p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE s jsonb; result jsonb;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Morate biti prijavljeni.'; END IF;
 PERFORM 1 FROM public.packages WHERE id=p_package_id FOR UPDATE;
 s:=public.get_booking_confirmation_setting(p_package_id);
 IF s IS NULL OR (s->>'cancellation_hours')::integer IS DISTINCT FROM p_expected_cancellation_hours THEN RAISE EXCEPTION USING ERRCODE='PT409',MESSAGE='Uslovi otkazivanja su promenjeni. Proverite i potvrdite nove uslove.'; END IF;
 result:=public.create_booking_with_confirmation(p_package_id,p_first_name,p_last_name,p_email,p_guests,p_quantity,p_start_at,p_end_at,p_expected_total,p_expected_currency,p_expected_mode,p_expected_response_hours,p_note);
 RETURN result;
END; $$;
REVOKE ALL ON FUNCTION public.create_booking_with_policies(uuid,text,text,text,integer,integer,timestamptz,timestamptz,numeric,text,text,integer,integer,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.create_booking_with_policies(uuid,text,text,text,integer,integer,timestamptz,timestamptz,numeric,text,text,integer,integer,text) TO authenticated;

CREATE FUNCTION public.cancel_my_booking(p_booking_id uuid,p_expected_status text,p_reason_code text,p_reason text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE actor uuid:=auth.uid(); b public.bookings%rowtype;
BEGIN
 IF actor IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=actor AND account_status='active') THEN RAISE EXCEPTION 'Nalog nije aktivan.'; END IF;
 IF p_reason_code IS NULL OR p_reason_code NOT IN('change_of_plans','weather','safety','host_unavailable','other') OR char_length(coalesce(p_reason,''))>500 THEN RAISE EXCEPTION 'Izaberite validan razlog otkazivanja.'; END IF;
 SELECT * INTO b FROM public.bookings WHERE id=p_booking_id AND (host_id=actor OR user_id=actor) FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Rezervacija nije dostupna.'; END IF;
 IF b.status IS DISTINCT FROM p_expected_status OR b.status NOT IN('pending','approved','confirmed') THEN RAISE EXCEPTION 'Status rezervacije je promenjen. Osvežite stranicu.'; END IF;
 IF actor=b.host_id AND b.status='pending' THEN RAISE EXCEPTION 'Zahtev koji još nije prihvaćen treba odbiti.'; END IF;
 IF b.status='pending' AND b.scheduled_start_at<=clock_timestamp() THEN RAISE EXCEPTION 'Termin je istekao.'; END IF;
 UPDATE public.bookings SET status='cancelled',cancellation_reason_code=p_reason_code,cancellation_reason=p_reason WHERE id=b.id RETURNING * INTO b;
 RETURN jsonb_build_object('id',b.id,'status',b.status,'classification',b.cancellation_classification,'actor',b.cancellation_actor);
END; $$;
REVOKE ALL ON FUNCTION public.cancel_my_booking(uuid,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_my_booking(uuid,text,text,text) TO authenticated;
