-- Synthetic accounts and offers; no mail, no persistent writes.
DO $test$
DECLARE a uuid:=gen_random_uuid(); h uuid:=gen_random_uuid(); outsider uuid:=gen_random_uuid(); g uuid:=gen_random_uuid();
 i uuid; e text:=h::text||'@example.invalid'; d jsonb; listings jsonb; blocked boolean; p record; c int;
BEGIN
 BEGIN
 INSERT INTO auth.users(id,aud,role,email,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
 VALUES(a,'authenticated','authenticated',a::text||'@example.invalid',now(),'{"provider":"email"}','{}',now(),now()),
 (outsider,'authenticated','authenticated',outsider::text||'@example.invalid',now(),'{"provider":"email"}','{}',now(),now()),
 (g,'authenticated','authenticated',g::text||'@example.invalid',now(),'{"provider":"google"}','{}',now(),now());
 UPDATE public.profiles SET is_admin=true WHERE id=a;
 d:=jsonb_build_object('full_name','Synthetic Host','city','Test city','country','Srbija','phone','+381000000','bio',repeat('Test ',20),
 'public_location','Test city','latitude',43.0,'longitude',21.0,'avatar_url','https://example.invalid/avatar.jpg','cover_url','https://example.invalid/cover.jpg',
 'activities',jsonb_build_array('Hiking'),'host_purposes',jsonb_build_array('adventures','service','rental','accommodation'));
 SELECT jsonb_agg(jsonb_build_object('kind',kind,'title','Synthetic '||kind,'description','Example offer','location','Test city',
 'category',category,'price','100','currency','RSD','capacity','3','pricing_unit','per_person','duration_minutes','60',
 'cover_url','https://example.invalid/offer.jpg','gallery_urls','[]'::jsonb)) INTO listings
 FROM (VALUES('adventure','hiking'),('service','Vodič'),('rental','Bicikli / e-bike'),('accommodation','Apartman')) x(kind,category);

 PERFORM set_config('request.jwt.claim.sub',outsider::text,true);
 EXECUTE 'SET LOCAL ROLE authenticated';
 blocked:=false; BEGIN PERFORM public.admin_save_host_invitation(e,d,listings); EXCEPTION WHEN OTHERS THEN blocked:=true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Non-admin created draft'; END IF;
 blocked:=false; BEGIN PERFORM public.admin_list_host_invitations(); EXCEPTION WHEN OTHERS THEN blocked:=true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Non-admin read drafts'; END IF;
 IF public.get_my_host_invitation() IS NOT NULL THEN RAISE EXCEPTION 'Outsider can read draft'; END IF;
 EXECUTE 'RESET ROLE';

 PERFORM set_config('request.jwt.claim.sub',a::text,true);
 EXECUTE 'SET LOCAL ROLE authenticated';
 i:=public.admin_save_host_invitation(e,d,listings);
 IF NOT (public.admin_list_host_invitations() @> jsonb_build_array(jsonb_build_object('id',i))) THEN RAISE EXCEPTION 'Admin cannot list own draft'; END IF;
 blocked:=false; BEGIN PERFORM public.claim_host_invitation(i,a); EXCEPTION WHEN OTHERS THEN blocked:=true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Admin client can call service-only function'; END IF;
 EXECUTE 'RESET ROLE';

 EXECUTE 'SET LOCAL ROLE service_role';
 IF public.claim_host_invitation(i,a)->>'email'<>e THEN RAISE EXCEPTION 'Claim failed'; END IF;
 EXECUTE 'RESET ROLE';
 INSERT INTO auth.users(id,aud,role,email,invited_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
 VALUES(h,'authenticated','authenticated',e,now(),'{"provider":"email"}',jsonb_build_object('meetoutdoors_invitation_id',i),now(),now());
 EXECUTE 'SET LOCAL ROLE service_role';
 PERFORM public.attach_host_invitation(i,h);
 PERFORM public.mark_host_invitation_sent(i);
 EXECUTE 'RESET ROLE';
 IF (SELECT role FROM public.profiles WHERE id=h)<>'user' OR NOT (SELECT onboarding_required FROM public.profiles WHERE id=h) THEN RAISE EXCEPTION 'Pending role failed'; END IF;
 IF EXISTS(SELECT 1 FROM public.events WHERE host_id=h) OR EXISTS(SELECT 1 FROM public.host_offers WHERE host_id=h) OR EXISTS(SELECT 1 FROM public.host_accommodations WHERE host_id=h) THEN RAISE EXCEPTION 'Draft prematurely published'; END IF;

 PERFORM set_config('request.jwt.claim.sub',h::text,true);
 EXECUTE 'SET LOCAL ROLE authenticated';
 IF public.get_my_host_invitation()->>'id'<>i::text THEN RAISE EXCEPTION 'Invited owner cannot see draft'; END IF;
 blocked:=false; BEGIN PERFORM public.activate_my_host_invitation(true,true,true,true); EXCEPTION WHEN OTHERS THEN blocked:=true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Unverified account activated'; END IF;
 blocked:=false; BEGIN PERFORM public.accept_my_legal_terms(true,true,true,true); EXCEPTION WHEN OTHERS THEN blocked:=true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Pending account bypassed activation'; END IF;
 EXECUTE 'RESET ROLE';
 UPDATE auth.users SET email_confirmed_at=now(),encrypted_password='synthetic-not-a-real-password' WHERE id=h;
 EXECUTE 'SET LOCAL ROLE authenticated';
 blocked:=false; BEGIN PERFORM public.activate_my_host_invitation(true,true,false,true); EXCEPTION WHEN OTHERS THEN blocked:=true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Missing host consent accepted'; END IF;
 PERFORM public.activate_my_host_invitation(true,true,true,true);
 SELECT * INTO p FROM public.get_my_profile();
 IF p.role<>'host' OR p.onboarding_required OR NOT p.terms_accepted OR NOT p.privacy_accepted OR NOT p.host_terms_accepted OR NOT p.safety_rules_accepted OR p.legal_consent_version<>'2026-12-07' OR p.legal_consent_at IS NULL OR p.phone<>d->>'phone' OR NOT public.is_my_profile_complete() THEN RAISE EXCEPTION 'Activated profile incorrect: %',p; END IF;
 IF public.get_my_host_invitation() IS NOT NULL THEN RAISE EXCEPTION 'Accepted invite remains active'; END IF;
 blocked:=false; BEGIN PERFORM public.activate_my_host_invitation(true,true,true,true); EXCEPTION WHEN OTHERS THEN blocked:=true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Duplicate activation accepted'; END IF;
 EXECUTE 'RESET ROLE';
 SELECT count(*) INTO c FROM public.packages WHERE host_id=h;
 IF (SELECT count(*) FROM public.events WHERE host_id=h AND is_active)<>1 OR (SELECT count(*) FROM public.host_offers WHERE host_id=h AND is_active)<>2 OR (SELECT count(*) FROM public.host_accommodations WHERE host_id=h AND is_active)<>1 OR c<>4 THEN RAISE EXCEPTION 'Listing/package sync failed; packages %',c; END IF;
 IF NOT EXISTS(SELECT 1 FROM private.host_invitations WHERE id=i AND accepted_at IS NOT NULL) THEN RAISE EXCEPTION 'No activation timestamp'; END IF;

 PERFORM set_config('request.jwt.claim.sub',g::text,true);
 EXECUTE 'SET LOCAL ROLE authenticated';
 IF NOT (SELECT onboarding_required FROM public.get_my_profile()) THEN RAISE EXCEPTION 'Google account skipped onboarding'; END IF;
 blocked:=false; BEGIN PERFORM public.complete_google_signup('host',true,true,false,true); EXCEPTION WHEN OTHERS THEN blocked:=true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Google missing host consent accepted'; END IF;
 PERFORM public.complete_google_signup('host',true,true,true,true);
 SELECT * INTO p FROM public.get_my_profile();
 IF p.role<>'host' OR p.onboarding_required OR NOT p.host_terms_accepted OR p.legal_consent_at IS NULL OR p.legal_consent_version<>'2026-12-07' THEN RAISE EXCEPTION 'Google consent failed'; END IF;
 EXECUTE 'RESET ROLE';

 PERFORM set_config('request.jwt.claim.sub',outsider::text,true);
 EXECUTE 'SET LOCAL ROLE authenticated';
 blocked:=false; BEGIN PERFORM public.accept_my_legal_terms(true,false,false,false); EXCEPTION WHEN OTHERS THEN blocked:=true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'General consent bypassed privacy'; END IF;
 PERFORM public.accept_my_legal_terms(true,true,false,false);
 IF NOT (SELECT terms_accepted AND privacy_accepted AND legal_consent_at IS NOT NULL FROM public.get_my_profile()) THEN RAISE EXCEPTION 'General consent failed'; END IF;
 EXECUTE 'RESET ROLE';
 RAISE EXCEPTION 'HOST_INVITATION_ROLLBACK_OK' USING ERRCODE='P0002';
 EXCEPTION WHEN SQLSTATE 'P0002' THEN
   IF SQLERRM<>'HOST_INVITATION_ROLLBACK_OK' THEN RAISE; END IF;
 END;
END;
$test$;
SELECT 'PASS: admin-only drafts, verified activation, four listing types and booking packages, no duplicate activation, Google and email consent; all rolled back' AS result;
