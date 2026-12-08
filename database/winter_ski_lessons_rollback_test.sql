-- All changes are in an explicitly rolled-back subtransaction.
DO $test$
DECLARE h uuid; other_h uuid; g uuid; a jsonb; ski_id uuid; stay_id uuid; pkg uuid; d jsonb;
 l jsonb:='{"discipline":"skiing","format":"individual","audience":"children","level":"beginner","instructor":"QA","qualification":"","days":[1,2,3,4,5,6,7],"start":"09:00","end":"16:00"}';
 t timestamp:=date_trunc('day',now() AT TIME ZONE 'Europe/Belgrade')+interval '14 days 10 hours'; caught boolean;
BEGIN
 IF NOT public.valid_ski_lesson(l) OR public.valid_ski_lesson(l||'{"days":[8]}')
 OR public.valid_ski_lesson(l||'{"end":"07:00"}') OR public.valid_ski_lesson(NULL) THEN RAISE EXCEPTION 'Invalid metadata validation'; END IF;
 IF public.normalize_outdoor_activity('Časove skijanja za decu')<>'skiing' OR public.normalize_outdoor_activity('Snowboard časovi')<>'snowboarding' OR public.normalize_outdoor_activity('Planinarenje')<>'hiking' THEN RAISE EXCEPTION 'Activity normalization'; END IF;
 IF NOT public.winter_offer_matches('service','Ski časovi','','',l,'skiing') OR public.winter_offer_matches('service','Ski časovi','','',l,'snowboarding') OR public.winter_offer_matches('service','Prevoz / transfer','','',NULL,'skiing') THEN RAISE EXCEPTION 'Matching incorrect'; END IF;
 IF NOT public.winter_offer_preferences('service','Ski časovi','','',l,'skiing','Časovi skijanja · Individualni · Deca · Početnici') OR public.winter_offer_preferences('service','Ski časovi','','',l,'skiing','Časovi skijanja · Grupni · Odrasli') THEN RAISE EXCEPTION 'Structured preference matching failed'; END IF;
 IF has_function_privilege('anon','public.create_ski_trip_demands(text,text,date,date,integer,numeric,text,boolean,text,integer,numeric)','EXECUTE') THEN RAISE EXCEPTION 'Anonymous submission allowed'; END IF;
 SELECT id INTO h FROM public.profiles WHERE role='host' AND account_status='active' AND is_admin AND private.is_profile_complete(id) LIMIT 1;
 SELECT id INTO other_h FROM public.profiles WHERE role='host' AND account_status='active' AND onboarding_required IS NOT TRUE AND id<>h LIMIT 1;
 SELECT id INTO g FROM public.profiles WHERE role='user' AND account_status='active' AND private.is_profile_complete(id) LIMIT 1;
 IF h IS NULL OR g IS NULL OR other_h IS NULL THEN RAISE EXCEPTION 'Test participants unavailable'; END IF;
 BEGIN
  PERFORM set_config('request.jwt.claim.sub',h::text,true);
  PERFORM public.accept_my_legal_terms(true,true,true,true);
  PERFORM public.accept_host_commercial_terms('2026-12-07-v1');
  PERFORM public.save_my_host_billing('{"legal_name":"QA only","country":"RS","address":"QA only","tax_id":"QA"}');
  INSERT INTO public.host_offers(id,host_id,title,category,location,offer_type,price_from,currency,pricing_unit,booking_capacity,capacity_mode,min_booking_minutes,max_booking_minutes,is_active,ski_lesson)
  OVERRIDING SYSTEM VALUE VALUES(-987654351,h,'QA ski','Ski časovi','QA winter location','service',1500,'RSD','per_hour',1,'shared',60,60,true,l);
  INSERT INTO public.host_offers(id,host_id,title,category,location,offer_type,price_from,currency,pricing_unit,booking_capacity,is_active)
  OVERRIDING SYSTEM VALUE VALUES(-987654352,other_h,'QA transfer','Prevoz / transfer','QA winter location','service',1000,'RSD','fixed',1,true);
  SELECT id INTO pkg FROM public.packages WHERE offer_id=-987654351 AND offer_variant_id IS NULL;
  IF pkg IS NULL THEN RAISE EXCEPTION 'Missing synchronized ski package'; END IF;
  PERFORM set_config('request.jwt.claim.sub',g::text,true);
  PERFORM public.accept_my_legal_terms(true,true,false,false);
  a:=public.create_ski_trip_demands('Časovi skijanja · Individualni · Deca','QA winter location',t::date,t::date+3,1,1500,'RSD',NULL,NULL,3,5000);
  ski_id:=(a->>'intent_id')::uuid;stay_id:=(a->>'stay_intent_id')::uuid;
  IF ski_id=stay_id OR NOT EXISTS(SELECT 1 FROM public.adventure_intents WHERE id=ski_id AND intent_type='service' AND people_count=1 AND budget_per_person=1500) OR NOT EXISTS(SELECT 1 FROM public.adventure_intents WHERE id=stay_id AND intent_type='accommodation' AND people_count=3 AND budget_per_person=5000) THEN RAISE EXCEPTION 'Separate requests incorrect'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.notifications WHERE adventure_intent_id=ski_id AND user_id=h) OR EXISTS(SELECT 1 FROM public.notifications WHERE adventure_intent_id=ski_id AND user_id=other_h) THEN RAISE EXCEPTION 'Ski notification targeted incorrectly: %',a; END IF;
  FOR caught IN SELECT false LOOP
    BEGIN
      PERFORM public.preview_resource_booking(pkg,1,1,t+interval '8 hours',t+interval '9 hours');
    EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE '%ski časova%' THEN caught:=true; ELSE RAISE; END IF; END;
    IF NOT caught THEN RAISE EXCEPTION 'Outside schedule preview passed'; END IF;
  END LOOP;
  caught:=false;
  BEGIN PERFORM public.preview_resource_booking(pkg,2,1,t,t+interval '1 hour');
  EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE '%ski časova%' THEN caught:=true; ELSE RAISE; END IF; END;
  IF NOT caught THEN RAISE EXCEPTION 'Individual lesson accepted two guests'; END IF;
  d:=public.preview_resource_booking(pkg,1,1,t,t+interval '1 hour');
  IF NOT (d->>'can_book')::boolean OR (d->>'total')::numeric<>1500 THEN RAISE EXCEPTION 'Valid lesson quote failed: %',d; END IF;
  caught:=false;
  BEGIN PERFORM public.create_resource_booking(pkg,'QA','Only','qa@example.invalid',1,1,(t+interval '8 hours') AT TIME ZONE 'Europe/Belgrade',(t+interval '9 hours') AT TIME ZONE 'Europe/Belgrade',NULL);
  EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE '%ski časova%' THEN caught:=true; ELSE RAISE; END IF; END;
  IF NOT caught THEN RAISE EXCEPTION 'Direct booking outside schedule passed'; END IF;
  PERFORM set_config('request.jwt.claim.sub',h::text,true);
  d:=public.get_ranked_marketplace_demands(100,0);
  IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(d) x WHERE x->>'id'=ski_id::text AND (x->>'match_score')::int=100) THEN RAISE EXCEPTION 'Ranking not updated'; END IF;
  RAISE SQLSTATE 'PT999' USING MESSAGE='MO_SKI_ROLLBACK';
 EXCEPTION WHEN SQLSTATE 'PT999' THEN IF SQLERRM<>'MO_SKI_ROLLBACK' THEN RAISE; END IF;
 END;
 IF EXISTS(SELECT 1 FROM public.host_offers WHERE id IN (-987654351,-987654352)) OR EXISTS(SELECT 1 FROM public.adventure_intents WHERE id IN (ski_id,stay_id)) THEN RAISE EXCEPTION 'Rollback failed'; END IF;
END $test$;
SELECT 'PASS: ski fields, notifications, split requests, ranking, price, schedule and rollback' AS result;
