-- Test the full late-supply and immediate-demand paths, then undo every fixture.
DO $test$
DECLARE g uuid; h uuid; other_h uuid; a uuid; b uuid; c uuid; d uuid; e uuid; mixed uuid; q jsonb; blocked boolean;
 l jsonb:='{"discipline":"skiing","format":"both","audience":"children","level":"all","instructor":"QA","qualification":"","days":[],"start":"","end":""}';
 place text:='QA Mount Matching';
BEGIN
 SELECT id INTO g FROM public.profiles WHERE role='user' AND account_status='active' AND onboarding_required IS NOT TRUE AND is_admin IS NOT TRUE LIMIT 1;
 SELECT id INTO h FROM public.profiles WHERE role='host' AND account_status='active' AND onboarding_required IS NOT TRUE AND is_admin LIMIT 1;
 SELECT id INTO other_h FROM public.profiles WHERE role='host' AND account_status='active' AND onboarding_required IS NOT TRUE AND id<>h LIMIT 1;
 IF g IS NULL OR h IS NULL OR other_h IS NULL THEN RAISE EXCEPTION 'Test participants unavailable'; END IF;
 IF has_function_privilege('anon','public.admin_marketplace_redispatch(uuid)','EXECUTE') OR has_function_privilege('authenticated','private.marketplace_notify_intent(uuid,uuid)','EXECUTE') THEN RAISE EXCEPTION 'Unexpected dispatch privileges'; END IF;
 IF NOT public.marketplace_location_matches('Divcibare','Divčibare, Srbija',NULL,NULL) OR public.marketplace_location_matches('Divčibare','Tara','Divčibare',NULL) THEN RAISE EXCEPTION 'Location checks failed'; END IF;
 BEGIN
 PERFORM set_config('request.jwt.claim.sub',g::text,true);
 q:=public.create_manual_outdoor_demand('accommodation',NULL,place,current_date+20,current_date+21,3,40,'EUR'); a:=(q->>'intent_id')::uuid;
 q:=public.create_manual_outdoor_demand('service','Potrebno fotografisanje i video',place,current_date+20,current_date+21,3,40,'EUR'); b:=(q->>'intent_id')::uuid;
 q:=public.create_manual_outdoor_demand('rental','Dva MTB bicikla',place,current_date+20,current_date+21,2,40,'EUR'); c:=(q->>'intent_id')::uuid;
 q:=public.create_manual_outdoor_demand('adventure','QA unique trail matching',place,current_date+20,current_date+21,2,40,'EUR'); d:=(q->>'intent_id')::uuid;
 q:=public.create_manual_outdoor_demand('mixed','Časove skijanja za decu i smestaj',place,current_date+20,current_date+21,2,40,'EUR'); mixed:=(q->>'intent_id')::uuid;
 blocked:=false;
 BEGIN PERFORM public.admin_marketplace_redispatch(mixed); EXCEPTION WHEN insufficient_privilege THEN blocked:=true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Non-admin dispatch allowed'; END IF;
 IF EXISTS(SELECT 1 FROM public.notifications WHERE adventure_intent_id IN (a,b,c,d,mixed)) THEN RAISE EXCEPTION 'Unrelated host notified before suitable listing'; END IF;

 PERFORM set_config('request.jwt.claim.sub',h::text,true);
 INSERT INTO public.host_offers(id,host_id,title,category,location,offer_type,price_from,currency,pricing_unit,booking_capacity,is_active,ski_lesson)
 OVERRIDING SYSTEM VALUE VALUES(-987654371,h,'QA ski','Ski časovi',place,'service',1500,'RSD','per_hour',1,true,l);
 IF NOT EXISTS(SELECT 1 FROM public.notifications WHERE adventure_intent_id=mixed AND user_id=h AND type='mixed_demand') THEN RAISE EXCEPTION 'Legacy combined ski request was not activated'; END IF;
 INSERT INTO public.host_accommodations(id,host_id,title,type,location,description,max_guests,price_per_night,currency,booking_capacity,is_active)
 OVERRIDING SYSTEM VALUE VALUES(-987654372,h,'QA stay','Apartman',place,'QA',4,50,'EUR',1,true);
 INSERT INTO public.host_offers(id,host_id,title,category,location,offer_type,price_from,currency,pricing_unit,booking_capacity,is_active)
 OVERRIDING SYSTEM VALUE VALUES(-987654373,h,'QA photographer','Fotografija / video',place,'service',1500,'RSD','fixed',1,true),(-987654374,h,'QA MTB','Bicikli / e-bike',place,'rental',1000,'RSD','per_day',3,true);
 INSERT INTO public.events(id,host_id,title,description,location,activities,price,currency,capacity,min_participants,booking_mode,duration_minutes,is_active,status)
 OVERRIDING SYSTEM VALUE VALUES(-987654375,h,'QA trek','QA',place,ARRAY['QA unique trail matching'],30,'EUR',4,1,'on_request',60,true,'active');
 IF (SELECT count(*) FROM public.notifications WHERE user_id=h AND adventure_intent_id IN(a,b,c,d,mixed))<>5 THEN RAISE EXCEPTION 'Late supply matching failed'; END IF;
 INSERT INTO public.host_offers(id,host_id,title,category,location,offer_type,price_from,currency,pricing_unit,booking_capacity,is_active)
 OVERRIDING SYSTEM VALUE VALUES(-987654376,other_h,'QA transfer','Prevoz / transfer',place,'service',1000,'RSD','fixed',1,true),(-987654377,other_h,'QA MTB elsewhere','Bicikli / e-bike','QA Elsewhere','rental',1000,'RSD','per_day',1,true);
 IF EXISTS(SELECT 1 FROM public.notifications WHERE user_id=other_h AND adventure_intent_id IN(b,c,mixed)) THEN RAISE EXCEPTION 'Wrong type/location was notified'; END IF;
 UPDATE public.host_offers SET title=title WHERE id=-987654371;
 q:=public.admin_marketplace_redispatch(mixed);
 IF (q->>'eligible_hosts')::int<>1 OR (q->>'new_notifications')::int<>0 OR (SELECT count(*) FROM public.notifications WHERE adventure_intent_id=mixed AND user_id=h AND type='mixed_demand')<>1 THEN RAISE EXCEPTION 'Duplicate notification or bad rescan: %',q; END IF;
 q:=public.get_ranked_marketplace_demands(100,0);
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(q) x WHERE x->>'id'=mixed::text AND (x->>'match_score')::int=100) THEN RAISE EXCEPTION 'Matching feed inconsistent'; END IF;
 PERFORM set_config('request.jwt.claim.sub',g::text,true);
 q:=public.create_manual_outdoor_demand('rental','MTB bicikl',place,current_date+20,current_date+21,2,40,'EUR'); e:=(q->>'intent_id')::uuid;
 IF (q->>'hosts_notified')::int<>1 OR NOT EXISTS(SELECT 1 FROM public.notifications WHERE adventure_intent_id=e AND user_id=h) OR EXISTS(SELECT 1 FROM public.notifications WHERE adventure_intent_id=e AND user_id=other_h) THEN RAISE EXCEPTION 'New request matching inconsistent'; END IF;
 RAISE SQLSTATE 'PT999' USING MESSAGE='MO_SUPPLY_ROLLBACK';
 EXCEPTION WHEN SQLSTATE 'PT999' THEN IF SQLERRM<>'MO_SUPPLY_ROLLBACK' THEN RAISE; END IF; END;
 IF EXISTS(SELECT 1 FROM public.adventure_intents WHERE id IN(a,b,c,d,e,mixed)) OR EXISTS(SELECT 1 FROM public.host_offers WHERE id IN(-987654371,-987654373,-987654374,-987654376,-987654377)) THEN RAISE EXCEPTION 'Fixture rollback failed'; END IF;
END $test$;
SELECT 'PASS: all five demand types, initial and late supply, native location spelling, category filtering, admin recheck, ranking, duplicate prevention, permissions and rollback' AS result;
