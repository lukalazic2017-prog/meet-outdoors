-- Read-only role simulation; no fake requests or production data mutations.
BEGIN;
SET LOCAL ROLE anon;
DO $$ DECLARE v jsonb; BEGIN
 v:=public.get_public_marketplace_cards(18,0);
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(v) x CROSS JOIN LATERAL jsonb_object_keys(x) k WHERE k NOT IN ('intent_type','activity','location_text','people_count','budget_per_person','currency','start_month')) THEN RAISE EXCEPTION 'Unexpected public fields'; END IF;
 IF has_function_privilege('anon','public.get_host_marketplace_cards(integer,integer,boolean)','EXECUTE') OR has_function_privilege('anon','public.get_host_marketplace_detail(uuid)','EXECUTE') THEN RAISE EXCEPTION 'Anonymous host access'; END IF;
END $$;
RESET ROLE;
SELECT set_config('request.jwt.claim.sub',(SELECT id::text FROM public.profiles WHERE role='user' AND account_status='active' AND onboarding_required IS NOT TRUE LIMIT 1),true) IS NOT NULL AS user_simulation;
SET LOCAL ROLE authenticated;
DO $$ BEGIN
 BEGIN PERFORM public.get_host_marketplace_cards(18,0,false); RAISE EXCEPTION 'Non-host access allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.get_host_marketplace_detail(gen_random_uuid()); RAISE EXCEPTION 'Non-host detail allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
SELECT set_config('request.jwt.claim.sub',(SELECT id::text FROM public.profiles WHERE role='host' AND account_status='active' AND onboarding_required IS NOT TRUE LIMIT 1),true) IS NOT NULL AS host_simulation;
SET LOCAL ROLE authenticated;
SELECT jsonb_array_length(public.get_host_marketplace_cards(18,0,false)) AS host_cards,
       jsonb_array_length(public.get_host_marketplace_cards(18,0,true)) AS ranked_cards;
DO $$ DECLARE v jsonb; d jsonb; BEGIN
 FOR v IN SELECT * FROM jsonb_array_elements(public.get_host_marketplace_cards(18,0,false)) LOOP
   d:=public.get_host_marketplace_detail((v->>'id')::uuid);
   IF d->'requester' IS DISTINCT FROM v->'requester' THEN RAISE EXCEPTION 'Identity mismatch'; END IF;
   IF jsonb_typeof(d->'requester')='object' AND EXISTS(SELECT 1 FROM jsonb_object_keys(d->'requester') k WHERE k NOT IN ('full_name','avatar_url')) THEN RAISE EXCEPTION 'Unexpected requester keys'; END IF;
 END LOOP;
END $$;
ROLLBACK;
