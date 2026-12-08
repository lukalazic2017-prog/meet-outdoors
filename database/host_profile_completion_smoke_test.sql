-- Read-only smoke test. Run after host_profile_completion.sql.
DO $$
DECLARE expected_count bigint; actual_count bigint;
BEGIN
  IF has_function_privilege('anon','public.get_my_host_completion()','EXECUTE')
    OR has_function_privilege('anon','host_badges_private.checklist(uuid)','EXECUTE')
    OR has_function_privilege('authenticated','host_badges_private.checklist(uuid)','EXECUTE')
    OR NOT has_function_privilege('anon','public.get_host_completion_badges(uuid[])','EXECUTE')
    OR NOT has_function_privilege('authenticated','public.get_my_host_completion()','EXECUTE')
  THEN RAISE EXCEPTION 'Invalid completion RPC privileges'; END IF;
  IF (SELECT count(*) FROM public.get_host_completion_badges(ARRAY[]::uuid[])) <> 0
    OR (SELECT count(*) FROM public.get_host_completion_badges(ARRAY['00000000-0000-0000-0000-000000000000'::uuid])) <> 0
  THEN RAISE EXCEPTION 'Unexpected nonexistent host badge'; END IF;
  SELECT count(*) INTO expected_count FROM (
    SELECT p.id FROM public.profiles p
    WHERE p.role='host' AND p.account_status='active' AND p.onboarding_required IS NOT TRUE
      AND host_badges_private.checklist(p.id) IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM jsonb_each(host_badges_private.checklist(p.id)) f WHERE f.value IS DISTINCT FROM 'true'::jsonb)
    LIMIT 1000
  ) eligible;
  SELECT count(*) INTO actual_count FROM public.get_host_completion_badges(ARRAY(
    SELECT p.id FROM public.profiles p WHERE p.role='host' AND p.account_status='active' AND p.onboarding_required IS NOT TRUE
    ORDER BY p.id LIMIT 1000
  ));
  IF (SELECT count(*) FROM public.profiles WHERE role='host' AND account_status='active' AND onboarding_required IS NOT TRUE)<=1000 
     AND expected_count<>actual_count THEN RAISE EXCEPTION 'Public badge result differs from criteria'; END IF;
END $$;
