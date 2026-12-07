DO $test$
DECLARE u uuid; h uuid; e bigint; pk uuid; ph uuid; blocked boolean; n integer; before_n integer; n0 integer;
BEGIN
 SELECT p.id,ev.host_id,ev.id INTO u,h,e
 FROM public.profiles p CROSS JOIN public.events ev
 WHERE p.role='user' AND NOT p.is_admin AND p.account_status='active' AND ev.is_active AND ev.host_id<>p.id
 AND NOT EXISTS(SELECT 1 FROM public.notifications WHERE from_user_id=p.id AND created_at>now()-interval '1 hour')
 LIMIT 1;
 IF u IS NULL OR h IS NULL OR e IS NULL THEN RAISE EXCEPTION 'Notification test fixtures missing'; END IF;
 SELECT count(*) INTO before_n FROM public.notifications;
 BEGIN
  INSERT INTO public.events(id,host_id,title,price,currency,capacity,min_participants,booking_mode,duration_minutes,is_active,status)
  OVERRIDING SYSTEM VALUE VALUES(-987654320,h,'ROLLBACK NOTIFICATION TEST ONLY',100,'EUR',3,1,'on_request',60,true,'active');
  SELECT id,host_id INTO pk,ph FROM public.packages WHERE event_id=-987654320;
  IF pk IS NULL THEN RAISE EXCEPTION 'Package fixture missing'; END IF;
  UPDATE public.packages SET is_active=true WHERE id=pk;
  PERFORM set_config('request.jwt.claim.sub',u::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',u)::text,true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  blocked:=false;
  BEGIN
    INSERT INTO public.notifications(user_id,from_user_id,type,title,message) VALUES(h,u,'host_invoice_issued','Fake','Fake');
  EXCEPTION WHEN insufficient_privilege THEN blocked:=true; END;
  IF NOT blocked THEN RAISE EXCEPTION 'Fake system notification allowed'; END IF;
  INSERT INTO public.event_comments(event_id,user_id,body) VALUES(e,u,'ROLLBACK TEST ONLY'),(e,u,'ROLLBACK TEST ONLY');
  INSERT INTO public.package_comments(package_id,user_id,body) VALUES(pk,u,'ROLLBACK TEST ONLY');
  INSERT INTO public.package_interested(package_id,user_id) VALUES(pk,u);
  EXECUTE 'RESET ROLE';
  IF (SELECT count(*) FROM public.notifications)<>before_n+3 THEN RAISE EXCEPTION 'Community notification missing or duplicate'; END IF;
  IF (SELECT count(*) FROM public.notifications WHERE user_id=h AND from_user_id=u AND event_id=e AND type='event_comment')<>1 THEN RAISE EXCEPTION 'Event dedupe failed'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.notifications WHERE user_id=ph AND from_user_id=u AND package_id=pk AND type='package_comment') OR
     NOT EXISTS(SELECT 1 FROM public.notifications WHERE user_id=ph AND from_user_id=u AND package_id=pk AND type='package_interested') THEN RAISE EXCEPTION 'Package notification wrong recipient'; END IF;
  RAISE EXCEPTION 'COMMUNITY_ROLLBACK_OK' USING ERRCODE='P0002';
 EXCEPTION WHEN SQLSTATE 'P0002' THEN
  IF SQLERRM<>'COMMUNITY_ROLLBACK_OK' THEN RAISE; END IF;
 END;
END;
$test$;
SELECT 'PASS: event-backed notifications, anti-spoof, deduplication (all test writes rolled back)' result;
