-- One matching policy for publishing, ranked feeds, manual admin recheck and newly listed supply.
-- No changes to request ownership, content, offers, bookings or commission.
CREATE OR REPLACE FUNCTION public.marketplace_fold(s text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT btrim(regexp_replace(translate(lower(coalesce(s,'')),'čćšđž','ccsdz'),'[[:space:]]+',' ','g'));
$$;
CREATE OR REPLACE FUNCTION public.marketplace_location_matches(wanted text, listing text, city text, profile_location text) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT public.marketplace_fold(wanted)='' OR EXISTS(
 SELECT 1 FROM unnest(CASE WHEN public.marketplace_fold(listing)<>'' THEN ARRAY[listing] ELSE ARRAY[city,profile_location] END) AS x(v)
 WHERE public.marketplace_fold(v)<>'' AND
 (strpos(public.marketplace_fold(v),replace(public.marketplace_fold(wanted),' i okolina',''))>0
 OR strpos(replace(public.marketplace_fold(wanted),' i okolina',''),public.marketplace_fold(v))>0));
$$;
CREATE OR REPLACE FUNCTION public.marketplace_category_key(kind text, phrase text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT CASE WHEN kind='service' THEN CASE
  WHEN public.normalize_outdoor_activity(phrase) IN ('skiing','snowboarding') THEN 'winter'
  WHEN public.marketplace_fold(phrase) ~ '(vodic|guide)' THEN 'guide'
  WHEN public.marketplace_fold(phrase) ~ '(instruktor|instructor|obuka|casov)' THEN 'instruction'
  WHEN public.marketplace_fold(phrase) ~ '(prevoz|transfer|transport)' THEN 'transport'
  WHEN public.marketplace_fold(phrase) ~ '(fotograf|video)' THEN 'photo'
  WHEN public.marketplace_fold(phrase) ~ '(organizacij|team.?building)' THEN 'organization'
  WHEN public.marketplace_fold(phrase) ~ '(servis|podrsk)' THEN 'support'
  ELSE NULL END
 WHEN kind='rental' THEN CASE
  WHEN public.normalize_outdoor_activity(phrase) IN ('skiing','snowboarding') THEN 'winter'
  WHEN public.marketplace_fold(phrase) ~ '(bicikl|e-bike|ebike|mtb|cycling|biking)' THEN 'bike'
  WHEN public.marketplace_fold(phrase) ~ '(kajak|kayak|(^|[^[:alnum:]])sup([^[:alnum:]]|$))' THEN 'kayak'
  WHEN public.marketplace_fold(phrase) ~ '(camac|camc|boat)' THEN 'boat'
  WHEN public.marketplace_fold(phrase) ~ '(quad|kvad|atv)' THEN 'quad'
  WHEN public.marketplace_fold(phrase) ~ '(penjac|penjan|ferrata|climbing)' THEN 'climb'
  WHEN public.marketplace_fold(phrase) ~ '(kamp|sator|camp)' THEN 'camp'
  WHEN public.marketplace_fold(phrase) ~ '(planinar|hiking|trekking)' THEN 'hike'
  ELSE NULL END
 ELSE NULL END;
$$;
CREATE OR REPLACE FUNCTION public.marketplace_offer_matches(offer bigint,kind text,category text,title text,description text,lesson jsonb,wanted text) RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT CASE
 WHEN public.marketplace_category_key(kind,wanted)='winter' THEN public.winter_listing_matches(offer,kind,category,title,description,lesson,public.normalize_outdoor_activity(wanted),wanted)
 WHEN public.marketplace_category_key(kind,wanted) IS NULL THEN true
 ELSE public.marketplace_category_key(kind,category)=public.marketplace_category_key(kind,wanted)
 OR (public.marketplace_category_key(kind,category) IS NULL AND public.marketplace_category_key(kind,title)=public.marketplace_category_key(kind,wanted))
 END;
$$;

CREATE OR REPLACE FUNCTION public.marketplace_host_match_score(p_host uuid,p_kind text,p_activity text,p_location text) RETURNS int
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $$
DECLARE h public.profiles%rowtype; a text:=public.normalize_outdoor_activity(p_activity); winter boolean:=a IN ('skiing','snowboarding'); loc boolean; stay boolean:=false; adventure boolean:=false; offered boolean:=false; declared boolean:=false;
BEGIN
 SELECT * INTO h FROM public.profiles WHERE id=p_host AND role::text='host' AND account_status='active' AND onboarding_required IS NOT TRUE;
 IF NOT FOUND THEN RETURN 0; END IF;
 loc:=public.marketplace_location_matches(p_location,NULL,h.city,h.public_location);
 IF p_kind IN ('accommodation','mixed') THEN
   stay:=EXISTS(SELECT 1 FROM public.host_accommodations s WHERE s.host_id=h.id AND s.is_active IS TRUE AND public.marketplace_location_matches(p_location,s.location,h.city,h.public_location))
   OR ('accommodation'=any(coalesce(h.host_purposes,'{}'::text[])) AND loc);
 END IF;
 IF p_kind IN ('adventure','mixed') AND NOT (p_kind='mixed' AND winter) THEN
   adventure:=a<>'' AND EXISTS(SELECT 1 FROM public.events e WHERE e.host_id=h.id AND e.is_active IS TRUE AND EXISTS(SELECT 1 FROM unnest(coalesce(e.activities,'{}'::text[])) x(v) WHERE public.normalize_outdoor_activity(x.v)=a) AND public.marketplace_location_matches(p_location,e.location,h.city,h.public_location));
   declared:=a<>'' AND EXISTS(SELECT 1 FROM unnest(coalesce(h.activities,'{}'::text[])) x(v) WHERE public.normalize_outdoor_activity(x.v)=a);
   IF NOT winter AND NOT adventure AND NOT declared THEN
     declared:=a<>'' AND EXISTS(SELECT 1 FROM public.events e WHERE e.host_id=h.id AND e.is_active IS TRUE AND EXISTS(SELECT 1 FROM unnest(coalesce(e.activities,'{}'::text[])) x(v) WHERE public.normalize_outdoor_activity(x.v)=a));
   END IF;
 END IF;
 IF p_kind IN ('service','rental') OR (p_kind='mixed' AND winter) THEN
   offered:=EXISTS(SELECT 1 FROM public.host_offers o WHERE o.host_id=h.id AND o.is_active IS TRUE
    AND o.offer_type=CASE WHEN p_kind='mixed' THEN 'service' ELSE p_kind END
    AND public.marketplace_location_matches(p_location,o.location,h.city,h.public_location)
    AND public.marketplace_offer_matches(o.id,o.offer_type,o.category,o.title,o.description,o.ski_lesson,p_activity));
 END IF;
 IF p_kind='mixed' AND winter THEN
   RETURN CASE WHEN stay AND offered THEN 100 WHEN stay OR offered THEN 80 ELSE 0 END;
 END IF;
 IF stay OR adventure OR offered THEN RETURN 100; END IF;
 IF declared AND (loc OR NOT winter) THEN RETURN CASE WHEN loc THEN 80 ELSE 60 END; END IF;
 RETURN 0;
END;
$$;
REVOKE ALL ON FUNCTION public.marketplace_fold(text),public.marketplace_location_matches(text,text,text,text),public.marketplace_category_key(text,text),public.marketplace_offer_matches(bigint,text,text,text,text,jsonb,text),public.marketplace_host_match_score(uuid,text,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.marketplace_fold(text),public.marketplace_location_matches(text,text,text,text),public.marketplace_category_key(text,text),public.marketplace_offer_matches(bigint,text,text,text,text,jsonb,text),public.marketplace_host_match_score(uuid,text,text,text) TO authenticated,service_role;

CREATE OR REPLACE FUNCTION private.marketplace_notify_intent(p_intent uuid,p_only_host uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE d public.adventure_intents%rowtype; n int; available int; k text; t text; m text;
BEGIN
 SELECT * INTO d FROM public.adventure_intents WHERE id=p_intent FOR UPDATE;
 IF NOT FOUND OR d.status<>'open' OR coalesce(d.end_date,d.start_date,'infinity'::date)<(now() AT TIME ZONE 'Europe/Belgrade')::date THEN RETURN jsonb_build_object('eligible_hosts',0,'new_notifications',0); END IF;
 IF NOT EXISTS(SELECT 1 FROM public.profiles p WHERE id=d.user_id AND account_status='active' AND onboarding_required IS NOT TRUE) THEN RETURN jsonb_build_object('eligible_hosts',0,'new_notifications',0); END IF;
 k:=CASE d.intent_type WHEN 'accommodation' THEN 'accommodation_demand' WHEN 'service' THEN 'service_demand' WHEN 'rental' THEN 'rental_demand' WHEN 'mixed' THEN 'mixed_demand' ELSE 'adventure_demand' END;
 t:=CASE d.intent_type WHEN 'accommodation' THEN 'Nova potražnja za smeštajem' WHEN 'service' THEN CASE WHEN public.normalize_outdoor_activity(d.activity) IN ('skiing','snowboarding') THEN 'Nova potražnja za ski časovima' ELSE 'Nova potražnja za uslugom' END WHEN 'rental' THEN 'Nova potražnja za iznajmljivanjem' WHEN 'mixed' THEN 'Nova kombinovana potražnja' ELSE 'Nova outdoor potražnja' END;
 -- Do not include the requester's identity, contact, or free-form notes in notices.
 m:=concat_ws(' · ',coalesce(nullif(d.activity,''),'Smeštaj'),nullif(d.location_text,''),CASE WHEN d.start_date IS NOT NULL THEN d.start_date::text END,CASE WHEN d.end_date IS NOT NULL THEN 'do '||d.end_date::text END);
 IF d.intent_type='mixed' THEN m:=m||' · Traži se kompletna ponuda (uključujući smeštaj).'; END IF;
 WITH eligible AS MATERIALIZED (
  SELECT p.id,public.marketplace_host_match_score(p.id,d.intent_type,d.activity,d.location_text) score
  FROM public.profiles p WHERE p.role::text='host' AND p.account_status='active' AND p.onboarding_required IS NOT TRUE AND p.id<>d.user_id AND (p_only_host IS NULL OR p.id=p_only_host)
 ), ranked AS (
  SELECT e.id FROM eligible e WHERE score>=60
   AND NOT EXISTS(SELECT 1 FROM public.notifications x WHERE x.adventure_intent_id=d.id AND x.user_id=e.id AND x.type IN ('adventure_demand','accommodation_demand','mixed_demand','service_demand','rental_demand'))
   AND NOT EXISTS(SELECT 1 FROM public.adventure_intent_responses r WHERE r.intent_id=d.id AND r.host_id=e.id)
  ORDER BY score DESC,e.id LIMIT 30
 ), inserted AS (
 INSERT INTO public.notifications(user_id,type,title,message,adventure_intent_id,from_user_id,is_read)
 SELECT id,k,t,m,d.id,NULL,false FROM ranked RETURNING id
 )
 SELECT (SELECT count(*) FROM eligible WHERE score>=60),(SELECT count(*) FROM inserted) INTO available,n;
 RETURN jsonb_build_object('eligible_hosts',available,'new_notifications',n);
END;
$$;
REVOKE ALL ON FUNCTION private.marketplace_notify_intent(uuid,uuid) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION private.marketplace_listed_supply_backfill() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE h uuid; d record; n int:=0;
BEGIN
 IF TG_TABLE_NAME='profiles' THEN
   h:=NEW.id;
   IF NEW.role::text<>'host' OR NEW.account_status<>'active' OR NEW.onboarding_required IS TRUE THEN RETURN NEW; END IF;
 ELSE
   h:=NEW.host_id;
   IF NEW.is_active IS NOT TRUE THEN RETURN NEW; END IF;
 END IF;
 FOR d IN SELECT i.id FROM public.adventure_intents i
  WHERE i.status='open' AND i.user_id<>h AND coalesce(i.end_date,i.start_date,'infinity'::date)>=(now() AT TIME ZONE 'Europe/Belgrade')::date
  AND NOT EXISTS(SELECT 1 FROM public.notifications x WHERE x.adventure_intent_id=i.id AND x.user_id=h AND x.type IN ('adventure_demand','accommodation_demand','mixed_demand','service_demand','rental_demand'))
  AND NOT EXISTS(SELECT 1 FROM public.adventure_intent_responses r WHERE r.intent_id=i.id AND r.host_id=h)
  AND public.marketplace_host_match_score(h,i.intent_type,i.activity,i.location_text)>=60
  ORDER BY i.created_at DESC,i.id LIMIT 30
 LOOP
  PERFORM private.marketplace_notify_intent(d.id,h);
 END LOOP;
 RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.marketplace_listed_supply_backfill() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER marketplace_backfill_new_stay AFTER INSERT OR UPDATE OF is_active,location,host_id ON public.host_accommodations FOR EACH ROW EXECUTE FUNCTION private.marketplace_listed_supply_backfill();
CREATE TRIGGER marketplace_backfill_new_offer AFTER INSERT OR UPDATE OF is_active,location,offer_type,category,title,ski_lesson,host_id ON public.host_offers FOR EACH ROW EXECUTE FUNCTION private.marketplace_listed_supply_backfill();
CREATE TRIGGER marketplace_backfill_new_variant AFTER INSERT OR UPDATE OF is_active,ski_lesson,host_id ON public.host_offer_variants FOR EACH ROW EXECUTE FUNCTION private.marketplace_listed_supply_backfill();
CREATE TRIGGER marketplace_backfill_new_event AFTER INSERT OR UPDATE OF is_active,location,activities,host_id ON public.events FOR EACH ROW EXECUTE FUNCTION private.marketplace_listed_supply_backfill();
CREATE TRIGGER marketplace_backfill_host_profile AFTER UPDATE OF account_status,onboarding_required,role,host_purposes,activities,city,public_location ON public.profiles FOR EACH ROW WHEN (NEW.role::text='host') EXECUTE FUNCTION private.marketplace_listed_supply_backfill();

CREATE OR REPLACE FUNCTION marketplace_monitor_private.redispatch(p_intent_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT private.phase1_active_admin() THEN RAISE EXCEPTION 'Administrator access required' USING ERRCODE='42501'; END IF;
 RETURN private.marketplace_notify_intent(p_intent_id,NULL);
END; $$;
REVOKE ALL ON FUNCTION marketplace_monitor_private.redispatch(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION marketplace_monitor_private.redispatch(uuid) TO authenticated;
CREATE OR REPLACE FUNCTION public.admin_marketplace_redispatch(p_intent_id uuid) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT marketplace_monitor_private.redispatch(p_intent_id); $$;
REVOKE ALL ON FUNCTION public.admin_marketplace_redispatch(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_marketplace_redispatch(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.create_adventure_intent_and_notify_hosts(p_activity text DEFAULT NULL::text, p_location_text text DEFAULT NULL::text, p_start_date date DEFAULT NULL::date, p_end_date date DEFAULT NULL::date, p_people_count integer DEFAULT 1, p_budget_per_person numeric DEFAULT NULL::numeric, p_currency text DEFAULT 'RSD'::text, p_difficulty text DEFAULT NULL::text, p_has_car boolean DEFAULT NULL::boolean, p_notes text DEFAULT NULL::text, p_intent_type text DEFAULT 'adventure'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user_id uuid;
  v_intent_id uuid;

  v_host record;

  v_notified_count integer := 0;
  v_inserted integer := 0;

  v_intent_type text;
  v_location_search text;

  v_message text;
  v_title text;
begin

  /* =========================================================
     AUTH
     ========================================================= */

  v_user_id := auth.uid();

  if v_user_id is null then
    raise exception 'Authentication required';
  end if;


  IF NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=v_user_id AND p.account_status='active' AND p.onboarding_required IS NOT TRUE) THEN
        RAISE EXCEPTION 'Active account required' USING ERRCODE='42501';
    END IF;
  IF upper(coalesce(nullif(btrim(p_currency),''),'RSD')) NOT IN ('RSD','EUR','USD') THEN RAISE EXCEPTION 'Unsupported currency'; END IF;
  IF length(coalesce(p_activity,''))>300 OR length(coalesce(p_location_text,''))>300 OR length(coalesce(p_notes,''))>5000 THEN RAISE EXCEPTION 'Text is too long'; END IF;
  IF p_budget_per_person IS NOT NULL AND p_budget_per_person::text IN ('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'Invalid budget'; END IF;

  /* =========================================================
     NORMALIZACIJA TIPA POTRAŽNJE
     ========================================================= */

  v_intent_type :=
    lower(
      trim(
        coalesce(
          nullif(p_intent_type, ''),
          'adventure'
        )
      )
    );

  if v_intent_type not in (
    'adventure',
    'accommodation',
    'mixed'
  ) then
    raise exception 'Invalid intent type';
  end if;


  /* Avantura i mixed zahtevaju aktivnost */
  if v_intent_type in ('adventure', 'mixed')
     and nullif(trim(coalesce(p_activity, '')), '') is null then
    raise exception 'Activity is required for adventure demand';
  end if;


  /* =========================================================
     VALIDACIJA
     ========================================================= */

  if coalesce(p_people_count, 1) NOT BETWEEN 1 AND 1000 then
    raise exception 'People count must be at least 1';
  end if;


  if p_budget_per_person is not null
     and p_budget_per_person < 0 then
    raise exception 'Budget cannot be negative';
  end if;


  if p_start_date is not null
     and p_end_date is not null
     and p_end_date < p_start_date then
    raise exception 'End date cannot be before start date';
  end if;


  v_location_search :=
    nullif(
      trim(
        replace(
          lower(coalesce(p_location_text, '')),
          ' i okolina',
          ''
        )
      ),
      ''
    );


  /* =========================================================
     KREIRANJE POTRAŽNJE
     ========================================================= */

  insert into public.adventure_intents (
    user_id,
    intent_type,
    activity,
    location_text,
    start_date,
    end_date,
    people_count,
    budget_per_person,
    currency,
    difficulty,
    has_car,
    notes,
    status
  )
  values (
    v_user_id,

    v_intent_type,

    case
      when nullif(trim(coalesce(p_activity, '')), '') is null
        then null
      else trim(p_activity)
    end,

    nullif(
      trim(coalesce(p_location_text, '')),
      ''
    ),

    p_start_date,
    p_end_date,

    coalesce(p_people_count, 1),

    p_budget_per_person,

    upper(
      coalesce(
        nullif(trim(p_currency), ''),
        'RSD'
      )
    ),

    nullif(
      trim(coalesce(p_difficulty, '')),
      ''
    ),

    p_has_car,

    nullif(
      trim(coalesce(p_notes, '')),
      ''
    ),

    'open'
  )
  returning id into v_intent_id;


  v_notified_count := (private.marketplace_notify_intent(v_intent_id,NULL)->>'new_notifications')::int;

  /* =========================================================
     RESPONSE
     ========================================================= */

  return jsonb_build_object(
    'success', true,
    'intent_id', v_intent_id,
    'intent_type', v_intent_type,
    'hosts_notified', v_notified_count
  );

end;
$function$
;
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

  v_count := (private.marketplace_notify_intent(v_id,NULL)->>'new_notifications')::int;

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
    SELECT to_jsonb(d) AS item FROM public.get_marketplace_demands(100,0) d
  ), ranked AS (
    SELECT c.item, public.marketplace_host_match_score(v_host_id,c.item->>'intent_type',c.item->>'activity',c.item->>'location_text') AS match_score FROM candidates c
  ), page AS (
    SELECT * FROM ranked ORDER BY match_score DESC,(item->>'created_at')::timestamptz DESC NULLS LAST,item->>'id' DESC
    LIMIT GREATEST(1,LEAST(COALESCE(p_limit,18),100)) OFFSET GREATEST(0,LEAST(COALESCE(p_offset,0),10000))
  )
  SELECT coalesce(jsonb_agg(item||jsonb_build_object('match_score',match_score,'match_reason',CASE WHEN match_score=100 THEN 'Odgovarajuća ponuda i lokacija' WHEN match_score=80 THEN 'Poklapa se deo potražnje ili profil' WHEN match_score=60 THEN 'Poklapa se aktivnost' ELSE '' END) ORDER BY match_score DESC,(item->>'created_at')::timestamptz DESC NULLS LAST,item->>'id' DESC),'[]'::jsonb) INTO v_result FROM page;
  RETURN v_result;
END;
$function$;
