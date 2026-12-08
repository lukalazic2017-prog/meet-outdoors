-- Match variant-specific lesson preferences without exposing private user information.
CREATE OR REPLACE FUNCTION public.winter_offer_preferences(kind text,category text,title text,description text,lesson jsonb,wanted text,requested text) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT public.winter_offer_matches(kind,category,title,description,lesson,wanted)
 AND CASE WHEN kind='service' AND category='Ski časovi' THEN
   (NOT ('Individualni'=any(string_to_array(coalesce(requested,''),' · '))) OR lesson->>'format' IN ('individual','both'))
   AND (NOT ('Grupni'=any(string_to_array(coalesce(requested,''),' · '))) OR lesson->>'format' IN ('group','both'))
   AND (NOT ('Deca'=any(string_to_array(coalesce(requested,''),' · '))) OR lesson->>'audience' IN ('children','all'))
   AND (NOT ('Odrasli'=any(string_to_array(coalesce(requested,''),' · '))) OR lesson->>'audience' IN ('adults','all'))
   AND (NOT ('Početnici'=any(string_to_array(coalesce(requested,''),' · '))) OR lesson->>'level' IN ('beginner','all'))
   AND (NOT ('Srednji nivo'=any(string_to_array(coalesce(requested,''),' · '))) OR lesson->>'level' IN ('intermediate','all'))
   AND (NOT ('Napredni'=any(string_to_array(coalesce(requested,''),' · '))) OR lesson->>'level' IN ('advanced','all'))
 ELSE true END;
$$;
REVOKE ALL ON FUNCTION public.winter_offer_preferences(text,text,text,text,jsonb,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.winter_offer_preferences(text,text,text,text,jsonb,text,text) TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public.winter_listing_matches(offer bigint,kind text,category text,title text,description text,lesson jsonb,wanted text,requested text) RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT public.winter_offer_preferences(kind,category,title,description,lesson,wanted,requested)
 OR (kind='service' AND category='Ski časovi' AND EXISTS(
   SELECT 1 FROM public.host_offer_variants v WHERE v.offer_id=offer AND v.is_active IS TRUE
   AND public.winter_offer_preferences(kind,category,title,description,coalesce(v.ski_lesson,lesson),wanted,requested)
 ));
$$;
REVOKE ALL ON FUNCTION public.winter_listing_matches(bigint,text,text,text,text,jsonb,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.winter_listing_matches(bigint,text,text,text,text,jsonb,text,text) TO authenticated,service_role;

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
        public.winter_listing_matches(ho.id,ho.offer_type,ho.category,ho.title,ho.description,ho.ski_lesson,v_winter,v_activity)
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
            AND (n.wanted_activity NOT IN ('skiing','snowboarding') OR public.winter_listing_matches(ho.id,ho.offer_type,ho.category,ho.title,ho.description,ho.ski_lesson,n.wanted_activity,n.item->>'activity'))
        )
        ELSE n.host_purposes ? 'adventures'
      END AS purpose_ok,
      (
        n.wanted_activity IS NOT NULL
        AND BTRIM(n.wanted_activity) <> ''
        AND (
          EXISTS (SELECT 1 FROM public.host_offers ho WHERE ho.host_id=v_host_id AND ho.is_active IS TRUE AND ho.offer_type=n.kind AND public.winter_listing_matches(ho.id,ho.offer_type,ho.category,ho.title,ho.description,ho.ski_lesson,n.wanted_activity,n.item->>'activity'))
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


