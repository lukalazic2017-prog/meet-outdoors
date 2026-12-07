-- Read-only on completion: all attempted modifications roll back in a nested block.
DO $test$
DECLARE
 a uuid; u uuid; h uuid; x uuid; hidden uuid; owner uuid;
 p record; s record; ev bigint; n integer; prevented boolean;
 snapshot jsonb; own_phone text; own_instagram text; own_website text; result jsonb;
 protected_count integer; n_before integer;
BEGIN
 SELECT id INTO a FROM public.profiles WHERE is_admin AND account_status='active' LIMIT 1;
 SELECT id INTO u FROM public.profiles WHERE NOT is_admin AND role='user' AND account_status='active' LIMIT 1;
 SELECT id INTO h FROM public.profiles WHERE NOT is_admin AND role='host' AND account_status='active' LIMIT 1;
 IF a IS NULL OR u IS NULL OR h IS NULL THEN RAISE EXCEPTION 'Test roles missing'; END IF;
 SELECT id,created_by INTO hidden,owner FROM public.places WHERE moderation_status<>'approved' OR NOT is_active LIMIT 1;
 SELECT id INTO ev FROM public.events WHERE host_id=h LIMIT 1;
 SELECT id,name,bucket_id,owner_id INTO s FROM storage.objects WHERE bucket_id='event-covers' AND owner_id IS NOT NULL AND owner_id<>u::text LIMIT 1;
 SELECT phone,instagram_url,website_url INTO own_phone,own_instagram,own_website FROM public.profile_private_contacts WHERE profile_id=u;
 SELECT count(*) INTO protected_count FROM public.profile_private_contacts WHERE phone IS NOT NULL OR instagram_url IS NOT NULL OR website_url IS NOT NULL;
 IF protected_count=0 THEN RAISE EXCEPTION 'No retained contacts'; END IF;
 IF EXISTS(SELECT 1 FROM public.profiles WHERE phone IS NOT NULL OR instagram_url IS NOT NULL OR website_url IS NOT NULL) THEN RAISE EXCEPTION 'Public contacts remain'; END IF;
 IF has_table_privilege('authenticated','public.profile_private_contacts','SELECT') OR has_table_privilege('anon','public.profile_private_contacts','SELECT') THEN RAISE EXCEPTION 'Private table exposed'; END IF;
 IF has_function_privilege('anon','public.search_agent_hosts(text,text,boolean,boolean,boolean,boolean,integer,integer)','execute') THEN RAISE EXCEPTION 'Full search exposed to guests'; END IF;
 IF has_function_privilege('authenticated','public.reserve_agent_request(uuid,text)','execute') THEN RAISE EXCEPTION 'Quota endpoint exposed'; END IF;

 BEGIN
   -- Guests: public profiles, no contacts, hidden places not visible, preview remains available.
   PERFORM set_config('request.jwt.claim.sub','',true);
   PERFORM set_config('request.jwt.claims','{"role":"anon"}',true);
   EXECUTE 'SET LOCAL ROLE anon';
   IF EXISTS(SELECT 1 FROM public.profiles WHERE phone IS NOT NULL OR instagram_url IS NOT NULL OR website_url IS NOT NULL) THEN RAISE EXCEPTION 'ANON contact leak'; END IF;
   IF EXISTS(SELECT 1 FROM public.places WHERE moderation_status<>'approved' OR NOT is_active OR deleted_at IS NOT NULL) THEN RAISE EXCEPTION 'ANON moderation leak'; END IF;
   result:=public.search_agent_hosts_preview();
   IF result->>'success'<>'true' OR result->'hosts'<>'[]'::jsonb THEN RAISE EXCEPTION 'Guest preview failed'; END IF;
   EXECUTE 'RESET ROLE';
   -- Ordinary user: read own contact via RPC; cannot see or write others' contacts.
   PERFORM set_config('request.jwt.claim.sub',u::text,true);
   PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',u,'role','authenticated')::text,true);
   EXECUTE 'SET LOCAL ROLE authenticated';
   SELECT phone,instagram_url,website_url INTO p FROM public.get_my_profile();
   IF p.phone IS DISTINCT FROM own_phone OR p.instagram_url IS DISTINCT FROM own_instagram OR p.website_url IS DISTINCT FROM own_website THEN RAISE EXCEPTION 'Own profile contact broken'; END IF;
   PERFORM public.update_my_private_contacts('+38100000000',NULL,NULL);
   IF (SELECT phone FROM public.get_my_profile()) IS DISTINCT FROM '+38100000000' THEN RAISE EXCEPTION 'Own contact update failed'; END IF;
   IF (SELECT phone FROM public.profiles WHERE id=u) IS NOT NULL THEN RAISE EXCEPTION 'Private contact was republished'; END IF;
   result:=public.search_agent_hosts();
   IF EXISTS(SELECT 1 FROM jsonb_array_elements(result->'hosts') item WHERE item->>'phone' IS NOT NULL OR item->>'instagram_url' IS NOT NULL OR item->>'website_url' IS NOT NULL) THEN RAISE EXCEPTION 'Agent contact leak'; END IF;
   prevented:=false; BEGIN
     UPDATE public.profiles SET is_admin=true WHERE id=u;
   EXCEPTION WHEN insufficient_privilege OR raise_exception THEN prevented:=true; END;
   IF NOT prevented THEN RAISE EXCEPTION 'User can elevate own account'; END IF;
   prevented:=false; BEGIN
     UPDATE public.profiles SET is_verified=true WHERE id=u;
   EXCEPTION WHEN insufficient_privilege OR raise_exception THEN prevented:=true; END;
   IF NOT prevented THEN RAISE EXCEPTION 'Self verification allowed'; END IF;
   prevented:=false; BEGIN
     UPDATE public.profiles SET phone='+38100000000' WHERE id=u;
   EXCEPTION WHEN check_violation OR insufficient_privilege THEN prevented:=true; END;
   IF NOT prevented THEN RAISE EXCEPTION 'Public phone write allowed'; END IF;
   prevented:=false; BEGIN
     PERFORM public.admin_moderate_row('profiles',h::text,'{"is_verified":true}');
   EXCEPTION WHEN insufficient_privilege THEN prevented:=true; END;
   IF NOT prevented THEN RAISE EXCEPTION 'Ordinary user can moderate'; END IF;
   IF s.id IS NOT NULL THEN
     UPDATE storage.objects SET name=name WHERE id=s.id;
     GET DIAGNOSTICS n=ROW_COUNT;
     IF n<>0 THEN RAISE EXCEPTION 'Foreign storage update allowed'; END IF;
     -- Do not delete/alter real objects; owner policy predicate tested by UPDATE.
   END IF;
   prevented:=false; BEGIN
     INSERT INTO storage.objects(bucket_id,name,owner_id) VALUES('event-covers',h::text||'/security-test.jpg',u::text);
   EXCEPTION WHEN insufficient_privilege THEN prevented:=true; END;
   IF NOT prevented THEN RAISE EXCEPTION 'Foreign namespace upload allowed'; END IF;
   INSERT INTO storage.objects(bucket_id,name,owner_id) VALUES('event-covers',u::text||'/phase1-test-'||gen_random_uuid()||'.jpg',u::text);
   IF NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='event-covers' AND name LIKE u::text||'/phase1-test-%') THEN RAISE EXCEPTION 'Own upload rejected'; END IF;
   EXECUTE 'RESET ROLE';

   -- Test legitimate owner and moderation guards on a pre-existing pending place, if available.
   IF hidden IS NOT NULL AND owner IS NOT NULL THEN
     PERFORM set_config('request.jwt.claim.sub',owner::text,true);
     PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',owner,'role','authenticated')::text,true);
     EXECUTE 'SET LOCAL ROLE authenticated';
     prevented:=false; BEGIN
       UPDATE public.places SET moderation_status='approved',is_active=true WHERE id=hidden;
       GET DIAGNOSTICS n=ROW_COUNT; prevented:=n=0;
     EXCEPTION WHEN insufficient_privilege OR raise_exception THEN prevented:=true; END;
     IF NOT prevented THEN RAISE EXCEPTION 'Creator can self approve location'; END IF;
     EXECUTE 'RESET ROLE';
   END IF;

   -- Admin: explicit allowlist, actual update, audit record, no arbitrary actions.
   PERFORM set_config('request.jwt.claim.sub',a::text,true);
   PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
   EXECUTE 'SET LOCAL ROLE authenticated';
   IF NOT public.is_current_user_admin() THEN RAISE EXCEPTION 'Admin role unavailable'; END IF;
   snapshot:=jsonb_build_object('is_verified',NOT(SELECT is_verified FROM public.profiles WHERE id=h));
   IF public.admin_moderate_row('profiles',h::text,snapshot) IS DISTINCT FROM true THEN RAISE EXCEPTION 'Admin verification not confirmed'; END IF;
   IF (SELECT is_verified FROM public.profiles WHERE id=h) IS DISTINCT FROM (snapshot->>'is_verified')::boolean THEN RAISE EXCEPTION 'Admin verification not persisted'; END IF;
   IF NOT EXISTS(SELECT 1 FROM public.explore_admin_log WHERE admin_id=a AND metadata->>'record_id'=h::text AND metadata->'values'=snapshot) THEN RAISE EXCEPTION 'Admin audit missing'; END IF;
   prevented:=false; BEGIN
     PERFORM public.admin_moderate_row('profiles',h::text,'{"is_admin":true}');
   EXCEPTION WHEN OTHERS THEN prevented:=true; END;
   IF NOT prevented THEN RAISE EXCEPTION 'Admin arbitrary update allowed'; END IF;
   prevented:=false; BEGIN
     PERFORM public.admin_moderate_row('profiles',gen_random_uuid()::text,'{"is_verified":true}');
   EXCEPTION WHEN OTHERS THEN prevented:=true; END;
   IF NOT prevented THEN RAISE EXCEPTION 'Missing row reports success'; END IF;
   IF hidden IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.places WHERE id=hidden) THEN RAISE EXCEPTION 'Admin hidden place unreadable'; END IF;
   EXECUTE 'RESET ROLE';

   -- Test expired suspension recovery is self-only.
   UPDATE public.profiles SET account_status='suspended',suspended_until=now()-interval '1 minute' WHERE id IN(u,h);
   PERFORM set_config('request.jwt.claim.sub',u::text,true);
   PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',u,'role','authenticated')::text,true);
   EXECUTE 'SET LOCAL ROLE authenticated';
   IF public.restore_expired_suspensions()<>1 THEN RAISE EXCEPTION 'Self restore failed'; END IF;
   IF (SELECT account_status FROM public.profiles WHERE id=h)<>'suspended' THEN RAISE EXCEPTION 'Other account restored'; END IF;
   EXECUTE 'RESET ROLE';
   -- Quota tests: ordinary users are forbidden to reserve; service-role path
   -- increments atomically and stops after two guest calls.
   PERFORM set_config('request.jwt.claim.sub','',true);
   PERFORM set_config('request.jwt.claims','{"role":"service_role"}',true);
   DELETE FROM private.agent_request_budget;
   EXECUTE 'SET LOCAL ROLE service_role';
   IF NOT public.reserve_agent_request(NULL,'rollback-test') OR NOT public.reserve_agent_request(NULL,'rollback-test') OR public.reserve_agent_request(NULL,'rollback-test') THEN RAISE EXCEPTION 'Guest quota failed'; END IF;
   IF NOT public.reserve_agent_request(u,NULL) OR public.reserve_agent_request(h,NULL) THEN RAISE EXCEPTION 'Active account guard failed'; END IF;
   EXECUTE 'RESET ROLE';
   RAISE EXCEPTION 'PHASE1_ROLLBACK_OK' USING ERRCODE='P0002';
 EXCEPTION WHEN SQLSTATE 'P0002' THEN
   IF SQLERRM<>'PHASE1_ROLLBACK_OK' THEN RAISE; END IF;
 END;
END;
$test$;
SELECT 'PASS: private contacts, guest discovery, role escalation, media ownership, admin moderation, suspension, and AI quotas (all test writes rolled back)' AS result;
