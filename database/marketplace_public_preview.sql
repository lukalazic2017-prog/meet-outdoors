-- Anonymous previews contain ONLY coarse, allowlisted trip attributes.
-- No user ID, demand ID, name, avatar, contact, free-form note or exact date leaves this endpoint.
CREATE SCHEMA IF NOT EXISTS marketplace_preview_private;
REVOKE ALL ON SCHEMA marketplace_preview_private FROM PUBLIC;
GRANT USAGE ON SCHEMA marketplace_preview_private TO anon, authenticated;

CREATE OR REPLACE FUNCTION marketplace_preview_private.public_cards(p_limit integer, p_offset integer)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  WITH page AS (
    SELECT i.intent_type, i.activity, i.location_text, i.people_count, i.budget_per_person, i.currency,
           i.start_date, i.created_at, i.id
    FROM public.adventure_intents i
    JOIN public.profiles p ON p.id = i.user_id
    WHERE i.status = 'open'
      AND p.account_status = 'active' AND p.onboarding_required IS NOT TRUE
      AND COALESCE(i.end_date,i.start_date,CURRENT_DATE) >= CURRENT_DATE
    ORDER BY i.created_at DESC, i.id DESC
    LIMIT LEAST(GREATEST(COALESCE(p_limit,18),1),50)
    OFFSET LEAST(GREATEST(COALESCE(p_offset,0),0),10000)
  ), preview AS (
    SELECT page.*,
      CASE
        WHEN intent_type = 'accommodation' THEN 'Smeštaj u prirodi'
        WHEN lower(coalesce(activity,'')) ~ '(skij|ski |snowboard|ski$)' THEN 'Skijanje'
        WHEN lower(coalesce(activity,'')) ~ '(rafting|splav)' THEN 'Rafting'
        WHEN lower(coalesce(activity,'')) ~ '(kajak|kanu)' THEN 'Kajak i kanu'
        WHEN lower(coalesce(activity,'')) ~ '(bicikl|mtb|cycling)' THEN 'Biciklizam'
        WHEN lower(coalesce(activity,'')) ~ '(kvad|quad|atv)' THEN 'Vožnja kvadom'
        WHEN lower(coalesce(activity,'')) ~ '(planinar|hiking|trek|uspon)' THEN 'Planinarenje'
        WHEN lower(coalesce(activity,'')) ~ '(kamp|šator|sator)' THEN 'Kampovanje'
        WHEN lower(coalesce(activity,'')) ~ '(paraglaj|padobran)' THEN 'Aktivnost u vazduhu'
        WHEN intent_type = 'service' THEN 'Outdoor usluga'
        WHEN intent_type = 'rental' THEN 'Iznajmljivanje opreme'
        WHEN intent_type = 'mixed' THEN 'Avantura i smeštaj'
        ELSE 'Outdoor avantura'
      END AS public_activity,
      (SELECT label FROM (VALUES
       ('kopaonik','Kopaonik'),('stara planina','Stara planina'),('staroj planini','Stara planina'),
       ('zlatibor','Zlatibor'),('tara','Tara'),('tari','Tara'),('fruška gora','Fruška gora'),('fruska gora','Fruška gora'),
       ('divčibar','Divčibare'),('divcibar','Divčibare'),('bajina bašta','Bajina Bašta'),
       ('uvac','Uvac'),('uvcu','Uvac'),('golija','Golija'),('rtanj','Rtanj'),('đerdap','Đerdap'),
       ('niš','Niš'),('nis','Niš'),('beograd','Beograd'),('novi sad','Novi Sad'),
       ('sokobanja','Sokobanja'),('prokuplje','Prokuplje'),('leskovac','Leskovac'),
       ('vrnjačka banja','Vrnjačka Banja'),('zavojsko jezero','Zavojsko jezero'),
       ('palić','Palić'),('durmitor','Durmitor'),('žabljak','Žabljak')
      ) AS destinations(needle,label)
      WHERE strpos(lower(coalesce(page.location_text,'')),needle)>0
      ORDER BY length(needle) DESC, label LIMIT 1) AS public_location
    FROM page
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'intent_type',CASE WHEN intent_type IN ('adventure','accommodation','service','rental','mixed') THEN intent_type ELSE 'adventure' END,
    'activity',public_activity,
    'location_text',COALESCE(public_location,'Lokacija dostupna domaćinima'),
    'people_count',people_count,
    'budget_per_person',CASE WHEN budget_per_person >= 0 AND currency IN ('RSD','EUR') THEN budget_per_person ELSE NULL END,
    'currency',CASE WHEN currency IN ('RSD','EUR') THEN currency ELSE 'RSD' END,
    'start_month',to_char(start_date,'YYYY-MM')
  ) ORDER BY created_at DESC,id DESC),'[]'::jsonb) FROM preview;
$$;

-- Preserve the established host-only demand access, dismissal and ranking rules.
CREATE OR REPLACE FUNCTION marketplace_preview_private.host_cards(p_limit integer,p_offset integer,p_ranked boolean)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_host uuid := auth.uid(); v_rows jsonb;
BEGIN
  IF v_host IS NULL OR NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=v_host AND p.role='host' AND p.account_status='active' AND p.onboarding_required IS NOT TRUE) THEN
    RAISE EXCEPTION 'Only active hosts can view demand identities' USING ERRCODE='42501';
  END IF;
  IF COALESCE(p_ranked,false) THEN
    v_rows := public.get_ranked_marketplace_demands(p_limit,p_offset);
  ELSE
    SELECT coalesce(jsonb_agg(to_jsonb(d) ORDER BY d.created_at DESC,d.id DESC),'[]'::jsonb)
    INTO v_rows FROM public.get_marketplace_demands(p_limit,p_offset) d;
  END IF;
  RETURN (
    SELECT coalesce(jsonb_agg(x.item || jsonb_build_object('requester',
      CASE WHEN p.id IS NOT NULL THEN jsonb_build_object('full_name',nullif(btrim(p.full_name),''),'avatar_url',p.avatar_url) ELSE NULL END
    ) ORDER BY x.ordinality),'[]'::jsonb)
    FROM jsonb_array_elements(v_rows) WITH ORDINALITY AS x(item,ordinality)
    JOIN public.adventure_intents i ON i.id=(x.item->>'id')::uuid
    LEFT JOIN public.profiles p ON p.id=i.user_id AND p.account_status='active' AND p.onboarding_required IS NOT TRUE
  );
END;
$$;

CREATE OR REPLACE FUNCTION marketplace_preview_private.host_detail(p_intent_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_result jsonb; v_requester jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=auth.uid() AND p.role='host' AND p.account_status='active' AND p.onboarding_required IS NOT TRUE) THEN
    RAISE EXCEPTION 'Only active hosts can view demand identities' USING ERRCODE='42501';
  END IF;
  v_result := public.get_host_adventure_demand(p_intent_id);
  SELECT jsonb_build_object('full_name',nullif(btrim(p.full_name),''),'avatar_url',p.avatar_url)
  INTO v_requester FROM public.adventure_intents i JOIN public.profiles p ON p.id=i.user_id
  WHERE i.id=p_intent_id AND p.account_status='active' AND p.onboarding_required IS NOT TRUE;
  RETURN v_result || jsonb_build_object('requester',v_requester);
END;
$$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA marketplace_preview_private FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION marketplace_preview_private.public_cards(integer,integer) TO anon,authenticated;
GRANT EXECUTE ON FUNCTION marketplace_preview_private.host_cards(integer,integer,boolean),marketplace_preview_private.host_detail(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_public_marketplace_cards(p_limit integer DEFAULT 18,p_offset integer DEFAULT 0)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT marketplace_preview_private.public_cards(p_limit,p_offset);
$$;
CREATE OR REPLACE FUNCTION public.get_host_marketplace_cards(p_limit integer DEFAULT 18,p_offset integer DEFAULT 0,p_ranked boolean DEFAULT false)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT marketplace_preview_private.host_cards(p_limit,p_offset,p_ranked);
$$;
CREATE OR REPLACE FUNCTION public.get_host_marketplace_detail(p_intent_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT marketplace_preview_private.host_detail(p_intent_id);
$$;
REVOKE ALL ON FUNCTION public.get_public_marketplace_cards(integer,integer),public.get_host_marketplace_cards(integer,integer,boolean),public.get_host_marketplace_detail(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_marketplace_cards(integer,integer) TO anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_host_marketplace_cards(integer,integer,boolean),public.get_host_marketplace_detail(uuid) TO authenticated;
