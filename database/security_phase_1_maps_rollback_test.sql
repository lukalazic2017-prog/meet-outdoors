DO $test$
DECLARE a uuid; u uuid; other_user uuid; cat uuid; loc uuid; ph uuid; ev bigint; pk uuid; c bigint; r uuid; comment_id uuid; v boolean; caught boolean;
BEGIN
 SELECT id INTO a FROM public.profiles WHERE is_admin AND account_status='active' LIMIT 1;
 SELECT id INTO u FROM public.profiles WHERE NOT is_admin AND account_status='active' AND role='user' LIMIT 1;
 SELECT id INTO other_user FROM public.profiles WHERE NOT is_admin AND account_status='active' AND role='user' AND id<>u LIMIT 1;
 SELECT id INTO cat FROM public.place_categories LIMIT 1;
 SELECT id INTO ev FROM public.events WHERE is_active LIMIT 1;
 SELECT id INTO pk FROM public.packages LIMIT 1;
 IF a IS NULL OR u IS NULL OR other_user IS NULL OR cat IS NULL OR ev IS NULL OR pk IS NULL THEN RAISE EXCEPTION 'Map fixtures unavailable'; END IF;
 BEGIN
  PERFORM set_config('request.jwt.claim.sub',u::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',u)::text,true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  loc:=public.create_place('ROLLBACK TEST ONLY',cat,43.5,21.3);
  IF NOT EXISTS(SELECT 1 FROM public.places WHERE id=loc AND created_by=u AND moderation_status='pending') THEN RAISE EXCEPTION 'Creator cannot read pending location'; END IF;
  INSERT INTO public.place_photos(place_id,user_id,storage_path,image_url)
  VALUES(loc,u,u::text||'/'||loc::text||'/test.jpg','https://example.invalid/rollback.jpg') RETURNING id INTO ph;
  IF NOT EXISTS(SELECT 1 FROM public.place_photos WHERE id=ph AND moderation_status='pending') THEN RAISE EXCEPTION 'Photo not held for approval'; END IF;
  UPDATE public.places SET cover_url='https://example.invalid/rollback.jpg' WHERE id=loc;
  caught:=false;
  BEGIN
   PERFORM public.create_verified_checkin(loc,43.5,21.3,10);
  EXCEPTION WHEN OTHERS THEN caught:=true; END;
  IF NOT caught THEN RAISE EXCEPTION 'Pending place check-in allowed'; END IF;
  caught:=false;
  BEGIN
   INSERT INTO public.place_photos(place_id,user_id,storage_path,image_url,moderation_status)
   VALUES(loc,u,u::text||'/'||loc::text||'/test2.jpg','https://example.invalid/rollback.jpg','approved');
  EXCEPTION WHEN insufficient_privilege THEN caught:=true; END;
  IF NOT caught THEN RAISE EXCEPTION 'Photo self-approval allowed'; END IF;
  EXECUTE 'RESET ROLE';

  PERFORM set_config('request.jwt.claim.sub',other_user::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',other_user)::text,true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  IF EXISTS(SELECT 1 FROM public.places WHERE id=loc) OR EXISTS(SELECT 1 FROM public.place_photos WHERE id=ph) THEN RAISE EXCEPTION 'Other user can read pending content'; END IF;
  caught:=false;
  BEGIN
    INSERT INTO public.place_photos(place_id,user_id,storage_path,image_url)
    VALUES(loc,other_user,other_user::text||'/'||loc::text||'/test.jpg','https://example.invalid/rollback.jpg');
  EXCEPTION WHEN insufficient_privilege THEN caught:=true; END;
  IF NOT caught THEN RAISE EXCEPTION 'Unverified user can submit photo to another place'; END IF;
  EXECUTE 'RESET ROLE';

  PERFORM set_config('request.jwt.claim.sub',a::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',a)::text,true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM public.admin_approve_place(loc);
  IF NOT public.admin_moderate_row('place_photos',ph::text,'{"moderation_status":"approved"}') THEN RAISE EXCEPTION 'Admin photo approval failed'; END IF;
  v:=(SELECT is_active FROM public.events WHERE id=ev);
  IF NOT public.admin_moderate_row('events',ev::text,jsonb_build_object('is_active',NOT v)) THEN RAISE EXCEPTION 'Event moderation failed'; END IF;
  IF (SELECT is_active FROM public.events WHERE id=ev)=v THEN RAISE EXCEPTION 'Event status unchanged'; END IF;
  IF NOT public.admin_moderate_row('packages',pk::text,'{"is_active":false}') THEN RAISE EXCEPTION 'Package moderation failed'; END IF;
  EXECUTE 'RESET ROLE';

  PERFORM set_config('request.jwt.claim.sub','',true);
  PERFORM set_config('request.jwt.claims','{"role":"anon"}',true);
  EXECUTE 'SET LOCAL ROLE anon';
  IF NOT EXISTS(SELECT 1 FROM public.places WHERE id=loc) OR NOT EXISTS(SELECT 1 FROM public.place_photos WHERE id=ph) THEN RAISE EXCEPTION 'Approved map content not public'; END IF;
  EXECUTE 'RESET ROLE';
  RAISE EXCEPTION 'MAP_ROLLBACK_OK' USING ERRCODE='P0002';
 EXCEPTION WHEN SQLSTATE 'P0002' THEN
  IF SQLERRM<>'MAP_ROLLBACK_OK' THEN RAISE; END IF;
 END;
END;
$test$;
SELECT 'PASS: location creation, photo queue, rejected unauthorized writes and checkins, approved public visibility and admin toggles; rolled back' result;
