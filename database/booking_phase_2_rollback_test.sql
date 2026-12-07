-- Safe smoke test: fixture changes, consent, requests and notifications all roll back.
DO $test$
DECLARE h uuid; g uuid; pkg uuid; t timestamptz; d jsonb; b jsonb; caught boolean;
 initial_bookings bigint; initial_notifications bigint; initial_consents bigint;
BEGIN
 SELECT count(*) INTO initial_bookings FROM public.bookings;
 SELECT count(*) INTO initial_notifications FROM public.notifications;
 SELECT count(*) INTO initial_consents FROM private.host_commercial_acceptances;
 SELECT id INTO h FROM public.profiles WHERE role='host' AND account_status='active' AND is_admin AND private.is_profile_complete(id) LIMIT 1;
 SELECT id INTO g FROM public.profiles WHERE role='user' AND account_status='active' AND private.is_profile_complete(id) AND is_admin IS NOT TRUE LIMIT 1;
 IF h IS NULL OR g IS NULL THEN RAISE EXCEPTION 'Complete test participants required.'; END IF;
 IF has_function_privilege('anon','public.create_confirmed_booking(uuid,text,text,text,integer,integer,timestamptz,timestamptz,numeric,text,text)','EXECUTE')
 OR has_function_privilege('anon','public.admin_host_booking_readiness()','EXECUTE')
 OR has_function_privilege('authenticated','private.host_booking_listing_status(uuid)','EXECUTE') THEN RAISE EXCEPTION 'Unexpected RPC privileges'; END IF;
 BEGIN
   PERFORM set_config('request.jwt.claim.sub',g::text,true);
   caught:=false;
   BEGIN PERFORM public.admin_host_booking_readiness(); EXCEPTION WHEN OTHERS THEN caught:=true; END;
   IF NOT caught THEN RAISE EXCEPTION 'Guest read admin readiness'; END IF;
   caught:=false;
   BEGIN PERFORM public.get_my_host_booking_setup(); EXCEPTION WHEN OTHERS THEN caught:=true; END;
   IF NOT caught THEN RAISE EXCEPTION 'Guest read host setup'; END IF;
   PERFORM set_config('request.jwt.claim.sub',h::text,true);
   PERFORM public.accept_my_legal_terms(true,true,true,true);
   PERFORM public.accept_host_commercial_terms('2026-12-07-v1');
   INSERT INTO public.events(id,host_id,title,price,currency,capacity,min_participants,booking_mode,duration_minutes,is_active,status)
   OVERRIDING SYSTEM VALUE VALUES(-987654340,h,'ROLLBACK TEST ONLY',100,'EUR',3,1,'on_request',NULL,true,'active');
   d:=public.get_my_host_booking_setup();
   IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(d->'listings') x WHERE (x->>'resource_id')::bigint=-987654340 AND x->>'issue'='duration' AND NOT(x->>'bookable')::boolean)
     THEN RAISE EXCEPTION 'Missing duration not reported: %',d; END IF;
   IF EXISTS(SELECT 1 FROM public.get_event_booking_details(-987654340) WHERE booking_enabled) THEN RAISE EXCEPTION 'Missing duration accepted'; END IF;
   UPDATE public.events SET duration_minutes=60 WHERE id=-987654340;
   SELECT package_id INTO pkg FROM public.get_event_booking_details(-987654340) WHERE booking_enabled;
   IF pkg IS NULL THEN RAISE EXCEPTION 'Valid event remains disabled'; END IF;
   IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(public.admin_host_booking_readiness()) x WHERE (x->>'host_id')::uuid=h AND (x->>'ready')::boolean) THEN RAISE EXCEPTION 'Admin readiness not aligned'; END IF;
   PERFORM set_config('request.jwt.claim.sub',g::text,true);
   PERFORM public.accept_my_legal_terms(true,true,false,false);
   t:=date_trunc('minute',now())+interval '3 days';
   IF NOT EXISTS(SELECT 1 FROM public.get_event_booking_availability(-987654340,t) WHERE available_capacity=3 AND scheduled_end_at=t+interval '1 hour') THEN RAISE EXCEPTION 'Availability mismatch'; END IF;
   caught:=false;
   BEGIN
     PERFORM public.create_confirmed_booking(pkg,'Test','Only','test@example.invalid',2,1,t,t+interval '1 hour',199,'EUR',NULL);
   EXCEPTION WHEN SQLSTATE 'PT409' THEN caught:=true; END;
   IF NOT caught OR EXISTS(SELECT 1 FROM public.bookings WHERE package_id=pkg) THEN RAISE EXCEPTION 'Stale price booked'; END IF;
   caught:=false;
   BEGIN
     PERFORM public.create_confirmed_booking(pkg,'Test','Only','test@example.invalid',2,1,t,t+interval '2 hours',200,'EUR',NULL);
   EXCEPTION WHEN SQLSTATE 'PT409' THEN caught:=true; END;
   IF NOT caught OR EXISTS(SELECT 1 FROM public.bookings WHERE package_id=pkg) THEN RAISE EXCEPTION 'Stale duration booked'; END IF;
   b:=public.create_confirmed_booking(pkg,'Test','Only','test@example.invalid',2,1,t,t+interval '1 hour',200,'EUR',NULL);
   IF b->>'status'<>'pending' OR (b->>'total_amount')::numeric<>200 OR b->>'currency'<>'EUR' THEN RAISE EXCEPTION 'Booking snapshot mismatch: %',b; END IF;
   IF NOT EXISTS(SELECT 1 FROM public.get_event_booking_availability(-987654340,t) WHERE available_capacity=1) THEN RAISE EXCEPTION 'Reserved capacity not deducted'; END IF;
   IF (b ? 'email') OR (b ? 'phone') THEN RAISE EXCEPTION 'Unexpected private fields'; END IF;
   caught:=false;
   BEGIN PERFORM public.create_confirmed_booking(pkg,'Test','Only','test@example.invalid',2,1,t,t+interval '1 hour',200,'EUR',NULL); EXCEPTION WHEN OTHERS THEN caught:=true; END;
   IF NOT caught THEN RAISE EXCEPTION 'Duplicate accepted'; END IF;
   RAISE SQLSTATE 'PT999' USING MESSAGE='MO_PHASE2_ROLLBACK';
 EXCEPTION WHEN SQLSTATE 'PT999' THEN IF SQLERRM<>'MO_PHASE2_ROLLBACK' THEN RAISE; END IF;
 END;
 IF EXISTS(SELECT 1 FROM public.events WHERE id=-987654340) OR (SELECT count(*) FROM public.bookings)<>initial_bookings OR (SELECT count(*) FROM public.notifications)<>initial_notifications OR (SELECT count(*) FROM private.host_commercial_acceptances)<>initial_consents THEN RAISE EXCEPTION 'Test did not rollback'; END IF;
END;
$test$;
SELECT 'PASS: host readiness, admin authorization, missing duration, quote price and duration mismatch, rollback, capacity and duplication' AS result;
