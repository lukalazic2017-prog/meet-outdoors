-- Structured ski instruction, safe schedule validation, precise marketplace matching.
ALTER TABLE public.host_offers ADD COLUMN IF NOT EXISTS ski_lesson jsonb;
ALTER TABLE public.host_offer_variants ADD COLUMN IF NOT EXISTS ski_lesson jsonb;

CREATE OR REPLACE FUNCTION public.valid_ski_lesson(v jsonb) RETURNS boolean
LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
BEGIN
 IF v IS NULL OR jsonb_typeof(v)<>'object' OR length(v::text)>2500 THEN RETURN false; END IF;
 IF coalesce(v->>'discipline','') NOT IN ('skiing','snowboarding','both')
 OR coalesce(v->>'format','') NOT IN ('individual','group','both')
 OR coalesce(v->>'audience','') NOT IN ('children','adults','all')
 OR coalesce(v->>'level','') NOT IN ('beginner','intermediate','advanced','all')
 OR length(coalesce(v->>'instructor',''))>120 OR length(coalesce(v->>'qualification',''))>240
 OR jsonb_typeof(v->'days') IS DISTINCT FROM 'array' THEN RETURN false; END IF;
 IF jsonb_array_length(v->'days')>7 OR EXISTS (SELECT 1 FROM jsonb_array_elements(v->'days') d WHERE jsonb_typeof(d)<>'number' OR d::text !~ '^[1-7]$') THEN RETURN false; END IF;
 IF jsonb_array_length(v->'days')>0 THEN
   RETURN coalesce(v->>'start','') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' AND coalesce(v->>'end','') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' AND v->>'start'<v->>'end';
 END IF;
 RETURN coalesce(v->>'start','')='' AND coalesce(v->>'end','')='';
END; $$;
REVOKE ALL ON FUNCTION public.valid_ski_lesson(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.valid_ski_lesson(jsonb) TO authenticated,service_role;
ALTER TABLE public.host_offers ADD CONSTRAINT host_offers_ski_lesson_check CHECK (
  CASE WHEN category='Ski časovi' THEN offer_type='service' AND public.valid_ski_lesson(ski_lesson) ELSE ski_lesson IS NULL END
);
ALTER TABLE public.host_offer_variants ADD CONSTRAINT host_offer_variants_ski_lesson_check CHECK (ski_lesson IS NULL OR public.valid_ski_lesson(ski_lesson));
CREATE OR REPLACE FUNCTION private.ski_booking_allows(v jsonb,s timestamptz,e timestamptz,tz text,guests integer,qty integer)
RETURNS boolean LANGUAGE plpgsql STABLE SET search_path='' AS $$
DECLARE ls timestamp; le timestamp;
BEGIN
 IF v IS NULL THEN RETURN true; END IF;
 IF v->>'format'='individual' AND guests>qty THEN RETURN false; END IF;
 IF jsonb_array_length(v->'days')=0 THEN RETURN true; END IF;
 ls:=s AT TIME ZONE tz; le:=e AT TIME ZONE tz;
 RETURN ls::date=le::date AND (v->'days') @> jsonb_build_array(extract(isodow from ls)::int)
 AND ls::time >= (v->>'start')::time AND le::time <= (v->>'end')::time;
END; $$;
REVOKE ALL ON FUNCTION private.ski_booking_allows(jsonb,timestamptz,timestamptz,text,integer,integer) FROM PUBLIC,anon,authenticated;


CREATE OR REPLACE FUNCTION public.normalize_outdoor_activity(p_activity text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select case when lower(coalesce(p_activity,'')) ~ '(snowboard|snoubord|сноуборд)' then 'snowboarding'
    when lower(coalesce(p_activity,'')) ~ '(skij|skiing|скија|(^|[^[:alnum:]])ski([^[:alnum:]]|$)|(^|[^[:alnum:]])sk[ií]s([^[:alnum:]]|$))' then 'skiing'
    else case lower(trim(coalesce(p_activity, '')))

    -- Hiking / planinarenje
    when 'planinarenje' then 'hiking'
    when 'hiking' then 'hiking'
    when 'trekking' then 'hiking'

    -- Camping
    when 'kampovanje' then 'camping'
    when 'camping' then 'camping'

    -- Cycling
    when 'biciklizam' then 'cycling'
    when 'cycling' then 'cycling'
    when 'biking' then 'cycling'
    when 'mtb' then 'cycling'
    when 'mountain biking' then 'cycling'

    -- Climbing
    when 'penjanje' then 'climbing'
    when 'climbing' then 'climbing'
    when 'rock climbing' then 'climbing'

    -- Via ferrata
    when 'via ferrata' then 'via ferrata'
    when 'via-ferrata' then 'via ferrata'

    -- Rafting
    when 'rafting' then 'rafting'

    -- Kayak
    when 'kajak' then 'kayaking'
    when 'kayak' then 'kayaking'
    when 'kayaking' then 'kayaking'

    -- Paragliding
    when 'paraglajding' then 'paragliding'
    when 'paragliding' then 'paragliding'

    -- Skydiving / padobranstvo
    when 'padobranstvo' then 'skydiving'
    when 'skydiving' then 'skydiving'
    when 'sky diving' then 'skydiving'

    -- Skiing
    when 'skijanje' then 'skiing'
    when 'skiing' then 'skiing'

    -- Snowboarding
    when 'snowboarding' then 'snowboarding'
    when 'snoubording' then 'snowboarding'

    -- Horse riding
    when 'jahanje' then 'horse riding'
    when 'horse riding' then 'horse riding'
    when 'horseback riding' then 'horse riding'

    -- Fishing
    when 'ribolov' then 'fishing'
    when 'pecanje' then 'fishing'
    when 'fishing' then 'fishing'

    -- Nature trip
    when 'izlet u prirodi' then 'nature trip'
    when 'nature trip' then 'nature trip'
    when 'outdoor trip' then 'nature trip'

    -- Trail running
    when 'trail running' then 'trail running'
    when 'trail trčanje' then 'trail running'
    when 'trail trcanje' then 'trail running'

    -- Canyoning
    when 'kanjoning' then 'canyoning'
    when 'canyoning' then 'canyoning'

    -- Surfing
    when 'surfing' then 'surfing'
    when 'surfovanje' then 'surfing'

    -- Sailing
    when 'jedrenje' then 'sailing'
    when 'sailing' then 'sailing'

    -- Diving
    when 'ronjenje' then 'diving'
    when 'diving' then 'diving'
    when 'scuba diving' then 'diving'

    -- Other
    when 'ostalo' then 'other'
    when 'other' then 'other'

    else lower(trim(coalesce(p_activity, '')))
  end end;
$function$
;

CREATE OR REPLACE FUNCTION public.winter_offer_matches(kind text,category text,title text,description text,lesson jsonb,wanted text) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path='' AS $$
SELECT CASE WHEN wanted NOT IN ('skiing','snowboarding') THEN false
 WHEN kind='rental' THEN coalesce(category='Ski / snowboard oprema',false)
 WHEN kind='service' AND category='Ski časovi' THEN coalesce(lesson->>'discipline' IN (wanted,'both'),false)
 WHEN kind='service' AND category='Instruktor' THEN
 public.normalize_outdoor_activity(concat_ws(' ',title,description))=wanted
 ELSE false END;
$$;
CREATE OR REPLACE FUNCTION public.winter_location_matches(wanted text,offer_location text,city text,public_location text) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path='' AS $$
SELECT EXISTS (SELECT 1 FROM unnest(ARRAY[offer_location,city,public_location]) AS x(v)
 WHERE btrim(coalesce(v,''))<>'' AND btrim(coalesce(wanted,''))<>'' AND
 (strpos(lower(btrim(v)),lower(btrim(wanted)))>0 OR strpos(lower(btrim(wanted)),lower(btrim(v)))>0));
$$;
REVOKE ALL ON FUNCTION public.winter_offer_matches(text,text,text,text,jsonb,text),public.winter_location_matches(text,text,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.winter_offer_matches(text,text,text,text,jsonb,text),public.winter_location_matches(text,text,text,text) TO authenticated,service_role;


CREATE OR REPLACE FUNCTION public.create_manual_outdoor_demand(p_intent_type text, p_activity text DEFAULT NULL::text, p_location_text text DEFAULT NULL::text, p_start_date date DEFAULT NULL::date, p_end_date date DEFAULT NULL::date, p_people_count integer DEFAULT 1, p_budget_per_person numeric DEFAULT NULL::numeric, p_currency text DEFAULT 'RSD'::text, p_difficulty text DEFAULT NULL::text, p_has_car boolean DEFAULT NULL::boolean, p_notes text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_user uuid := auth.uid();
  v_type text := lower(btrim(coalesce(p_intent_type,'')));
  v_activity text := nullif(btrim(coalesce(p_activity,'')), '');
  v_location text := nullif(btrim(coalesce(p_location_text,'')), '');
  v_id uuid;
  v_count integer := 0;
  v_title text;
  v_winter text := public.normalize_outdoor_activity(p_activity);
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=v_user AND p.account_status='active' AND p.onboarding_required IS NOT TRUE) THEN
        RAISE EXCEPTION 'Active account required' USING ERRCODE='42501';
    END IF;
  IF upper(coalesce(nullif(btrim(p_currency),''),'RSD')) NOT IN ('RSD','EUR','USD') THEN RAISE EXCEPTION 'Unsupported currency'; END IF;
  IF p_budget_per_person IS NOT NULL AND p_budget_per_person::text IN ('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'Invalid budget'; END IF;
  IF v_type NOT IN ('adventure','accommodation','service','rental','mixed') THEN
    RAISE EXCEPTION 'Invalid demand type';
  END IF;
  IF p_people_count IS NULL OR p_people_count < 1 OR p_people_count > 1000 THEN
    RAISE EXCEPTION 'People count must be between 1 and 1000';
  END IF;
  IF p_budget_per_person < 0 THEN RAISE EXCEPTION 'Budget cannot be negative'; END IF;
  IF p_start_date IS NOT NULL AND p_end_date IS NOT NULL AND p_end_date < p_start_date THEN
    RAISE EXCEPTION 'End date cannot be before start date';
  END IF;
  IF v_type IN ('adventure','mixed','service','rental') AND v_activity IS NULL THEN
    RAISE EXCEPTION 'Description/activity is required';
  END IF;
  IF length(coalesce(p_notes,'')) > 5000 OR length(coalesce(p_activity,'')) > 300
     OR length(coalesce(p_location_text,'')) > 300 THEN
    RAISE EXCEPTION 'Text is too long';
  END IF;

  -- Za postojece kategorije koristimo proverenu funkciju, sa istim obavestenjima.
  IF v_type IN ('adventure','accommodation','mixed') THEN
    RETURN public.create_adventure_intent_and_notify_hosts(
      p_activity, p_location_text, p_start_date, p_end_date,
      p_people_count, p_budget_per_person, p_currency,
      p_difficulty, p_has_car, p_notes, v_type
    );
  END IF;

  INSERT INTO public.adventure_intents
    (user_id,intent_type,activity,location_text,start_date,end_date,
     people_count,budget_per_person,currency,difficulty,has_car,notes,status)
  VALUES
    (v_user,v_type,v_activity,v_location,p_start_date,p_end_date,
     p_people_count,p_budget_per_person,
     upper(coalesce(nullif(btrim(p_currency),''),'RSD')),
     nullif(btrim(coalesce(p_difficulty,'')),''),p_has_car,
     nullif(btrim(coalesce(p_notes,'')),''),'open')
  RETURNING id INTO v_id;

  v_title := CASE v_type
    WHEN 'service' THEN CASE WHEN v_winter IN ('skiing','snowboarding') THEN 'Nova potražnja za ski časovima' ELSE 'Nova potražnja za uslugom' END
    ELSE 'Nova potražnja za iznajmljivanjem opreme' END;

  -- Obavestavamo SAMO hostove sa aktivnom ponudom odgovarajuce vrste.
  -- Lokacija se ne koristi kao strogi filter da ne propustimo relevantne hostove.
  WITH eligible AS (
    SELECT DISTINCT p.id
    FROM public.profiles p
    JOIN public.host_offers ho ON ho.host_id = p.id
    WHERE p.role::text = 'host'
      AND coalesce(p.account_status,'active') = 'active'
      AND p.id <> v_user
      AND ho.is_active IS TRUE
      AND ho.offer_type = v_type
      AND (v_winter NOT IN ('skiing','snowboarding') OR (
        public.winter_offer_matches(ho.offer_type,ho.category,ho.title,ho.description,ho.ski_lesson,v_winter)
        AND (v_location IS NULL OR public.winter_location_matches(v_location,ho.location,p.city,p.public_location))
      ))
    ORDER BY p.id
    LIMIT 30
  ), inserted AS (
    INSERT INTO public.notifications
      (user_id,type,title,message,adventure_intent_id,from_user_id,is_read)
    SELECT e.id,
      CASE v_type WHEN 'service' THEN 'service_demand' ELSE 'rental_demand' END,
      v_title,
      'Traži se: ' || v_activity ||
        CASE WHEN v_location IS NULL THEN '' ELSE ' · ' || v_location END,
      v_id,NULL,FALSE
    FROM eligible e
    RETURNING id
  )
  SELECT count(*)::integer INTO v_count FROM inserted;

  RETURN jsonb_build_object('success',true,'intent_id',v_id,
    'intent_type',v_type,'hosts_notified',v_count);
END;
$function$
;

CREATE OR REPLACE FUNCTION public.get_ranked_marketplace_demands(p_limit integer DEFAULT 18, p_offset integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
  v_host_id uuid := auth.uid();
  v_host jsonb;
  v_result jsonb;
BEGIN
  IF v_host_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT to_jsonb(p) INTO v_host
  FROM public.profiles AS p
  WHERE p.id = v_host_id
    AND p.role::text = 'host'
    AND COALESCE(p.account_status, 'active') = 'active';

  IF v_host IS NULL THEN
    RAISE EXCEPTION 'Active host account required';
  END IF;

  WITH candidates AS (
    SELECT to_jsonb(d) AS item
    FROM public.get_marketplace_demands(100, 0) AS d
  ), normalized AS (
    SELECT
      c.item,
      LOWER(BTRIM(COALESCE(c.item->>'location_text', ''))) AS wanted_location,
      COALESCE(NULLIF(LOWER(BTRIM(c.item->>'intent_type')), ''), 'adventure') AS kind,
      public.normalize_outdoor_activity(c.item->>'activity') AS wanted_activity,
      COALESCE(v_host->'activities', '[]'::jsonb) AS host_activities,
      COALESCE(v_host->'host_purposes', '[]'::jsonb) AS host_purposes,
      LOWER(BTRIM(COALESCE(v_host->>'city', ''))) AS host_city,
      LOWER(BTRIM(COALESCE(v_host->>'country', ''))) AS host_country,
      LOWER(BTRIM(COALESCE(v_host->>'public_location', ''))) AS host_public_location
    FROM candidates AS c
  ), features AS (
    SELECT n.*,
      CASE
        WHEN n.kind = 'mixed' THEN (n.host_purposes ? 'adventures' OR n.host_purposes ? 'accommodation')
        WHEN n.kind = 'accommodation' THEN n.host_purposes ? 'accommodation'
        WHEN n.kind IN ('service','rental') THEN EXISTS (
          SELECT 1 FROM public.host_offers ho
          WHERE ho.host_id = v_host_id AND ho.is_active IS TRUE AND ho.offer_type = n.kind
            AND (n.wanted_activity NOT IN ('skiing','snowboarding') OR public.winter_offer_matches(ho.offer_type,ho.category,ho.title,ho.description,ho.ski_lesson,n.wanted_activity))
        )
        ELSE n.host_purposes ? 'adventures'
      END AS purpose_ok,
      (
        n.wanted_activity IS NOT NULL
        AND BTRIM(n.wanted_activity) <> ''
        AND (
          EXISTS (SELECT 1 FROM public.host_offers ho WHERE ho.host_id=v_host_id AND ho.is_active IS TRUE AND ho.offer_type=n.kind AND public.winter_offer_matches(ho.offer_type,ho.category,ho.title,ho.description,ho.ski_lesson,n.wanted_activity))
          OR (n.kind NOT IN ('service','rental') OR n.wanted_activity NOT IN ('skiing','snowboarding')) AND (EXISTS (
            SELECT 1
            FROM jsonb_array_elements_text(
              CASE WHEN jsonb_typeof(n.host_activities) = 'array' THEN n.host_activities ELSE '[]'::jsonb END
            ) AS ha(value)
            WHERE public.normalize_outdoor_activity(ha.value) = n.wanted_activity
          )
          OR EXISTS (
            SELECT 1
            FROM public.events AS e
            WHERE e.host_id = v_host_id
              AND e.is_active IS TRUE
              AND EXISTS (
                SELECT 1
                FROM unnest(e.activities) AS ea(activity)
                WHERE public.normalize_outdoor_activity(ea.activity::text) = n.wanted_activity
              )
          ))
        )
      ) AS activity_ok,
      (
        n.wanted_location <> ''
        AND (
          (n.host_city <> '' AND (STRPOS(n.host_city, n.wanted_location) > 0 OR STRPOS(n.wanted_location, n.host_city) > 0))
          OR (n.host_public_location <> '' AND (STRPOS(n.host_public_location, n.wanted_location) > 0 OR STRPOS(n.wanted_location, n.host_public_location) > 0))
          OR (n.host_country <> '' AND n.host_country = n.wanted_location)
        )
      ) AS profile_location_ok,
      (
        n.wanted_location <> ''
        AND (
          EXISTS (
            SELECT 1 FROM public.events AS e
            WHERE e.host_id = v_host_id AND e.is_active IS TRUE
              AND e.location IS NOT NULL AND BTRIM(e.location) <> ''
              AND (
                STRPOS(LOWER(e.location), n.wanted_location) > 0
                OR STRPOS(n.wanted_location, LOWER(e.location)) > 0
              )
          )
          OR EXISTS (
            SELECT 1 FROM public.host_accommodations AS a
            WHERE a.host_id = v_host_id AND a.is_active IS TRUE
              AND a.location IS NOT NULL AND BTRIM(a.location) <> ''
              AND (
                STRPOS(LOWER(a.location), n.wanted_location) > 0
                OR STRPOS(n.wanted_location, LOWER(a.location)) > 0
              )
          )
          OR EXISTS (
            SELECT 1 FROM public.host_offers AS o
            WHERE o.host_id = v_host_id AND o.is_active IS TRUE
              AND o.location IS NOT NULL AND BTRIM(o.location) <> ''
              AND (
                STRPOS(LOWER(o.location), n.wanted_location) > 0
                OR STRPOS(n.wanted_location, LOWER(o.location)) > 0
              )
          )
        )
      ) AS offer_location_ok
    FROM normalized AS n
  ), ranked AS (
    SELECT f.item,
      LEAST(100,
        (CASE WHEN f.purpose_ok THEN 25 ELSE 0 END)
        + (CASE WHEN f.kind = 'accommodation' AND f.purpose_ok THEN 50
                WHEN f.kind <> 'accommodation' AND f.activity_ok THEN 50
                ELSE 0 END)
        + (CASE WHEN f.profile_location_ok OR f.offer_location_ok THEN 25 ELSE 0 END)
      ) AS match_score,
      CONCAT_WS(' · ',
        CASE WHEN f.purpose_ok THEN 'Odgovarajući tip ponude' END,
        CASE WHEN f.kind <> 'accommodation' AND f.activity_ok THEN 'Poklapa se aktivnost' END,
        CASE WHEN f.offer_location_ok THEN 'Poklapa se lokacija ponude'
             WHEN f.profile_location_ok THEN 'Poklapa se lokacija profila' END
      ) AS match_reason
    FROM features AS f
  ), page AS (
    SELECT * FROM ranked
    ORDER BY match_score DESC,
             (item->>'created_at')::timestamptz DESC NULLS LAST,
             item->>'id' DESC
    LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 18), 100))
    OFFSET GREATEST(0, LEAST(COALESCE(p_offset, 0), 10000))
  )
  SELECT COALESCE(
    jsonb_agg(
      item || jsonb_build_object('match_score', match_score, 'match_reason', match_reason)
      ORDER BY match_score DESC, (item->>'created_at')::timestamptz DESC NULLS LAST, item->>'id' DESC
    ),
    '[]'::jsonb
  ) INTO v_result
  FROM page;

  RETURN v_result;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.preview_resource_booking(p_package_id uuid, p_guests integer, p_quantity integer, p_start_local timestamp without time zone, p_end_local timestamp without time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p public.packages%rowtype; a public.host_accommodations%rowtype; u public.accommodation_units%rowtype; o public.host_offers%rowtype; v public.host_offer_variants%rowtype; tz text; s timestamptz; e timestamptz; units numeric; available integer; ci time; co time; nights integer; mins numeric;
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
return jsonb_build_object('available',available,'can_book',available>=p_quantity,'total',private.calculate_booking_total(p.pricing_unit,p.price,p_guests,p_quantity,units),'currency',p.currency,'billable_units',units,'start_at',s,'end_at',e,'timezone',tz);
end; $function$
;

CREATE OR REPLACE FUNCTION private.guard_offer_booking_rules()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_package public.packages%ROWTYPE;
    v_offer public.host_offers%ROWTYPE;
    v_variant public.host_offer_variants%ROWTYPE;

    v_min_minutes integer;
    v_max_minutes integer;
    v_advance_minutes integer;
    v_max_quantity integer;
    v_max_people integer;
    v_duration numeric;

BEGIN

    SELECT *
    INTO v_package
    FROM public.packages
    WHERE id = NEW.package_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Paket nije pronadjen.';
    END IF;

    IF v_package.booking_category NOT IN (
        'service', 'rental'
    ) THEN
        RETURN NEW;
    END IF;

    PERFORM private.lock_booking_resource(
        NEW.package_id
    );

    SELECT *
    INTO v_offer
    FROM public.host_offers
    WHERE id = v_package.offer_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Ponuda nije pronadjena.';
    END IF;

    v_min_minutes := v_offer.min_booking_minutes;
    v_max_minutes := v_offer.max_booking_minutes;
    v_advance_minutes := v_offer.min_advance_minutes;
    v_max_quantity := v_offer.max_quantity_per_booking;

    IF v_package.offer_variant_id IS NOT NULL THEN

        SELECT *
        INTO v_variant
        FROM public.host_offer_variants
        WHERE id = v_package.offer_variant_id;

        IF NOT FOUND THEN
            RAISE EXCEPTION
                'Varijanta ponude nije pronadjena.';
        END IF;

        v_min_minutes := coalesce(
            v_variant.min_booking_minutes,
            v_min_minutes
        );

        v_max_minutes := coalesce(
            v_variant.max_booking_minutes,
            v_max_minutes
        );

        v_advance_minutes := coalesce(
            v_variant.min_advance_minutes,
            v_advance_minutes
        );

        v_max_quantity := coalesce(
            v_variant.max_quantity_per_booking,
            v_max_quantity
        );

        v_max_people := v_variant.max_people;

    END IF;

    IF v_min_minutes IS NOT NULL
       AND v_max_minutes IS NOT NULL
       AND v_max_minutes < v_min_minutes
    THEN
        RAISE EXCEPTION
            'Neispravna podesavanja trajanja rezervacije.';
    END IF;

    IF NEW.quantity IS NULL OR NEW.quantity < 1 THEN
        RAISE EXCEPTION 'Neispravna kolicina.';
    END IF;

    IF v_max_quantity IS NOT NULL
       AND NEW.quantity > v_max_quantity
    THEN
        RAISE EXCEPTION
            'Maksimalna kolicina po rezervaciji je %.',
            v_max_quantity;
    END IF;

    IF NEW.guests IS NULL OR NEW.guests < 1 THEN
        RAISE EXCEPTION 'Neispravan broj osoba.';
    END IF;

    IF v_max_people IS NOT NULL
       AND NEW.guests::bigint >
           v_max_people::bigint * NEW.quantity
    THEN
        RAISE EXCEPTION
            'Broj osoba prelazi dozvoljeni kapacitet.';
    END IF;

    IF NEW.scheduled_start_at IS NULL
       OR NEW.scheduled_end_at IS NULL
       OR NOT isfinite(NEW.scheduled_start_at)
       OR NOT isfinite(NEW.scheduled_end_at)
       OR NEW.scheduled_end_at <= NEW.scheduled_start_at
    THEN
        RAISE EXCEPTION 'Neispravan termin.';
    END IF;

    IF v_offer.category='Ski časovi' AND NOT private.ski_booking_allows(coalesce(v_variant.ski_lesson,v_offer.ski_lesson),NEW.scheduled_start_at,NEW.scheduled_end_at,v_offer.booking_timezone,NEW.guests,NEW.quantity) THEN
        RAISE EXCEPTION 'Termin ili broj učesnika ne odgovara pravilima ski časova.';
    END IF;
    v_duration := EXTRACT(
        EPOCH FROM (
            NEW.scheduled_end_at -
            NEW.scheduled_start_at
        )
    ) / 60;

    IF v_min_minutes IS NOT NULL
       AND v_duration < v_min_minutes
    THEN
        RAISE EXCEPTION
            'Minimalno trajanje rezervacije je % minuta.',
            v_min_minutes;
    END IF;

    IF v_max_minutes IS NOT NULL
       AND v_duration > v_max_minutes
    THEN
        RAISE EXCEPTION
            'Maksimalno trajanje rezervacije je % minuta.',
            v_max_minutes;
    END IF;

    IF NEW.scheduled_start_at <
       clock_timestamp() + make_interval(
           mins => coalesce(v_advance_minutes, 0)
       )
    THEN
        RAISE EXCEPTION
            'Rezervaciju morate napraviti najmanje % minuta unapred.',
            v_advance_minutes;
    END IF;

    RETURN NEW;

END;
$function$
;

CREATE OR REPLACE FUNCTION private.validate_host_invitation(p_profile jsonb, p_listings jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE l jsonb; kind text; price_text text; purposes text[];
BEGIN
 IF jsonb_typeof(p_profile) IS DISTINCT FROM 'object' OR jsonb_typeof(p_listings) IS DISTINCT FROM 'array'
 OR length(p_profile::text)>30000 OR length(p_listings::text)>100000 OR jsonb_array_length(p_listings)>20 THEN
   RAISE EXCEPTION 'Neispravan format pozivnice.';
 END IF;
 IF length(btrim(coalesce(p_profile->>'full_name',''))) NOT BETWEEN 2 AND 120 THEN RAISE EXCEPTION 'Unesi naziv domaćina.'; END IF;
 IF jsonb_typeof(p_profile->'host_purposes') IS DISTINCT FROM 'array' OR jsonb_typeof(p_profile->'activities') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Izaberi vrstu usluga.'; END IF;
 SELECT array_agg(value) INTO purposes FROM jsonb_array_elements_text(p_profile->'host_purposes');
 IF purposes IS NULL OR NOT purposes <@ ARRAY['adventures','accommodation','service','rental'] THEN RAISE EXCEPTION 'Izaberi vrstu usluga.'; END IF;
 IF p_profile->>'latitude' IS NOT NULL AND (p_profile->>'latitude')::numeric NOT BETWEEN -90 AND 90 THEN RAISE EXCEPTION 'Neispravna geografska širina.'; END IF;
 IF p_profile->>'longitude' IS NOT NULL AND (p_profile->>'longitude')::numeric NOT BETWEEN -180 AND 180 THEN RAISE EXCEPTION 'Neispravna geografska dužina.'; END IF;
 IF (p_profile->>'avatar_url' IS NOT NULL AND p_profile->>'avatar_url' NOT LIKE 'https://%') OR (p_profile->>'cover_url' IS NOT NULL AND p_profile->>'cover_url' NOT LIKE 'https://%') THEN RAISE EXCEPTION 'Fotografije moraju imati HTTPS adresu.'; END IF;
 FOR l IN SELECT value FROM jsonb_array_elements(p_listings) LOOP
   kind:=l->>'kind'; price_text:=l->>'price';
   IF kind IS NULL OR kind NOT IN ('adventure','accommodation','service','rental') OR NOT ((CASE WHEN kind='adventure' THEN 'adventures' ELSE kind END)=ANY(purposes))
      OR length(btrim(coalesce(l->>'title',''))) NOT BETWEEN 2 AND 90
      OR length(btrim(coalesce(l->>'description',''))) NOT BETWEEN 1 AND 5000
      OR length(btrim(coalesce(l->>'location',''))) NOT BETWEEN 1 AND 200
      OR length(btrim(coalesce(l->>'category',''))) NOT BETWEEN 1 AND 100
      OR coalesce(l->>'cover_url','') NOT LIKE 'https://%'
      OR coalesce(l->>'currency','') NOT IN ('EUR','RSD')
      OR coalesce(l->>'capacity','') !~ '^[0-9]{1,5}$' OR (l->>'capacity')::integer<1 THEN RAISE EXCEPTION 'Popuni sve obavezne podatke ponude.'; END IF;
   IF price_text IS NULL THEN
     IF kind='adventure' THEN RAISE EXCEPTION 'Unesi cenu avanture po osobi.'; END IF;
   ELSIF price_text !~ '^[0-9]{1,9}(\.[0-9]{1,2})?$' THEN RAISE EXCEPTION 'Neispravna cena.'; END IF;
   IF kind='adventure' AND (coalesce(l->>'duration_minutes','') !~ '^[0-9]{1,5}$' OR (l->>'duration_minutes')::integer<1 OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements_text(p_profile->'activities') a(value) WHERE lower(a.value)=l->>'category')) THEN RAISE EXCEPTION 'Unesi trajanje i aktivnost avanture.'; END IF;
   IF kind IN ('service','rental') AND coalesce(l->>'pricing_unit','') NOT IN ('per_person','per_hour','per_day','per_item','fixed') THEN RAISE EXCEPTION 'Izaberi jedinicu cene.'; END IF;
   IF kind='service' AND l->>'category'='Ski časovi' AND NOT public.valid_ski_lesson(nullif(l->'ski_lesson','null'::jsonb)) THEN RAISE EXCEPTION 'Popuni detalje ski časova.'; END IF;
   IF jsonb_typeof(l->'gallery_urls') IS DISTINCT FROM 'array' OR jsonb_array_length(l->'gallery_urls')>10 OR EXISTS(SELECT 1 FROM jsonb_array_elements_text(l->'gallery_urls') AS x(url) WHERE url NOT LIKE 'https://%') THEN RAISE EXCEPTION 'Neispravne fotografije.'; END IF;
 END LOOP;
END $function$
;

CREATE OR REPLACE FUNCTION private.activate_my_host_invitation(p_terms boolean, p_privacy boolean, p_host_terms boolean, p_safety boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE i private.host_invitations%ROWTYPE; d jsonb; l jsonb; purposes text[]; v_activities text[]; photos text[]; price numeric; kind text; v_actor uuid:=auth.uid();
BEGIN
 IF v_actor IS NULL OR p_terms IS NOT TRUE OR p_privacy IS NOT TRUE OR p_host_terms IS NOT TRUE OR p_safety IS NOT TRUE THEN RAISE EXCEPTION 'Prihvati sve uslove korišćenja.'; END IF;
 SELECT * INTO i FROM private.host_invitations WHERE user_id=v_actor AND accepted_at IS NULL FOR UPDATE;
 IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM auth.users u WHERE u.id=v_actor AND lower(u.email)=i.email AND u.email_confirmed_at IS NOT NULL AND coalesce(u.encrypted_password,'')<>'') THEN RAISE EXCEPTION 'Potvrdi email i postavi lozinku.'; END IF;
 d:=i.profile_data;
 PERFORM private.validate_host_invitation(d,i.listings);
 SELECT array_agg(value) INTO purposes FROM jsonb_array_elements_text(d->'host_purposes');
 SELECT coalesce(array_agg(value),'{}'::text[]) INTO v_activities FROM jsonb_array_elements_text(d->'activities');
 UPDATE public.profiles SET role='host',full_name=btrim(d->>'full_name'),username=coalesce(nullif(left(regexp_replace(lower(d->>'full_name'),'[^a-z0-9_]','','g'),24),''),'host')||'_'||left(replace(v_actor::text,'-',''),12),city=d->>'city',country=d->>'country',
 bio=d->>'bio',avatar_url=d->>'avatar_url',cover_url=d->>'cover_url',public_location=d->>'public_location',
 latitude=(d->>'latitude')::double precision,longitude=(d->>'longitude')::double precision,
 host_purposes=purposes,activities=v_activities,onboarding_required=false,
 terms_accepted=true,privacy_accepted=true,host_terms_accepted=true,safety_rules_accepted=true,
 legal_consent_at=now(),legal_consent_version='2026-12-07'
 WHERE id=v_actor AND account_status='active' AND onboarding_required AND NOT is_admin;
 IF NOT FOUND THEN RAISE EXCEPTION 'Nalog nije dostupan.'; END IF;
 INSERT INTO public.profile_private_contacts(profile_id,phone,instagram_url,website_url)
 VALUES(v_actor,d->>'phone',d->>'instagram_url',d->>'website_url')
 ON CONFLICT(profile_id) DO UPDATE SET phone=excluded.phone,instagram_url=excluded.instagram_url,website_url=excluded.website_url;
 INSERT INTO public.host_agent_capabilities(host_id,capabilities,activities,service_areas,accepts_custom_requests)
 VALUES(v_actor,ARRAY(SELECT CASE WHEN x='adventures' THEN 'adventure' ELSE x END FROM unnest(purposes) x),v_activities,
 ARRAY(SELECT DISTINCT x FROM unnest(ARRAY[d->>'city',d->>'country',d->>'public_location']) x WHERE x IS NOT NULL AND x<>''),true)
 ON CONFLICT(host_id) DO UPDATE SET capabilities=excluded.capabilities,activities=excluded.activities,service_areas=excluded.service_areas;
 FOR l IN SELECT value FROM jsonb_array_elements(i.listings) LOOP
   kind:=l->>'kind';price:=(l->>'price')::numeric;
   SELECT coalesce(array_agg(value),'{}'::text[]) INTO photos FROM jsonb_array_elements_text(l->'gallery_urls');
   IF kind='adventure' THEN
     INSERT INTO public.events(host_id,title,description,location,country,cover_url,gallery_urls,activities,price,currency,capacity,booking_mode,duration_minutes,is_active)
     VALUES(v_actor,l->>'title',l->>'description',l->>'location',d->>'country',l->>'cover_url',photos,ARRAY[l->>'category'],price,l->>'currency',(l->>'capacity')::integer,'on_request',(l->>'duration_minutes')::integer,true);
   ELSIF kind='accommodation' THEN
     INSERT INTO public.host_accommodations(host_id,title,type,location,description,max_guests,price_per_night,price_on_request,cover_url,gallery_urls,currency,booking_capacity,is_active)
     VALUES(v_actor,l->>'title',l->>'category',l->>'location',l->>'description',(l->>'capacity')::integer,price,price IS NULL,l->>'cover_url',photos,l->>'currency',1,true);
   ELSE
     INSERT INTO public.host_offers(host_id,title,category,description,location,price_from,price_on_request,cover_url,gallery_urls,offer_type,currency,pricing_unit,booking_capacity,is_active,ski_lesson)
     VALUES(v_actor,l->>'title',l->>'category',l->>'description',l->>'location',price,price IS NULL,l->>'cover_url',photos,kind,l->>'currency',l->>'pricing_unit',(l->>'capacity')::integer,true,CASE WHEN kind='service' AND l->>'category'='Ski časovi' THEN l->'ski_lesson' ELSE NULL END);
   END IF;
 END LOOP;
 UPDATE private.host_invitations SET accepted_at=now(),profile_data=jsonb_build_object('full_name',d->>'full_name'),listings='[]'::jsonb WHERE id=i.id;
END $function$
;

-- Atomic separate ski and accommodation demands, each independently fulfilled.
CREATE OR REPLACE FUNCTION public.create_ski_trip_demands(
 p_activity text,p_location_text text,p_start_date date,p_end_date date,p_people_count integer,p_budget_per_person numeric,p_currency text,p_has_car boolean,p_notes text,p_stay_people integer,p_stay_budget numeric
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE ski jsonb; stay jsonb;
BEGIN
 IF auth.uid() IS NULL OR public.normalize_outdoor_activity(p_activity) NOT IN ('skiing','snowboarding') THEN RAISE EXCEPTION 'Neispravna ski potražnja.'; END IF;
 ski:=public.create_manual_outdoor_demand('service',p_activity,p_location_text,p_start_date,p_end_date,p_people_count,p_budget_per_person,p_currency,NULL,p_has_car,p_notes);
 stay:=public.create_manual_outdoor_demand('accommodation','Smeštaj za ski odmor',p_location_text,p_start_date,p_end_date,p_stay_people,p_stay_budget,p_currency,NULL,p_has_car,NULL);
 IF NOT coalesce((ski->>'success')::boolean,false) OR NOT coalesce((stay->>'success')::boolean,false) THEN RAISE EXCEPTION 'Objava potražnji nije uspela.'; END IF;
 RETURN ski || jsonb_build_object('stay_intent_id',stay->>'intent_id','stay_hosts_notified',stay->'hosts_notified');
END; $$;
REVOKE ALL ON FUNCTION public.create_ski_trip_demands(text,text,date,date,integer,numeric,text,boolean,text,integer,numeric) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.create_ski_trip_demands(text,text,date,date,integer,numeric,text,boolean,text,integer,numeric) TO authenticated;

