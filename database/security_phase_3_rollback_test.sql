-- Isolated synthetic users and listings. The nested block always rolls back.
DO $test$
DECLARE
 h uuid := gen_random_uuid(); u uuid := gen_random_uuid();
 aid bigint; uid bigint; oid bigint; vid bigint; eid bigint; pid uuid;
 changed integer;
BEGIN
  BEGIN
    INSERT INTO auth.users (id,aud,role,email,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
      VALUES (h,'authenticated','authenticated',h::text||'@example.invalid',now(),'{"provider":"email","providers":["email"]}','{"role":"host","full_name":"QA security host"}',now(),now()),
      (u,'authenticated','authenticated',u::text||'@example.invalid',now(),'{"provider":"email","providers":["email"]}','{"role":"user","full_name":"QA security user"}',now(),now());
    UPDATE public.profiles SET account_status='active',onboarding_required=false WHERE id IN (h,u);
    INSERT INTO public.events (host_id,title,is_active) VALUES (h,'QA security event',true) RETURNING id INTO eid;
    INSERT INTO public.packages (host_id,title,is_active) VALUES (h,'QA security package',true) RETURNING id INTO pid;
    INSERT INTO public.host_accommodations (host_id,title,type,location,description,is_active,price_on_request,max_guests,currency)
      VALUES (h,'QA security stay','Apartman','QA isolated','Isolated rollback test',true,true,2,'EUR') RETURNING id INTO aid;
    INSERT INTO public.accommodation_units (accommodation_id,host_id,title,is_active,price_on_request,max_guests,currency)
      VALUES (aid,h,'QA security unit',true,true,2,'EUR') RETURNING id INTO uid;
    INSERT INTO public.host_offers (host_id,title,category,is_active,price_on_request,offer_type,max_people,currency)
      VALUES (h,'QA security service','QA',true,true,'service',2,'EUR') RETURNING id INTO oid;
    INSERT INTO public.host_offer_variants (offer_id,host_id,title,is_active,price_on_request,currency)
      VALUES (oid,h,'QA security variant',true,true,'EUR') RETURNING id INTO vid;
    PERFORM set_config('request.jwt.claim.sub','',true);
    PERFORM set_config('request.jwt.claims','{"role":"anon"}',true);
    EXECUTE 'SET LOCAL ROLE anon';
    IF NOT EXISTS (SELECT 1 FROM public.events WHERE id = eid) THEN RAISE EXCEPTION 'FAIL: guest active visibility events'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.packages WHERE id = pid) THEN RAISE EXCEPTION 'FAIL: guest active visibility packages'; END IF;
    IF public.get_package_remaining_capacity(pid) < 1 THEN RAISE EXCEPTION 'FAIL: published package availability hidden'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.host_accommodations WHERE id = aid) THEN RAISE EXCEPTION 'FAIL: guest active visibility host_accommodations'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.accommodation_units WHERE id = uid) THEN RAISE EXCEPTION 'FAIL: guest active visibility accommodation_units'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.host_offers WHERE id = oid) THEN RAISE EXCEPTION 'FAIL: guest active visibility host_offers'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.host_offer_variants WHERE id = vid) THEN RAISE EXCEPTION 'FAIL: guest active visibility host_offer_variants'; END IF;
    BEGIN
      INSERT INTO public.host_accommodation_inquiries(accommodation_id,host_id,user_id,full_name,phone,status) VALUES (aid,h,u,'QA','000','new');
      RAISE EXCEPTION 'FAIL: guest forged user';
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;
    BEGIN
      INSERT INTO public.host_offer_inquiries(offer_id,host_id,full_name,phone,status) VALUES (oid,h,'QA','000','closed');
      RAISE EXCEPTION 'FAIL: guest forged inquiry status';
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;
    INSERT INTO public.host_accommodation_inquiries(accommodation_id,host_id,full_name,phone) VALUES (aid,h,'QA','000');
    INSERT INTO public.host_offer_inquiries(offer_id,host_id,full_name,phone) VALUES (oid,h,'QA','000');
    EXECUTE 'RESET ROLE';
    PERFORM set_config('request.jwt.claim.sub',u::text,true);
    PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',u,'role','authenticated')::text,true);
    EXECUTE 'SET LOCAL ROLE authenticated';
    IF private.current_user_is_host() THEN RAISE EXCEPTION 'FAIL: ordinary user recognized as host'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.events WHERE id = eid) THEN RAISE EXCEPTION 'FAIL: normal user active visibility events'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.packages WHERE id = pid) THEN RAISE EXCEPTION 'FAIL: normal user active visibility packages'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.host_accommodations WHERE id = aid) THEN RAISE EXCEPTION 'FAIL: normal user active visibility host_accommodations'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.accommodation_units WHERE id = uid) THEN RAISE EXCEPTION 'FAIL: normal user active visibility accommodation_units'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.host_offers WHERE id = oid) THEN RAISE EXCEPTION 'FAIL: normal user active visibility host_offers'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.host_offer_variants WHERE id = vid) THEN RAISE EXCEPTION 'FAIL: normal user active visibility host_offer_variants'; END IF;
    BEGIN
      INSERT INTO public.host_accommodation_inquiries(accommodation_id,host_id,user_id,full_name,phone) VALUES (aid,h,h,'QA','000');
      RAISE EXCEPTION 'FAIL: authenticated forged user';
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;
    BEGIN
      INSERT INTO public.host_offer_inquiries(offer_id,host_id,user_id,full_name,phone) VALUES (oid,h,h,'QA','000');
      RAISE EXCEPTION 'FAIL: authenticated forged offer user';
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;
    INSERT INTO public.host_accommodation_inquiries(accommodation_id,host_id,user_id,full_name,phone) VALUES (aid,h,u,'QA','000');
    INSERT INTO public.host_offer_inquiries(offer_id,host_id,user_id,full_name,phone) VALUES (oid,h,u,'QA','000');
    UPDATE public.host_accommodations SET title='unauthorized' WHERE id=aid;
    GET DIAGNOSTICS changed=ROW_COUNT;
    IF changed<>0 THEN RAISE EXCEPTION 'FAIL: another user can update listing'; END IF;
    EXECUTE 'RESET ROLE';
    PERFORM set_config('request.jwt.claim.sub',h::text,true);
    PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',h,'role','authenticated')::text,true);
    EXECUTE 'SET LOCAL ROLE authenticated';
    IF NOT private.current_user_is_host() THEN RAISE EXCEPTION 'FAIL: active host denied'; END IF;
    UPDATE public.host_accommodations SET is_active=false WHERE id=aid;
    GET DIAGNOSTICS changed=ROW_COUNT;
    IF changed<>1 THEN RAISE EXCEPTION 'FAIL: active host update denied'; END IF;
    UPDATE public.host_offers SET is_active=false WHERE id=oid;
    GET DIAGNOSTICS changed=ROW_COUNT;
    IF changed<>1 THEN RAISE EXCEPTION 'FAIL: active host offer update denied'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.events WHERE id = eid) THEN RAISE EXCEPTION 'FAIL: owner archive access events'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.packages WHERE id = pid) THEN RAISE EXCEPTION 'FAIL: owner archive access packages'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.host_accommodations WHERE id = aid) THEN RAISE EXCEPTION 'FAIL: owner archive access host_accommodations'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.accommodation_units WHERE id = uid) THEN RAISE EXCEPTION 'FAIL: owner archive access accommodation_units'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.host_offers WHERE id = oid) THEN RAISE EXCEPTION 'FAIL: owner archive access host_offers'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.host_offer_variants WHERE id = vid) THEN RAISE EXCEPTION 'FAIL: owner archive access host_offer_variants'; END IF;
    EXECUTE 'RESET ROLE';
    PERFORM set_config('request.jwt.claim.sub','',true);
    PERFORM set_config('request.jwt.claims','{"role":"anon"}',true);
    EXECUTE 'SET LOCAL ROLE anon';
    IF EXISTS (SELECT 1 FROM public.host_accommodations WHERE id = aid) THEN RAISE EXCEPTION 'FAIL: guest archived parent and children host_accommodations'; END IF;
    IF EXISTS (SELECT 1 FROM public.accommodation_units WHERE id = uid) THEN RAISE EXCEPTION 'FAIL: guest archived parent and children accommodation_units'; END IF;
    IF EXISTS (SELECT 1 FROM public.host_offers WHERE id = oid) THEN RAISE EXCEPTION 'FAIL: guest archived parent and children host_offers'; END IF;
    IF EXISTS (SELECT 1 FROM public.host_offer_variants WHERE id = vid) THEN RAISE EXCEPTION 'FAIL: guest archived parent and children host_offer_variants'; END IF;
    BEGIN
      INSERT INTO public.host_accommodation_inquiries(accommodation_id,host_id,full_name,phone) VALUES (aid,h,'QA','000');
      RAISE EXCEPTION 'FAIL: guest inquiry archived stay';
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;
    BEGIN
      INSERT INTO public.host_offer_inquiries(offer_id,host_id,full_name,phone) VALUES (oid,h,'QA','000');
      RAISE EXCEPTION 'FAIL: guest inquiry archived offer';
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;
    EXECUTE 'RESET ROLE';
    UPDATE public.host_accommodations SET is_active=true WHERE id=aid;
    UPDATE public.host_offers SET is_active=true WHERE id=oid;
    UPDATE public.profiles SET account_status='suspended' WHERE id=h;
    PERFORM set_config('request.jwt.claim.sub','',true);
    PERFORM set_config('request.jwt.claims','{"role":"anon"}',true);
    EXECUTE 'SET LOCAL ROLE anon';
    IF EXISTS (SELECT 1 FROM public.events WHERE id = eid) THEN RAISE EXCEPTION 'FAIL: suspended host guest visibility events'; END IF;
    IF EXISTS (SELECT 1 FROM public.packages WHERE id = pid) THEN RAISE EXCEPTION 'FAIL: suspended host guest visibility packages'; END IF;
    IF public.get_package_remaining_capacity(pid) <> 0 THEN RAISE EXCEPTION 'FAIL: suspended package availability exposed'; END IF;
    IF EXISTS (SELECT 1 FROM public.host_accommodations WHERE id = aid) THEN RAISE EXCEPTION 'FAIL: suspended host guest visibility host_accommodations'; END IF;
    IF EXISTS (SELECT 1 FROM public.accommodation_units WHERE id = uid) THEN RAISE EXCEPTION 'FAIL: suspended host guest visibility accommodation_units'; END IF;
    IF EXISTS (SELECT 1 FROM public.host_offers WHERE id = oid) THEN RAISE EXCEPTION 'FAIL: suspended host guest visibility host_offers'; END IF;
    IF EXISTS (SELECT 1 FROM public.host_offer_variants WHERE id = vid) THEN RAISE EXCEPTION 'FAIL: suspended host guest visibility host_offer_variants'; END IF;
    EXECUTE 'RESET ROLE';
    PERFORM set_config('request.jwt.claim.sub',u::text,true);
    PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',u,'role','authenticated')::text,true);
    EXECUTE 'SET LOCAL ROLE authenticated';
    IF EXISTS (SELECT 1 FROM public.events WHERE id = eid) THEN RAISE EXCEPTION 'FAIL: suspended host signed-in visitor visibility events'; END IF;
    IF EXISTS (SELECT 1 FROM public.packages WHERE id = pid) THEN RAISE EXCEPTION 'FAIL: suspended host signed-in visitor visibility packages'; END IF;
    IF EXISTS (SELECT 1 FROM public.host_accommodations WHERE id = aid) THEN RAISE EXCEPTION 'FAIL: suspended host signed-in visitor visibility host_accommodations'; END IF;
    IF EXISTS (SELECT 1 FROM public.accommodation_units WHERE id = uid) THEN RAISE EXCEPTION 'FAIL: suspended host signed-in visitor visibility accommodation_units'; END IF;
    IF EXISTS (SELECT 1 FROM public.host_offers WHERE id = oid) THEN RAISE EXCEPTION 'FAIL: suspended host signed-in visitor visibility host_offers'; END IF;
    IF EXISTS (SELECT 1 FROM public.host_offer_variants WHERE id = vid) THEN RAISE EXCEPTION 'FAIL: suspended host signed-in visitor visibility host_offer_variants'; END IF;
    EXECUTE 'RESET ROLE';
    PERFORM set_config('request.jwt.claim.sub',h::text,true);
    PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',h,'role','authenticated')::text,true);
    EXECUTE 'SET LOCAL ROLE authenticated';
    IF private.current_user_is_host() THEN RAISE EXCEPTION 'FAIL: suspended host privileged'; END IF;
    UPDATE public.accommodation_units SET title='unauthorized' WHERE id=uid;
    GET DIAGNOSTICS changed=ROW_COUNT;
    IF changed<>0 THEN RAISE EXCEPTION 'FAIL: suspended host edits unit'; END IF;
    DELETE FROM public.host_offer_variants WHERE id=vid;
    GET DIAGNOSTICS changed=ROW_COUNT;
    IF changed<>0 THEN RAISE EXCEPTION 'FAIL: suspended host deletes variant'; END IF;
    DELETE FROM public.events WHERE id=eid;
    GET DIAGNOSTICS changed=ROW_COUNT;
    IF changed<>0 THEN RAISE EXCEPTION 'FAIL: suspended host deletes event'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.events WHERE id = eid) THEN RAISE EXCEPTION 'FAIL: suspended owner archive access events'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.packages WHERE id = pid) THEN RAISE EXCEPTION 'FAIL: suspended owner archive access packages'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.host_accommodations WHERE id = aid) THEN RAISE EXCEPTION 'FAIL: suspended owner archive access host_accommodations'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.accommodation_units WHERE id = uid) THEN RAISE EXCEPTION 'FAIL: suspended owner archive access accommodation_units'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.host_offers WHERE id = oid) THEN RAISE EXCEPTION 'FAIL: suspended owner archive access host_offers'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.host_offer_variants WHERE id = vid) THEN RAISE EXCEPTION 'FAIL: suspended owner archive access host_offer_variants'; END IF;
    EXECUTE 'RESET ROLE';
    PERFORM set_config('request.jwt.claim.sub','',true);
    PERFORM set_config('request.jwt.claims','{"role":"service_role"}',true);
    UPDATE public.profiles SET account_status='active',onboarding_required=true WHERE id=h;
    PERFORM set_config('request.jwt.claim.sub',h::text,true);
    PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',h,'role','authenticated')::text,true);
    EXECUTE 'SET LOCAL ROLE authenticated';
    IF private.current_user_is_host() THEN RAISE EXCEPTION 'FAIL: incomplete host privileged'; END IF;
    EXECUTE 'RESET ROLE';
    PERFORM set_config('request.jwt.claim.sub','',true);
    PERFORM set_config('request.jwt.claims','{"role":"anon"}',true);
    EXECUTE 'SET LOCAL ROLE anon';
    IF EXISTS (SELECT 1 FROM public.events WHERE id = eid) THEN RAISE EXCEPTION 'FAIL: incomplete host guest visibility events'; END IF;
    IF EXISTS (SELECT 1 FROM public.packages WHERE id = pid) THEN RAISE EXCEPTION 'FAIL: incomplete host guest visibility packages'; END IF;
    IF public.get_package_remaining_capacity(pid) <> 0 THEN RAISE EXCEPTION 'FAIL: incomplete package availability exposed'; END IF;
    IF EXISTS (SELECT 1 FROM public.host_accommodations WHERE id = aid) THEN RAISE EXCEPTION 'FAIL: incomplete host guest visibility host_accommodations'; END IF;
    IF EXISTS (SELECT 1 FROM public.accommodation_units WHERE id = uid) THEN RAISE EXCEPTION 'FAIL: incomplete host guest visibility accommodation_units'; END IF;
    IF EXISTS (SELECT 1 FROM public.host_offers WHERE id = oid) THEN RAISE EXCEPTION 'FAIL: incomplete host guest visibility host_offers'; END IF;
    IF EXISTS (SELECT 1 FROM public.host_offer_variants WHERE id = vid) THEN RAISE EXCEPTION 'FAIL: incomplete host guest visibility host_offer_variants'; END IF;
    EXECUTE 'RESET ROLE';
    RAISE EXCEPTION 'PHASE3_ROLLBACK_OK' USING ERRCODE='P0002';
  EXCEPTION WHEN SQLSTATE 'P0002' THEN
    IF SQLERRM <> 'PHASE3_ROLLBACK_OK' THEN RAISE; END IF;
  END;
  IF EXISTS (SELECT 1 FROM auth.users WHERE id IN (h,u)) THEN RAISE EXCEPTION 'FAIL: test fixtures not rolled back'; END IF;
END;
$test$;
SELECT 'PASS: six catalogue entities, public capacity visibility, guest and authenticated inquiry identity, owner archive, cross-account writes, suspension, onboarding; synthetic rows rolled back' AS result;
