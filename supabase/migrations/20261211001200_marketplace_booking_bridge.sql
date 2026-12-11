
-- One accepted Marketplace offer may be linked to one standard booking.
-- Existing contact-only agreements remain unchanged. No price overrides.
CREATE TABLE private.marketplace_booking_links(
 response_id uuid PRIMARY KEY REFERENCES public.adventure_intent_responses(id) ON DELETE RESTRICT,
 booking_id uuid NOT NULL UNIQUE REFERENCES public.bookings(id) ON DELETE RESTRICT,
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE private.marketplace_booking_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.marketplace_booking_links FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.get_marketplace_booking_context(p_response_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
DECLARE a uuid:=auth.uid(); i public.adventure_intents%rowtype; r public.adventure_intent_responses%rowtype;
 p public.packages%rowtype; b public.bookings%rowtype; reason text; total numeric; rid bigint;
BEGIN
 IF a IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=a AND account_status='active' AND onboarding_required IS NOT TRUE) THEN RAISE EXCEPTION 'Prijavite se.' USING ERRCODE='42501'; END IF;
 SELECT * INTO r FROM public.adventure_intent_responses WHERE id=p_response_id;
 SELECT * INTO i FROM public.adventure_intents WHERE id=r.intent_id;
 IF r.id IS NULL OR i.id IS NULL OR a NOT IN(i.user_id,r.host_id) OR r.status<>'accepted' OR i.status<>'matched' OR r.intent_revision IS DISTINCT FROM i.revision THEN RAISE EXCEPTION 'Dogovor nije dostupan.' USING ERRCODE='42501'; END IF;
 SELECT b0.* INTO b FROM private.marketplace_booking_links l JOIN public.bookings b0 ON b0.id=l.booking_id WHERE l.response_id=r.id;
 IF FOUND THEN RETURN jsonb_build_object('booking_id',b.id,'booking_status',b.status,'total',b.total_amount,'currency',b.currency,'party',CASE WHEN a=i.user_id THEN 'guest' ELSE 'host' END,'ready',false); END IF;
 IF EXISTS(SELECT 1 FROM marketplace_monitor_private.outcomes WHERE response_id=r.id) THEN reason:='Ishod ovog dogovora je već evidentiran.';
 ELSIF r.package_id IS NULL AND r.event_id IS NULL THEN reason:='Dogovor nema povezanu ponudu za rezervisanje.';
 ELSE
  SELECT * INTO p FROM public.packages p0 WHERE p0.host_id=r.host_id AND p0.is_active
   AND (CASE WHEN r.package_id IS NOT NULL THEN p0.id=r.package_id ELSE p0.event_id=r.event_id END)
   AND p0.booking_category=i.intent_type ORDER BY p0.id LIMIT 1;
  IF NOT FOUND OR NOT private.host_ready_for_bookings(r.host_id) THEN reason:='Povezana ponuda nije spremna za rezervisanje.';
  ELSIF r.proposed_price IS NULL OR r.proposed_price<0 OR r.proposed_price::text IN('NaN','Infinity','-Infinity') OR r.currency NOT IN('EUR','RSD') OR i.people_count NOT BETWEEN 1 AND 100 THEN reason:='Dogovor nema podržanu cenu ili broj osoba.';
  ELSIF r.currency IS DISTINCT FROM p.currency THEN reason:='Valuta dogovora se razlikuje od valute ponude.';
  ELSE
   total:=round(r.proposed_price*i.people_count,2);
   rid:=CASE p.booking_category WHEN 'adventure' THEN p.event_id WHEN 'accommodation' THEN p.accommodation_id ELSE p.offer_id END;
   IF rid IS NULL THEN reason:='Nema povezane javne ponude.'; END IF;
  END IF;
 END IF;
 RETURN jsonb_build_object('ready',reason IS NULL,'reason',reason,'party',CASE WHEN a=i.user_id THEN 'guest' ELSE 'host' END,
 'package_id',p.id,'category',p.booking_category,'resource_id',rid,'guests',i.people_count,'start_date',i.start_date,'end_date',i.end_date,'total',total,'currency',r.currency);
END; $$;
REVOKE ALL ON FUNCTION public.get_marketplace_booking_context(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_marketplace_booking_context(uuid) TO authenticated;

CREATE FUNCTION public.create_marketplace_booking(p_response_id uuid,p_package_id uuid,p_first_name text,p_last_name text,p_email text,p_guests integer,p_quantity integer,p_start_at timestamptz,p_end_at timestamptz,p_expected_total numeric,p_expected_currency text,p_expected_mode text,p_expected_response_hours integer,p_expected_cancellation_hours integer,p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE a uuid:=auth.uid(); i public.adventure_intents%rowtype; r public.adventure_intent_responses%rowtype; p public.packages%rowtype; c jsonb; result jsonb; tz text; local_start date; local_end date;
BEGIN
 IF a IS NULL THEN RAISE EXCEPTION 'Prijavite se.' USING ERRCODE='42501'; END IF;
 SELECT i0.* INTO i FROM public.adventure_intents i0 JOIN public.adventure_intent_responses r0 ON r0.intent_id=i0.id WHERE r0.id=p_response_id AND i0.user_id=a FOR UPDATE OF i0;
 IF NOT FOUND THEN RAISE EXCEPTION 'Dogovor nije dostupan.' USING ERRCODE='42501'; END IF;
 SELECT * INTO r FROM public.adventure_intent_responses WHERE id=p_response_id FOR UPDATE;
 c:=public.get_marketplace_booking_context(p_response_id);
 IF c->>'booking_id' IS NOT NULL THEN RAISE EXCEPTION 'Za ovaj dogovor već postoji rezervacija. Otvorite Moje rezervacije.'; END IF;
 IF NOT coalesce((c->>'ready')::boolean,false) OR c->>'party'<>'guest' THEN RAISE EXCEPTION 'Dogovor nije spreman za rezervisanje.'; END IF;
 IF p_package_id IS DISTINCT FROM (c->>'package_id')::uuid OR p_guests IS DISTINCT FROM i.people_count THEN RAISE EXCEPTION 'Ponuda i broj osoba moraju odgovarati prihvaćenom dogovoru.'; END IF;
 IF p_expected_total IS DISTINCT FROM (c->>'total')::numeric OR p_expected_currency IS DISTINCT FROM c->>'currency' THEN RAISE EXCEPTION USING ERRCODE='PT409',MESSAGE='Cena termina se razlikuje od prihvaćenog dogovora. Neće biti automatski promenjena.'; END IF;
 SELECT * INTO p FROM public.packages WHERE id=p_package_id AND host_id=r.host_id AND is_active FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Ponuda više nije aktivna.'; END IF;
 tz:=p.booking_timezone;
 IF p.booking_category='accommodation' THEN SELECT booking_timezone INTO tz FROM public.host_accommodations WHERE id=p.accommodation_id AND host_id=r.host_id;
 ELSIF p.booking_category IN('service','rental') THEN SELECT booking_timezone INTO tz FROM public.host_offers WHERE id=p.offer_id AND host_id=r.host_id; END IF;
 IF tz IS NULL OR p_start_at IS NULL OR p_end_at IS NULL OR NOT isfinite(p_start_at) OR NOT isfinite(p_end_at) OR p_end_at<=p_start_at THEN RAISE EXCEPTION 'Izaberite tačan termin.'; END IF;
 local_start:=(p_start_at AT TIME ZONE tz)::date;
 local_end:=CASE WHEN p.booking_category='accommodation' THEN (p_end_at AT TIME ZONE tz)::date ELSE ((p_end_at-interval '1 microsecond') AT TIME ZONE tz)::date END;
 IF (i.start_date IS NOT NULL AND local_start<i.start_date) OR (i.end_date IS NOT NULL AND (local_start>i.end_date OR local_end>i.end_date)) THEN RAISE EXCEPTION 'Termin mora biti u okviru datuma prihvaćene potražnje.'; END IF;
 result:=public.create_booking_with_policies(p_package_id,p_first_name,p_last_name,p_email,p_guests,p_quantity,p_start_at,p_end_at,p_expected_total,p_expected_currency,p_expected_mode,p_expected_response_hours,p_expected_cancellation_hours,p_note);
 INSERT INTO private.marketplace_booking_links(response_id,booking_id) VALUES(r.id,(result->>'id')::uuid);
 RETURN result||jsonb_build_object('marketplace_response_id',r.id);
END; $$;
REVOKE ALL ON FUNCTION public.create_marketplace_booking(uuid,uuid,text,text,text,integer,integer,timestamptz,timestamptz,numeric,text,text,integer,integer,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.create_marketplace_booking(uuid,uuid,text,text,text,integer,integer,timestamptz,timestamptz,numeric,text,text,integer,integer,text) TO authenticated;

CREATE OR REPLACE FUNCTION marketplace_monitor_private.report_outcome(p_response_id uuid, p_outcome text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE a uuid:=auth.uid(); r record; party_name text; other_id uuid; before_state jsonb; after_state jsonb; previous text;
BEGIN
  IF p_outcome IS NULL OR p_outcome NOT IN ('realized','not_realized') THEN RAISE EXCEPTION 'Invalid outcome'; END IF;
  IF a IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=a AND account_status='active' AND onboarding_required IS NOT TRUE) THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501';
  END IF;
  -- Serialize concurrent reports for this accepted offer.
  SELECT i.id AS intent_id,i.user_id,r0.host_id INTO r FROM public.adventure_intent_responses r0
  JOIN public.adventure_intents i ON i.id=r0.intent_id
  WHERE r0.id=p_response_id AND r0.status='accepted' AND i.status='matched'
  FOR UPDATE OF r0;
  IF NOT FOUND OR a NOT IN (r.user_id,r.host_id) THEN RAISE EXCEPTION 'Not a participant' USING ERRCODE='42501'; END IF;
  IF EXISTS(SELECT 1 FROM private.marketplace_booking_links WHERE response_id=p_response_id) THEN RAISE EXCEPTION 'Ishod povezane rezervacije potvrđuje se u rezervacijama.'; END IF;
  party_name:=CASE WHEN a=r.user_id THEN 'user' ELSE 'host' END;
  other_id:=CASE WHEN party_name='user' THEN r.host_id ELSE r.user_id END;
  before_state:=marketplace_monitor_private.state(p_response_id);
  previous:=before_state->>(party_name||'_outcome');
  IF previous=p_outcome THEN RETURN before_state||jsonb_build_object('party',party_name,'own_outcome',previous); END IF;
  IF before_state->>'status' IN ('realized','not_realized') THEN RAISE EXCEPTION 'Both participants already confirmed the outcome'; END IF;
  INSERT INTO marketplace_monitor_private.outcomes(response_id,party,outcome,reported_at)
  VALUES(p_response_id,party_name,p_outcome,now())
  ON CONFLICT(response_id,party) DO UPDATE SET outcome=excluded.outcome,reported_at=excluded.reported_at;
  after_state:=marketplace_monitor_private.state(p_response_id);
  -- A first report or a resolved outcome creates one in-app status reminder.
  IF previous IS NULL OR after_state->>'status' IN ('realized','not_realized') THEN
    INSERT INTO public.notifications(user_id,type,title,message,adventure_intent_id,from_user_id,is_read)
    VALUES(other_id,CASE WHEN party_name='user' THEN 'marketplace_outcome_host' ELSE 'marketplace_outcome_user' END,
      CASE WHEN after_state->>'status'='realized' THEN 'Realizacija je potvrđena'
           WHEN after_state->>'status'='not_realized' THEN 'Nerealizovana ponuda potvrđena'
           ELSE 'Potvrdi ishod dogovora' END,
      CASE WHEN after_state->>'status' IN ('realized','not_realized') THEN 'Obe strane su potvrdile ishod dogovora na Marketplace-u.'
           ELSE 'Druga strana je evidentirala ishod. Otvori dogovor i potvrdi da li je realizovan.' END,
      r.intent_id,a,false);
  END IF;
  RETURN after_state||jsonb_build_object('party',party_name,'own_outcome',p_outcome);
END;
$function$;

-- Existing monitoring uses the canonical booking outcome once linked.
CREATE OR REPLACE FUNCTION marketplace_monitor_private.state(p_response_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SET search_path TO '' AS $$
 WITH votes AS (
 SELECT max(outcome) FILTER(WHERE party='user') u,max(outcome) FILTER(WHERE party='host') h,
 max(reported_at) FILTER(WHERE party='user') ut,max(reported_at) FILTER(WHERE party='host') ht
 FROM marketplace_monitor_private.outcomes WHERE response_id=p_response_id
 ), linked AS (
 SELECT b.id,b.status FROM private.marketplace_booking_links l JOIN public.bookings b ON b.id=l.booking_id WHERE l.response_id=p_response_id
 )
 SELECT jsonb_build_object('status',CASE WHEN l.id IS NOT NULL THEN CASE WHEN l.status='completed' THEN 'realized' WHEN l.status IN('cancelled','rejected','expired','not_completed') THEN 'not_realized' ELSE 'awaiting' END
 WHEN u IS NULL AND h IS NULL THEN 'awaiting' WHEN u IS NULL OR h IS NULL THEN 'one_report' WHEN u<>h THEN 'conflict' ELSE u END,
 'user_outcome',u,'host_outcome',h,'user_reported_at',ut,'host_reported_at',ht,'booking_id',l.id,'booking_status',l.status)
 FROM votes LEFT JOIN linked l ON true;
$$;
