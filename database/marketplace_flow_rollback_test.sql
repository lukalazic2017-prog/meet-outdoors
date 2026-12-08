-- Rollback-only production smoke test. All synthetic requests and notices are discarded.
BEGIN;
DO $test$
DECLARE
 u uuid; h1 uuid; h2 uuid; category text; r jsonb; main_id uuid; service_id uuid; mixed_id uuid;
 o1 uuid; o2 uuid; so uuid; event_owner uuid; ev bigint; eo uuid; rev int; n int; d jsonb;
BEGIN
 SELECT id INTO u FROM public.profiles WHERE role='user' AND account_status='active' AND onboarding_required IS NOT TRUE LIMIT 1;
 SELECT id INTO h1 FROM public.profiles WHERE role='host' AND account_status='active' AND onboarding_required IS NOT TRUE LIMIT 1;
 SELECT id INTO h2 FROM public.profiles WHERE role='host' AND account_status='active' AND onboarding_required IS NOT TRUE AND id<>h1 LIMIT 1;
 IF u IS NULL OR h1 IS NULL OR h2 IS NULL THEN RAISE EXCEPTION 'Test needs one active traveler and two hosts';END IF;
 PERFORM set_config('request.jwt.claim.sub',u::text,true);
 FOREACH category IN ARRAY ARRAY['adventure','accommodation','service','rental','mixed'] LOOP
   r:=public.create_manual_outdoor_demand(category,CASE WHEN category='accommodation' THEN NULL ELSE 'QA Marketplace · rollback test' END,'Tara',CURRENT_DATE+10,CURRENT_DATE+11,4,25.50,'EUR',NULL,NULL,'QA test: kontakt qa@example.invalid');
   IF r->>'success'<>'true' THEN RAISE EXCEPTION 'Creation failed for %',category;END IF;
   IF NOT EXISTS(SELECT 1 FROM public.adventure_intents WHERE id=(r->>'intent_id')::uuid AND intent_type=category AND user_id=u AND status='open' AND budget_per_person=25.50 AND people_count=4) THEN RAISE EXCEPTION 'Wrong stored demand';END IF;
   SELECT count(*) INTO n FROM public.notifications WHERE adventure_intent_id=(r->>'intent_id')::uuid;
   IF n<>(r->>'hosts_notified')::int THEN RAISE EXCEPTION 'Notice count mismatch';END IF;
   IF category='adventure' THEN main_id:=(r->>'intent_id')::uuid; ELSIF category='service' THEN service_id:=(r->>'intent_id')::uuid; ELSIF category='mixed' THEN mixed_id:=(r->>'intent_id')::uuid; END IF;
 END LOOP;
 BEGIN PERFORM public.create_adventure_offer(main_id,'QA unauthorized',10,'EUR',NULL); RAISE EXCEPTION 'Non-host offered' USING ERRCODE='P0002'; EXCEPTION WHEN raise_exception THEN NULL; END;
 PERFORM set_config('request.jwt.claim.sub',h1::text,true);
 d:=public.get_host_marketplace_detail(main_id);
 IF d->>'request_notes' LIKE '%example.invalid%' OR d->'request_notes' IS NULL THEN RAISE EXCEPTION 'Note privacy failed';END IF;
 r:=public.create_adventure_offer(main_id,'QA offer',23.75,'EUR',NULL); o1:=(r->>'response_id')::uuid;
 IF r->>'success'<>'true' OR NOT EXISTS(SELECT 1 FROM public.notifications WHERE adventure_intent_id=main_id AND user_id=u AND type='adventure_offer') THEN RAISE EXCEPTION 'Offer/notice missing';END IF;
 BEGIN PERFORM public.create_adventure_offer(main_id,'QA duplicate',24,'EUR',NULL); RAISE EXCEPTION 'Duplicate allowed' USING ERRCODE='P0002'; EXCEPTION WHEN raise_exception THEN NULL; END;
 PERFORM set_config('request.jwt.claim.sub',h2::text,true);
 r:=public.create_adventure_offer(main_id,'QA offer 2',27,'EUR',NULL); o2:=(r->>'response_id')::uuid;
 PERFORM set_config('request.jwt.claim.sub',u::text,true);
 SELECT revision INTO rev FROM public.adventure_intents WHERE id=main_id;
 r:=public.manage_adventure_demand(main_id,'edit','QA Marketplace edited','Tara',CURRENT_DATE+12,CURRENT_DATE+13,3,30,'EUR',NULL,NULL,'Početnici, potrebna pomoć.','adventure');
 IF (r->>'offers_invalidated')::int<>2 OR NOT EXISTS(SELECT 1 FROM public.adventure_intents WHERE id=main_id AND revision=rev+1) THEN RAISE EXCEPTION 'Revision invalidation failed';END IF;
 BEGIN PERFORM public.respond_to_adventure_offer(o1,'accept','123456'); RAISE EXCEPTION 'Old offer accepted' USING ERRCODE='P0002'; EXCEPTION WHEN raise_exception THEN NULL; END;
 PERFORM set_config('request.jwt.claim.sub',h1::text,true);
 IF public.get_host_marketplace_detail(main_id)->>'request_notes'<>'Početnici, potrebna pomoć.' THEN RAISE EXCEPTION 'Legitimate note missing';END IF;
 r:=public.create_adventure_offer(main_id,'QA renewed',22.50,'EUR',NULL);
 IF (r->>'response_id')::uuid<>o1 THEN RAISE EXCEPTION 'Resubmit created duplicate'; END IF;
 r:=public.manage_adventure_offer(o1,'edit','QA adjusted',21.25,'EUR',NULL);
 IF NOT EXISTS(SELECT 1 FROM public.adventure_intent_responses WHERE id=o1 AND proposed_price=21.25 AND status='pending') THEN RAISE EXCEPTION 'Offer edit failed'; END IF;
 r:=public.manage_adventure_offer(o1,'withdraw');
 IF r->>'status'<>'withdrawn' THEN RAISE EXCEPTION 'Withdraw failed';END IF;
 r:=public.create_adventure_offer(main_id,'QA re-sent',21.25,'EUR',NULL);
 r:=public.create_adventure_offer(service_id,'QA service',12,'EUR',NULL); so:=(r->>'response_id')::uuid;
 PERFORM set_config('request.jwt.claim.sub',h2::text,true);
 r:=public.create_adventure_offer(main_id,'QA renewed 2',25,'EUR',NULL);
 BEGIN PERFORM public.respond_to_adventure_offer(o1,'accept','123456'); RAISE EXCEPTION 'Non-owner accepted' USING ERRCODE='P0002'; EXCEPTION WHEN raise_exception THEN NULL; END;
 PERFORM set_config('request.jwt.claim.sub',u::text,true);
 BEGIN PERFORM public.respond_to_adventure_offer(o1,'accept','abcdef'); RAISE EXCEPTION 'Invalid phone accepted' USING ERRCODE='P0002'; EXCEPTION WHEN raise_exception THEN NULL; END;
 r:=public.respond_to_adventure_offer(o1,'accept','123456');
 IF r->>'status'<>'accepted' OR NOT EXISTS(SELECT 1 FROM public.adventure_intents WHERE id=main_id AND status='matched') OR NOT EXISTS(SELECT 1 FROM public.adventure_intent_responses WHERE id=o2 AND status='rejected' AND accepted_contact_phone IS NULL) THEN RAISE EXCEPTION 'Acceptance state mismatch'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.notifications WHERE adventure_intent_id=main_id AND user_id=h1 AND type='adventure_offer_accepted') OR NOT EXISTS(SELECT 1 FROM public.notifications WHERE adventure_intent_id=main_id AND user_id=h2 AND title='Ponuda nije izabrana') THEN RAISE EXCEPTION 'Final decision notices missing';END IF;
 r:=public.manage_adventure_demand(service_id,'close');
 IF NOT EXISTS(SELECT 1 FROM public.notifications WHERE adventure_intent_id=service_id AND user_id=h1 AND title='Potražnja je zatvorena') OR NOT EXISTS(SELECT 1 FROM public.adventure_intent_responses WHERE id=so AND status='rejected') THEN RAISE EXCEPTION 'Close notice/status missing'; END IF;
 SELECT e.id,e.host_id INTO ev,event_owner FROM public.events e JOIN public.profiles p ON p.id=e.host_id WHERE e.is_active IS TRUE AND p.role='host' AND p.account_status='active' AND p.onboarding_required IS NOT TRUE LIMIT 1;
 IF ev IS NOT NULL THEN
   PERFORM set_config('request.jwt.claim.sub',event_owner::text,true);
   r:=public.create_adventure_event_offer(mixed_id,ev,NULL,NULL,'EUR'); eo:=(r->>'response_id')::uuid;
   IF NOT EXISTS(SELECT 1 FROM public.adventure_intent_responses WHERE id=eo AND event_id=ev AND package_id IS NULL) THEN RAISE EXCEPTION 'Event linking failed';END IF;
   r:=public.manage_adventure_event_offer(eo,ev,'QA updated event',20,'EUR');
   r:=public.manage_adventure_offer(eo,'edit','QA standalone',20,'EUR',NULL);
   IF NOT EXISTS(SELECT 1 FROM public.adventure_intent_responses WHERE id=eo AND event_id IS NULL AND package_id IS NULL) THEN RAISE EXCEPTION 'Old linked event not cleared';END IF;
 END IF;
END $test$;
SELECT 'passed: 5 request types, notices, revisions, price, authorization, edit, withdraw, re-send, accept and close' AS result;
ROLLBACK;
