DO $test$
DECLARE u uuid; other_user uuid; h uuid; a uuid; loc uuid; cat uuid; tagid uuid; checkid uuid; blocked boolean;
BEGIN
 SELECT id INTO u FROM public.profiles WHERE NOT is_admin AND role='user' AND account_status='active' LIMIT 1;
 SELECT id INTO other_user FROM public.profiles WHERE NOT is_admin AND role='user' AND account_status='active' AND id<>u LIMIT 1;
 SELECT id INTO h FROM public.profiles WHERE role='host' AND account_status='active' AND NOT is_admin LIMIT 1;
 SELECT id INTO a FROM public.profiles WHERE is_admin AND account_status='active' LIMIT 1;
 SELECT id INTO cat FROM public.place_categories LIMIT 1;
 IF u IS NULL OR other_user IS NULL OR h IS NULL OR a IS NULL OR cat IS NULL THEN RAISE EXCEPTION 'Test fixtures unavailable'; END IF;
 BEGIN
   PERFORM set_config('request.jwt.claim.sub',u::text,true);
   PERFORM set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',u)::text,true);
   EXECUTE 'SET LOCAL ROLE authenticated';
   loc:=public.create_place('ROLLBACK TEST ONLY',cat,43.5,21.3);
   INSERT INTO public.place_host_tags(place_id,user_id,host_id,status) VALUES(loc,u,h,'pending') RETURNING id INTO tagid;
   blocked:=false;
   BEGIN INSERT INTO public.place_host_tags(place_id,user_id,host_id,status) VALUES(loc,u,h,'accepted'); EXCEPTION WHEN insufficient_privilege THEN blocked:=true; END;
   IF NOT blocked THEN RAISE EXCEPTION 'Self-approved tag inserted'; END IF;
   blocked:=false;
   BEGIN UPDATE public.place_host_tags SET status='accepted' WHERE id=tagid; EXCEPTION WHEN insufficient_privilege THEN blocked:=true; END;
   IF NOT blocked THEN RAISE EXCEPTION 'Direct tag update allowed'; END IF;
   EXECUTE 'RESET ROLE';

   PERFORM set_config('request.jwt.claim.sub',other_user::text,true);
   PERFORM set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',other_user)::text,true);
   EXECUTE 'SET LOCAL ROLE authenticated';
   IF EXISTS(SELECT 1 FROM public.place_host_tags WHERE id=tagid) THEN RAISE EXCEPTION 'Pending tag visible to unrelated user'; END IF;
   blocked:=false;
   BEGIN INSERT INTO public.place_host_tags(place_id,user_id,host_id,status) VALUES(loc,other_user,h,'pending'); EXCEPTION WHEN insufficient_privilege THEN blocked:=true; END;
   IF NOT blocked THEN RAISE EXCEPTION 'Unrelated place tag inserted'; END IF;
   EXECUTE 'RESET ROLE';

   PERFORM set_config('request.jwt.claim.sub',h::text,true);
   PERFORM set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',h)::text,true);
   EXECUTE 'SET LOCAL ROLE authenticated';
   IF NOT EXISTS(SELECT 1 FROM public.place_host_tags WHERE id=tagid AND status='pending') THEN RAISE EXCEPTION 'Host could not read invitation tag'; END IF;
   PERFORM public.accept_place_host_tag(tagid);
   IF NOT EXISTS(SELECT 1 FROM public.place_host_tags WHERE id=tagid AND status='accepted') THEN RAISE EXCEPTION 'Legitimate approval failed'; END IF;
   EXECUTE 'RESET ROLE';

   PERFORM set_config('request.jwt.claim.sub','',true);
   PERFORM set_config('request.jwt.claims','{"role":"anon"}',true);
   EXECUTE 'SET LOCAL ROLE anon';
   IF EXISTS(SELECT 1 FROM public.place_host_tags WHERE id=tagid) THEN RAISE EXCEPTION 'Hidden place tag publicly visible'; END IF;
   EXECUTE 'RESET ROLE';

   PERFORM set_config('request.jwt.claim.sub',a::text,true);
   PERFORM set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',a)::text,true);
   EXECUTE 'SET LOCAL ROLE authenticated'; PERFORM public.admin_approve_place(loc); EXECUTE 'RESET ROLE';

   PERFORM set_config('request.jwt.claim.sub',u::text,true);
   PERFORM set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',u)::text,true);
   EXECUTE 'SET LOCAL ROLE authenticated';
   SELECT checkin_id INTO checkid FROM public.create_verified_checkin(loc,43.5,21.3,10);
   IF checkid IS NULL THEN RAISE EXCEPTION 'Legitimate verified check-in failed'; END IF;
   IF NOT EXISTS(SELECT 1 FROM public.place_checkin_verifications WHERE checkin_id=checkid) THEN RAISE EXCEPTION 'Owner verification read failed'; END IF;
   blocked:=false;
   BEGIN UPDATE public.place_checkin_verifications SET accuracy_m=1 WHERE checkin_id=checkid; EXCEPTION WHEN insufficient_privilege THEN blocked:=true; END;
   IF NOT blocked THEN RAISE EXCEPTION 'Direct tampering with GPS evidence allowed'; END IF;
   EXECUTE 'RESET ROLE';

   PERFORM set_config('request.jwt.claim.sub',a::text,true);
   PERFORM set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',a)::text,true);
   EXECUTE 'SET LOCAL ROLE authenticated';
   IF NOT EXISTS(SELECT 1 FROM public.place_checkin_verifications WHERE checkin_id=checkid) THEN RAISE EXCEPTION 'Admin verification read failed'; END IF;
   EXECUTE 'RESET ROLE';

   PERFORM set_config('request.jwt.claim.sub','',true);
   PERFORM set_config('request.jwt.claims','{"role":"anon"}',true);
   EXECUTE 'SET LOCAL ROLE anon';
   IF NOT EXISTS(SELECT 1 FROM public.place_host_tags WHERE id=tagid) THEN RAISE EXCEPTION 'Approved tag missing publicly'; END IF;
   EXECUTE 'RESET ROLE';
   RAISE EXCEPTION 'MAP_SECURITY_ROLLBACK_OK' USING ERRCODE='P0002';
 EXCEPTION WHEN SQLSTATE 'P0002' THEN IF SQLERRM<>'MAP_SECURITY_ROLLBACK_OK' THEN RAISE; END IF;
 END;
 IF EXISTS(SELECT 1 FROM public.places WHERE id=loc) OR EXISTS(SELECT 1 FROM public.place_host_tags WHERE id=tagid) OR EXISTS(SELECT 1 FROM public.place_checkins WHERE id=checkid) THEN RAISE EXCEPTION 'Fixtures not rolled back'; END IF;
END $test$;
SELECT 'PASS: legitimate tag approval, blocked impersonation, pending privacy, verified GPS, denied tampering and admin review; rolled back' AS result;
