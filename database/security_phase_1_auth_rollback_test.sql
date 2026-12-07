DO $test$
DECLARE gu uuid:=gen_random_uuid(); eu uuid:=gen_random_uuid(); p record;
BEGIN
 BEGIN
  -- Synthetic account records only. SQL does not send a registration email.
  INSERT INTO auth.users(id,aud,role,email,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
  VALUES(eu,'authenticated','authenticated',eu::text||'@example.invalid',now(),'{"provider":"email","providers":["email"]}','{"role":"host","full_name":"Rollback Test","username":"rollback"}',now(),now()),
        (gu,'authenticated','authenticated',gu::text||'@example.invalid',now(),'{"provider":"google","providers":["google"]}','{"name":"Rollback Test"}',now(),now());
  IF (SELECT count(*) FROM public.profile_private_contacts WHERE profile_id IN(eu,gu))<>2 THEN RAISE EXCEPTION 'Signup did not create private contact row'; END IF;
  PERFORM set_config('request.jwt.claim.sub',eu::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',eu)::text,true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  UPDATE public.profiles SET role='host',full_name='Rollback Test',username='rollback_'||replace(eu::text,'-','') WHERE id=eu;
  IF (SELECT role FROM public.get_my_profile())<>'host' THEN RAISE EXCEPTION 'Email signup profile update failed'; END IF;
  PERFORM public.update_my_private_contacts('+38100000000',NULL,NULL);
  IF (SELECT phone FROM public.get_my_profile())<>'+38100000000' THEN RAISE EXCEPTION 'Signup contact update failed'; END IF;
  EXECUTE 'RESET ROLE';
  PERFORM set_config('request.jwt.claim.sub',gu::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',gu)::text,true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  IF NOT (SELECT onboarding_required FROM public.get_my_profile()) THEN RAISE EXCEPTION 'Google onboarding not enabled'; END IF;
  PERFORM public.complete_google_signup('host',true,true,true,true);
  SELECT * INTO p FROM public.get_my_profile();
  IF p.role<>'host' OR p.onboarding_required OR NOT p.terms_accepted OR NOT p.host_terms_accepted OR p.is_admin THEN RAISE EXCEPTION 'Google consent/role RPC failed'; END IF;
  EXECUTE 'RESET ROLE';
  RAISE EXCEPTION 'AUTH_ROLLBACK_OK' USING ERRCODE='P0002';
 EXCEPTION WHEN SQLSTATE 'P0002' THEN
  IF SQLERRM<>'AUTH_ROLLBACK_OK' THEN RAISE; END IF;
 END;
END;
$test$;
SELECT 'PASS: email and Google signup profile creation, own contact update and legal onboarding, all changes rolled back' result;
