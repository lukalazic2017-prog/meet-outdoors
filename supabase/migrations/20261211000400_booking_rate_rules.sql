
-- Per-offer rate rules; date ranges are inclusive. ISO weekdays 1=Monday,7=Sunday.
CREATE TABLE private.host_booking_rate_rules (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 package_id uuid NOT NULL REFERENCES public.packages(id) ON DELETE CASCADE,
 label text NOT NULL CHECK(char_length(label) BETWEEN 1 AND 80),
 valid_from date, valid_to date,
 weekdays integer[] NOT NULL DEFAULT ARRAY[1,2,3,4,5,6,7],
 unit_price numeric(14,2) NOT NULL CHECK(unit_price>=0 AND unit_price::text NOT IN ('NaN','Infinity','-Infinity')),
 currency text NOT NULL CHECK(currency IN ('EUR','RSD')),
 priority integer NOT NULL CHECK(priority BETWEEN 1 AND 100),
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK((valid_from IS NULL AND valid_to IS NULL) OR (valid_from IS NOT NULL AND valid_to IS NOT NULL AND isfinite(valid_from) AND isfinite(valid_to) AND valid_to>=valid_from)),
 CHECK(cardinality(weekdays) BETWEEN 1 AND 7 AND weekdays <@ ARRAY[1,2,3,4,5,6,7])
);
CREATE INDEX host_booking_rate_rules_package ON private.host_booking_rate_rules(package_id,priority DESC);
ALTER TABLE private.host_booking_rate_rules ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.host_booking_rate_rules FROM PUBLIC,anon,authenticated;
CREATE TABLE private.host_booking_discounts (
 package_id uuid PRIMARY KEY REFERENCES public.packages(id) ON DELETE CASCADE,
 min_nights integer NOT NULL CHECK(min_nights BETWEEN 2 AND 365),
 percent_off numeric(5,2) NOT NULL CHECK(percent_off BETWEEN 0 AND 90 AND percent_off::text<>'NaN'),
 updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE private.host_booking_discounts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.host_booking_discounts FROM PUBLIC,anon,authenticated;
ALTER TABLE public.bookings ADD COLUMN price_breakdown jsonb;
GRANT SELECT(price_breakdown) ON public.bookings TO authenticated;

CREATE FUNCTION private.get_booking_daily_rate(p_package_id uuid,p_date date,p_base numeric,p_currency text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
 SELECT coalesce((SELECT jsonb_build_object('unit_price',r.unit_price,'label',r.label,'rule_id',r.id)
 FROM private.host_booking_rate_rules r WHERE r.package_id=p_package_id AND r.currency=p_currency
 AND (r.valid_from IS NULL OR p_date BETWEEN r.valid_from AND r.valid_to)
 AND extract(isodow from p_date)::integer=ANY(r.weekdays)
 ORDER BY r.priority DESC,r.created_at DESC,r.id DESC LIMIT 1),jsonb_build_object('unit_price',p_base,'label','Osnovna cena'));
$$;
REVOKE ALL ON FUNCTION private.get_booking_daily_rate(uuid,date,numeric,text) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION private.calculate_booking_price_quote(p_package_id uuid,p_unit text,p_timezone text,p_start timestamptz,p_end timestamptz,p_guests integer,p_quantity integer,p_units numeric)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
DECLARE p public.packages%rowtype; d date; i integer; rate jsonb; lines jsonb:='[]'::jsonb; subtotal numeric:=0; amount numeric; percent numeric:=0; discount numeric:=0; day_count integer;
BEGIN
 SELECT * INTO STRICT p FROM public.packages WHERE id=p_package_id;
 -- Retain existing validation even for a rule that overrides base price.
 PERFORM private.calculate_booking_total(p_unit,p.price,p_guests,p_quantity,p_units);
 d:=(p_start AT TIME ZONE p_timezone)::date;
 IF p_unit='per_night' THEN
  IF p_units<>trunc(p_units) OR p_units>366 THEN RAISE EXCEPTION 'Rezervacija može trajati najviše 366 noći.'; END IF;
  day_count:=p_units::integer;
  FOR i IN 0..day_count-1 LOOP
   rate:=private.get_booking_daily_rate(p.id,d+i,p.price,p.currency);
   amount:=private.calculate_booking_total(p_unit,(rate->>'unit_price')::numeric,p_guests,p_quantity,1);
   subtotal:=subtotal+amount;
   lines:=lines||jsonb_build_array(rate||jsonb_build_object('date',d+i,'amount',amount,'billable_units',1));
  END LOOP;
  SELECT coalesce((SELECT percent_off FROM private.host_booking_discounts WHERE package_id=p.id AND min_nights<=day_count),0) INTO percent;
 ELSE
  -- Activities and rentals use the rate for the local starting date, for the whole reservation.
  rate:=private.get_booking_daily_rate(p.id,d,p.price,p.currency);
  subtotal:=private.calculate_booking_total(p_unit,(rate->>'unit_price')::numeric,p_guests,p_quantity,p_units);
  lines:=jsonb_build_array(rate||jsonb_build_object('date',d,'amount',subtotal,'billable_units',p_units));
 END IF;
 discount:=round(subtotal*percent/100,2);
 RETURN jsonb_build_object('version',1,'pricing_unit',p_unit,'currency',p.currency,'base_unit_price',p.price,'subtotal',subtotal,'discount_percent',percent,'discount_amount',discount,'total',subtotal-discount,'lines',lines,'timezone',p_timezone,'quantity',p_quantity,'guests',p_guests);
END; $$;
REVOKE ALL ON FUNCTION private.calculate_booking_price_quote(uuid,text,text,timestamptz,timestamptz,integer,integer,numeric) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.get_my_booking_pricing() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE u uuid:=private.require_calendar_host();
BEGIN
 RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('package_id',p.id,'title',p.title,'category',p.booking_category,'price',p.price,'currency',p.currency,'pricing_unit',p.pricing_unit,'rules',coalesce((SELECT jsonb_agg(to_jsonb(r) ORDER BY r.priority DESC,r.created_at DESC,r.id DESC) FROM private.host_booking_rate_rules r WHERE r.package_id=p.id),'[]'::jsonb),'discount',(SELECT jsonb_build_object('min_nights',x.min_nights,'percent_off',x.percent_off) FROM private.host_booking_discounts x WHERE x.package_id=p.id)) ORDER BY p.title,p.id) FROM public.packages p WHERE p.host_id=u AND p.is_active),'[]'::jsonb);
END; $$;
REVOKE ALL ON FUNCTION public.get_my_booking_pricing() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_booking_pricing() TO authenticated;

CREATE FUNCTION public.add_my_booking_rate(p_package_id uuid,p_label text,p_valid_from date,p_valid_to date,p_weekdays integer[],p_unit_price numeric,p_priority integer)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE u uuid:=private.require_calendar_host(); p public.packages%rowtype; rid uuid;
BEGIN
 SELECT * INTO p FROM public.packages WHERE id=p_package_id AND host_id=u AND is_active FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Ponuda nije dostupna.'; END IF;
 IF p_label IS NULL OR char_length(btrim(p_label)) NOT BETWEEN 1 AND 80 OR p_unit_price IS NULL OR p_unit_price<0 OR p_unit_price>999999999999 OR p_unit_price::text IN ('NaN','Infinity','-Infinity') OR p_priority IS NULL OR p_priority NOT BETWEEN 1 AND 100 OR p_weekdays IS NULL OR cardinality(p_weekdays) NOT BETWEEN 1 AND 7 OR array_position(p_weekdays,NULL) IS NOT NULL OR NOT p_weekdays <@ ARRAY[1,2,3,4,5,6,7] THEN RAISE EXCEPTION 'Neispravna tarifa.'; END IF;
 IF (p_valid_from IS NULL)<>(p_valid_to IS NULL) OR (p_valid_from IS NOT NULL AND (NOT isfinite(p_valid_from) OR NOT isfinite(p_valid_to) OR p_valid_to<p_valid_from)) THEN RAISE EXCEPTION 'Izaberite validan period ili ostavite oba datuma prazna.'; END IF;
 IF (SELECT count(*) FROM private.host_booking_rate_rules WHERE package_id=p.id)>=100 THEN RAISE EXCEPTION 'Najviše 100 tarifa po ponudi.'; END IF;
 INSERT INTO private.host_booking_rate_rules(package_id,label,valid_from,valid_to,weekdays,unit_price,currency,priority) VALUES(p.id,btrim(p_label),p_valid_from,p_valid_to,p_weekdays,round(p_unit_price,2),p.currency,p_priority) RETURNING id INTO rid;
 RETURN rid;
END; $$;
REVOKE ALL ON FUNCTION public.add_my_booking_rate(uuid,text,date,date,integer[],numeric,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.add_my_booking_rate(uuid,text,date,date,integer[],numeric,integer) TO authenticated;

CREATE FUNCTION public.remove_my_booking_rate(p_rule_id uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE u uuid:=private.require_calendar_host(); pkg uuid;
BEGIN
 SELECT p.id INTO pkg FROM private.host_booking_rate_rules r JOIN public.packages p ON p.id=r.package_id WHERE r.id=p_rule_id AND p.host_id=u FOR UPDATE OF p;
 IF NOT FOUND THEN RETURN false; END IF;
 DELETE FROM private.host_booking_rate_rules WHERE id=p_rule_id AND package_id=pkg; RETURN FOUND;
END; $$;
REVOKE ALL ON FUNCTION public.remove_my_booking_rate(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.remove_my_booking_rate(uuid) TO authenticated;

CREATE FUNCTION public.set_my_booking_discount(p_package_id uuid,p_min_nights integer,p_percent_off numeric) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE u uuid:=private.require_calendar_host(); pkg uuid;
BEGIN
 SELECT id INTO pkg FROM public.packages WHERE id=p_package_id AND host_id=u AND is_active AND booking_category='accommodation' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Popust je dostupan samo za aktivan smeštaj.'; END IF;
 IF p_min_nights IS NULL OR p_min_nights NOT BETWEEN 2 AND 365 OR p_percent_off IS NULL OR p_percent_off NOT BETWEEN 0 AND 90 OR p_percent_off::text='NaN' THEN RAISE EXCEPTION 'Neispravan popust.'; END IF;
 IF p_percent_off=0 THEN DELETE FROM private.host_booking_discounts WHERE package_id=pkg;
 ELSE INSERT INTO private.host_booking_discounts(package_id,min_nights,percent_off) VALUES(pkg,p_min_nights,p_percent_off) ON CONFLICT(package_id) DO UPDATE SET min_nights=excluded.min_nights,percent_off=excluded.percent_off,updated_at=now(); END IF;
 RETURN true;
END; $$;
REVOKE ALL ON FUNCTION public.set_my_booking_discount(uuid,integer,numeric) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.set_my_booking_discount(uuid,integer,numeric) TO authenticated;

CREATE OR REPLACE FUNCTION private.calculate_booking_financial_snapshot()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_package public.packages%ROWTYPE;
    v_pricing_unit text;
    v_timezone text;
    v_billable_units numeric;
    v_total numeric;
    v_quote jsonb;

BEGIN

    SELECT *
    INTO v_package
    FROM public.packages
    WHERE id = NEW.package_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Ponuda nije pronadjena.';
    END IF;

    IF v_package.is_active IS NOT TRUE THEN
        RAISE EXCEPTION 'Ponuda nije aktivna.';
    END IF;

    IF NEW.host_id IS DISTINCT FROM v_package.host_id THEN
        RAISE EXCEPTION 'Neispravan domacin rezervacije.';
    END IF;

    IF v_package.price IS NULL
       OR v_package.price < 0
       OR v_package.price::text IN (
           'NaN', 'Infinity', '-Infinity'
       )
    THEN
        RAISE EXCEPTION
            'Ponuda nema validnu cenu.';
    END IF;

    IF v_package.currency IS NULL
       OR v_package.currency NOT IN ('EUR', 'RSD')
    THEN
        RAISE EXCEPTION 'Neispravna valuta.';
    END IF;

    v_pricing_unit := v_package.pricing_unit;
    v_timezone := v_package.booking_timezone;

    IF v_package.booking_category = 'adventure' THEN

        v_pricing_unit := 'per_person';
        NEW.quantity := 1;

    ELSIF v_package.booking_category = 'accommodation' THEN

        SELECT a.booking_timezone
        INTO v_timezone
        FROM public.host_accommodations a
        WHERE a.id = v_package.accommodation_id;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Smestaj nije pronadjen.';
        END IF;

        IF v_pricing_unit IS DISTINCT FROM 'per_night' THEN
            RAISE EXCEPTION
                'Smestaj mora imati cenu po nocenju.';
        END IF;

    ELSIF v_package.booking_category IN (
        'service', 'rental'
    ) THEN

        SELECT o.booking_timezone
        INTO v_timezone
        FROM public.host_offers o
        WHERE o.id = v_package.offer_id;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Ponuda nije pronadjena.';
        END IF;

        IF v_pricing_unit IS NULL
           OR v_pricing_unit NOT IN (
               'per_person',
               'per_hour',
               'per_day',
               'per_item',
               'fixed'
           )
        THEN
            RAISE EXCEPTION
                'Neispravan nacin obracuna cene.';
        END IF;

    ELSE

        RAISE EXCEPTION
            'Nepoznata kategorija rezervacije.';

    END IF;

    IF v_timezone IS NULL
       OR NOT EXISTS (
           SELECT 1
           FROM pg_catalog.pg_timezone_names tz
           WHERE tz.name = v_timezone
       )
    THEN
        RAISE EXCEPTION 'Neispravna vremenska zona.';
    END IF;

    v_billable_units :=
        private.calculate_booking_billable_units(
            v_pricing_unit,
            NEW.scheduled_start_at,
            NEW.scheduled_end_at,
            v_timezone
        );

    v_quote:=private.calculate_booking_price_quote(v_package.id,v_pricing_unit,v_timezone,NEW.scheduled_start_at,NEW.scheduled_end_at,NEW.guests,NEW.quantity,v_billable_units);
    v_total:=(v_quote->>'total')::numeric;
    NEW.price_breakdown:=v_quote;

    NEW.booking_category := v_package.booking_category;
    NEW.pricing_unit := v_pricing_unit;
    NEW.unit_price := v_package.price;
    NEW.billable_units := v_billable_units;
    NEW.total_amount := v_total;
    NEW.currency := v_package.currency;

    RETURN NEW;

END;
$function$;
CREATE OR REPLACE FUNCTION private.guard_booking_financial_fields()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN

    IF NEW.price_breakdown IS DISTINCT FROM OLD.price_breakdown
       OR NEW.total_amount IS DISTINCT FROM OLD.total_amount
       OR NEW.currency IS DISTINCT FROM OLD.currency
       OR NEW.guests IS DISTINCT FROM OLD.guests
       OR NEW.quantity IS DISTINCT FROM OLD.quantity
       OR NEW.booking_category IS DISTINCT FROM OLD.booking_category
       OR NEW.pricing_unit IS DISTINCT FROM OLD.pricing_unit
       OR NEW.unit_price IS DISTINCT FROM OLD.unit_price
       OR NEW.billable_units IS DISTINCT FROM OLD.billable_units
       OR NEW.package_id IS DISTINCT FROM OLD.package_id
       OR NEW.host_id IS DISTINCT FROM OLD.host_id
       OR NEW.user_id IS DISTINCT FROM OLD.user_id
    THEN
        RAISE EXCEPTION
            'Finansijski podaci rezervacije ne mogu se naknadno menjati.';
    END IF;

    IF OLD.status = 'completed'
       AND NEW.status IS DISTINCT FROM OLD.status
    THEN
        RAISE EXCEPTION
            'Realizovana rezervacija ne moze promeniti status.';
    END IF;

    RETURN NEW;

END;
$function$;
CREATE OR REPLACE FUNCTION public.preview_resource_booking(p_package_id uuid, p_guests integer, p_quantity integer, p_start_local timestamp without time zone, p_end_local timestamp without time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p public.packages%rowtype; a public.host_accommodations%rowtype; u public.accommodation_units%rowtype; o public.host_offers%rowtype; v public.host_offer_variants%rowtype; tz text; s timestamptz; e timestamptz; units numeric; available integer; ci time; co time; nights integer; mins numeric; q jsonb;
begin
if auth.uid() is null then raise exception 'Morate biti prijavljeni.'; end if;
select * into p from public.packages where id=p_package_id and is_active and booking_category in ('accommodation','service','rental');
if not found or p.host_id=auth.uid() then raise exception 'Ponuda nije dostupna.'; end if;
if not exists(select 1 from public.profiles where id=p.host_id and role='host' and account_status='active' and onboarding_required is not true) then raise exception 'Domacin nije dostupan.'; end if;
if not private.host_ready_for_bookings(p.host_id) then raise exception 'Domacin mora kompletirati profil i prihvatiti komercijalne uslove.'; end if;
if p_guests is null or p_guests<1 or p_quantity is null or p_quantity<1 then raise exception 'Neispravan broj osoba ili kolicina.'; end if;
if p.booking_category='accommodation' then
select * into strict a from public.host_accommodations where id=p.accommodation_id;
if p.accommodation_unit_id is not null then select * into strict u from public.accommodation_units where id=p.accommodation_unit_id; end if;
tz:=a.booking_timezone; ci:=coalesce(u.check_in_time,a.check_in_time); co:=coalesce(u.check_out_time,a.check_out_time);
s:=(p_start_local::date+ci) at time zone tz; e:=(p_end_local::date+co) at time zone tz;
nights:=p_end_local::date-p_start_local::date;
if nights<coalesce(u.min_nights,a.min_nights) or nights>coalesce(u.max_nights,a.max_nights) or p_guests::bigint>coalesce(u.max_guests,a.max_guests)::bigint*p_quantity then raise exception 'Termin ili broj gostiju ne odgovara pravilima smestaja.'; end if;
else
select * into strict o from public.host_offers where id=p.offer_id;
if p.offer_variant_id is not null then select * into strict v from public.host_offer_variants where id=p.offer_variant_id; end if;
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
if p.price is null or p.price<0 or p.price::text in ('NaN','Infinity','-Infinity') or p.currency not in ('EUR','RSD') then raise exception 'Neispravna cena.'; end if;
available:=private.get_available_shared_capacity(p.id,s,e);
if p.booking_category='accommodation' and exists(
 select 1 from public.bookings b join public.packages bp on bp.id=b.package_id
 where bp.booking_category='accommodation' and bp.accommodation_id=p.accommodation_id
 and b.status in ('pending','approved','confirmed') and b.scheduled_start_at<e and b.scheduled_end_at>s
 and ((p.accommodation_unit_id is null and bp.accommodation_unit_id is not null) or (p.accommodation_unit_id is not null and bp.accommodation_unit_id is null))
) then available:=0; end if;
units:=private.calculate_booking_billable_units(p.pricing_unit,s,e,tz);
q:=private.calculate_booking_price_quote(p.id,p.pricing_unit,tz,s,e,p_guests,p_quantity,units);
return jsonb_build_object('available',available,'can_book',available>=p_quantity,'total',(q->>'total')::numeric,'price_breakdown',q,'currency',p.currency,'billable_units',units,'start_at',s,'end_at',e,'timezone',tz);
end; $function$;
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
 RETURN jsonb_build_object('id',b.id,'total_amount',b.total_amount,'price_breakdown',b.price_breakdown,'currency',b.currency,'status',b.status,'response_deadline_at',b.response_deadline_at,'confirmation_mode',b.confirmation_mode,'scheduled_start_at',b.scheduled_start_at,'scheduled_end_at',b.scheduled_end_at);
END; $function$;

CREATE FUNCTION public.preview_event_booking_price(p_event_id bigint,p_start_at timestamptz,p_guests integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE d record; a record; p public.packages%rowtype; q jsonb;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Morate biti prijavljeni.'; END IF;
 SELECT * INTO d FROM public.get_event_booking_details(p_event_id);
 IF NOT FOUND OR NOT d.booking_enabled THEN RAISE EXCEPTION 'Avantura nije dostupna.'; END IF;
 SELECT * INTO p FROM public.packages WHERE id=d.package_id;
 IF p.host_id=auth.uid() OR p_guests IS NULL OR p_guests<1 THEN RAISE EXCEPTION 'Neispravna rezervacija.'; END IF;
 SELECT * INTO a FROM public.get_event_booking_availability(p_event_id,p_start_at);
 IF NOT FOUND THEN RAISE EXCEPTION 'Termin nije dostupan.'; END IF;
 q:=private.calculate_booking_price_quote(p.id,'per_person',p.booking_timezone,a.scheduled_start_at,a.scheduled_end_at,p_guests,1,1);
 RETURN jsonb_build_object('total',(q->>'total')::numeric,'currency',p.currency,'price_breakdown',q,'available',a.available_capacity,'can_book',a.available_capacity>=p_guests,'start_at',a.scheduled_start_at,'end_at',a.scheduled_end_at);
END; $$;
REVOKE ALL ON FUNCTION public.preview_event_booking_price(bigint,timestamptz,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.preview_event_booking_price(bigint,timestamptz,integer) TO authenticated;
