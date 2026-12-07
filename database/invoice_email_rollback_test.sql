-- Integration smoke test. Every mutation takes place in a subtransaction that
-- is always rolled back (including notification rows); never creates live business records.
-- Run only with an administrative DB connection, on an empty booking ledger.
DO $test$
DECLARE
 h uuid; g uuid; pkg uuid; ids uuid[] := '{}'; bid uuid;
 b public.bookings%ROWTYPE; t timestamptz; i integer; inv uuid; replacement uuid;
 month_start date := date_trunc('month',now() AT TIME ZONE 'Europe/Belgrade')::date - interval '1 month';
 d jsonb; rem numeric; caught boolean; stay_pkg uuid; variant_pkg uuid; other_pkg uuid; local_start timestamp:=date_trunc('day',now() AT TIME ZONE 'Europe/Belgrade')+interval '14 days 14 hours';
BEGIN
 IF EXISTS(SELECT 1 FROM public.bookings) OR EXISTS(SELECT 1 FROM public.booking_commissions) OR EXISTS(SELECT 1 FROM public.host_invoices) THEN
  RAISE EXCEPTION 'Smoke test requires an empty ledger; use a staging database.';
 END IF;
 SELECT id INTO h FROM public.profiles WHERE role='host' AND account_status='active' AND is_admin AND private.is_profile_complete(id) LIMIT 1;
 SELECT id INTO g FROM public.profiles WHERE role='user' AND account_status='active' AND private.is_profile_complete(id) LIMIT 1;
 IF h IS NULL OR g IS NULL THEN RAISE EXCEPTION 'Complete test participant profiles required.'; END IF;
 IF has_column_privilege('authenticated','public.bookings','email','SELECT') OR has_column_privilege('authenticated','public.bookings','phone','SELECT') OR has_column_privilege('anon','public.bookings','email','SELECT') THEN RAISE EXCEPTION 'Contact privacy failure'; END IF;
 BEGIN
  PERFORM set_config('request.jwt.claim.sub',h::text,true);
  PERFORM public.accept_my_legal_terms(true,true,true,true);
  PERFORM set_config('request.jwt.claim.sub',g::text,true);
  PERFORM public.accept_my_legal_terms(true,true,false,false);
  PERFORM set_config('request.jwt.claim.sub',h::text,true);
  PERFORM public.accept_host_commercial_terms('2026-12-07-v1');
  PERFORM public.save_my_host_billing('{"legal_name":"TEST ONLY","country":"RS","address":"TEST ONLY","tax_id":"TEST"}');
  PERFORM public.admin_save_invoice_issuer('EUR','{"legal_name":"TEST ONLY","country":"RS","address":"TEST ONLY","tax_id":"TEST","bank_name":"TEST","bank_account":"TEST"}');
  IF NOT private.host_ready_for_bookings(h) THEN RAISE EXCEPTION 'Host setup failed'; END IF;
  INSERT INTO public.events(id,host_id,title,price,currency,capacity,min_participants,booking_mode,duration_minutes,is_active,status)
  OVERRIDING SYSTEM VALUE VALUES(-987654321,h,'ROLLBACK TEST ONLY',100,'EUR',3,1,'on_request',60,true,'active');
  SELECT id INTO pkg FROM public.packages WHERE event_id=-987654321;
  IF pkg IS NULL THEN RAISE EXCEPTION 'Package sync failed'; END IF;
  FOR i IN 1..4 LOOP
   t:=now()+make_interval(days=>i+1);
   PERFORM set_config('request.jwt.claim.sub',g::text,true);
   SELECT * INTO b FROM private.create_booking(pkg,'Test','Only','test@example.invalid',2,1,t,NULL,'ROLLBACK TEST ONLY');
   IF b.total_amount<>200 OR b.status<>'pending' OR b.currency<>'EUR' THEN RAISE EXCEPTION 'Booking snapshot incorrect: %',b.total_amount; END IF;
   ids:=array_append(ids,b.id);
   IF i=1 THEN
    caught:=false;
    BEGIN
     PERFORM private.create_booking(pkg,'Test','Only','test@example.invalid',2,1,t,NULL,NULL);
    EXCEPTION WHEN OTHERS THEN caught:=true; END;
    IF NOT caught THEN RAISE EXCEPTION 'Duplicate booking accepted'; END IF;
    caught:=false;
    BEGIN
     PERFORM private.create_booking(pkg,'Test','Only','test@example.invalid',4,1,t+interval '2 hours',NULL,NULL);
    EXCEPTION WHEN OTHERS THEN caught:=true; END;
    IF NOT caught THEN RAISE EXCEPTION 'Over-capacity booking accepted'; END IF;
   END IF;
   PERFORM set_config('request.jwt.claim.sub',h::text,true);
   IF EXISTS(SELECT 1 FROM public.get_booking_guest_contacts(b.id)) THEN RAISE EXCEPTION 'Pending guest contact exposed'; END IF;
   UPDATE public.bookings SET status='approved' WHERE id=b.id;
   IF NOT EXISTS(SELECT 1 FROM public.get_booking_guest_contacts(b.id)) THEN RAISE EXCEPTION 'Approved contact missing'; END IF;
   caught:=false;
   BEGIN
    PERFORM public.submit_booking_outcome(b.id,'completed',NULL);
   EXCEPTION WHEN OTHERS THEN caught:=true; END;
   IF NOT caught THEN RAISE EXCEPTION 'Early completion accepted'; END IF;
  END LOOP;
  -- Direct pricing and availability across the other three categories.
  INSERT INTO public.host_accommodations(id,host_id,title,type,location,description,max_guests,price_per_night,currency,booking_capacity,min_nights,max_nights) OVERRIDING SYSTEM VALUE VALUES(-987654322,h,'ROLLBACK ONLY','apartment','Test','Test',4,50,'EUR',1,2,7);
  SELECT id INTO stay_pkg FROM public.get_resource_booking_packages('accommodation',-987654322);
  PERFORM set_config('request.jwt.claim.sub',g::text,true);
  d:=public.preview_resource_booking(stay_pkg,3,1,local_start,local_start+interval '2 days');
  IF (d->>'total')::numeric<>100 OR NOT (d->>'can_book')::boolean THEN RAISE EXCEPTION 'Accommodation quote: %',d; END IF;
  SELECT * INTO b FROM public.create_resource_booking(stay_pkg,'Test','Only','test@example.invalid',3,1,(d->>'start_at')::timestamptz,(d->>'end_at')::timestamptz,NULL);
  IF b.total_amount<>100 THEN RAISE EXCEPTION 'Accommodation price snapshot failed'; END IF;
  d:=public.preview_resource_booking(stay_pkg,3,1,local_start,local_start+interval '2 days');
  IF (d->>'can_book')::boolean THEN RAISE EXCEPTION 'Occupied stay shown available'; END IF;
  PERFORM set_config('request.jwt.claim.sub',h::text,true);
  UPDATE public.bookings SET status='cancelled' WHERE id=b.id;
  PERFORM set_config('request.jwt.claim.sub',g::text,true);
  d:=public.preview_resource_booking(stay_pkg,3,1,local_start,local_start+interval '2 days');
  IF NOT (d->>'can_book')::boolean THEN RAISE EXCEPTION 'Cancellation did not free capacity'; END IF;
  INSERT INTO public.host_offers(id,host_id,title,category,offer_type,price_from,currency,pricing_unit,booking_capacity,capacity_mode,min_booking_minutes,max_booking_minutes) OVERRIDING SYSTEM VALUE VALUES(-987654323,h,'ROLLBACK ONLY','Test','service',1000,'RSD','per_hour',3,'shared',60,240);
  INSERT INTO public.host_offer_variants(id,offer_id,host_id,title,price_from,max_people) OVERRIDING SYSTEM VALUE VALUES(-987654324,-987654323,h,'Test A',1000,1),(-987654325,-987654323,h,'Test B',1000,1);
  SELECT id INTO variant_pkg FROM public.packages WHERE offer_variant_id=-987654324;
  SELECT id INTO other_pkg FROM public.packages WHERE offer_variant_id=-987654325;
  d:=public.preview_resource_booking(variant_pkg,2,2,local_start,local_start+interval '2 hours');
  IF (d->>'total')::numeric<>4000 OR d->>'currency'<>'RSD' OR NOT(d->>'can_book')::boolean THEN RAISE EXCEPTION 'Hourly quote failed: %',d; END IF;
  SELECT * INTO b FROM public.create_resource_booking(variant_pkg,'Test','Only','test@example.invalid',2,2,(d->>'start_at')::timestamptz,(d->>'end_at')::timestamptz,NULL);
  IF b.total_amount<>4000 THEN RAISE EXCEPTION 'Service price snapshot failed'; END IF;
  d:=public.preview_resource_booking(other_pkg,2,2,local_start,local_start+interval '2 hours');
  IF (d->>'available')::int<>1 OR (d->>'can_book')::boolean THEN RAISE EXCEPTION 'Shared variant capacity failed: %',d; END IF;
  INSERT INTO public.host_offers(id,host_id,title,category,offer_type,price_from,currency,pricing_unit,booking_capacity,capacity_mode) OVERRIDING SYSTEM VALUE VALUES(-987654326,h,'ROLLBACK ONLY','Test','rental',25,'EUR','per_item',3,'independent');
  INSERT INTO public.host_offer_variants(id,offer_id,host_id,title,price_from,quantity,max_people) OVERRIDING SYSTEM VALUE VALUES(-987654327,-987654326,h,'Test A',25,2,1),(-987654328,-987654326,h,'Test B',30,2,1);
  SELECT id INTO variant_pkg FROM public.packages WHERE offer_variant_id=-987654327;
  SELECT id INTO other_pkg FROM public.packages WHERE offer_variant_id=-987654328;
  d:=public.preview_resource_booking(variant_pkg,2,2,local_start,local_start+interval '2 hours');
  IF (d->>'total')::numeric<>50 OR NOT(d->>'can_book')::boolean THEN RAISE EXCEPTION 'Rental quote failed: %',d; END IF;
  SELECT * INTO b FROM public.create_resource_booking(variant_pkg,'Test','Only','test@example.invalid',2,2,(d->>'start_at')::timestamptz,(d->>'end_at')::timestamptz,NULL);
  IF b.total_amount<>50 THEN RAISE EXCEPTION 'Rental price snapshot failed'; END IF;
  d:=public.preview_resource_booking(other_pkg,2,2,local_start,local_start+interval '2 hours');
  IF (d->>'available')::int<>2 OR NOT(d->>'can_book')::boolean THEN RAISE EXCEPTION 'Independent variant capacity failed: %',d; END IF;
  PERFORM set_config('request.jwt.claim.sub',h::text,true);
  -- Test the actual commission trigger without bypassing the production booking
  -- schedule or completion guards. A temporary table only simulates completed transitions.
  CREATE TEMP TABLE mo_rollback_completion(id uuid,host_id uuid,total_amount numeric,currency text,status text) ON COMMIT DROP;
  CREATE TRIGGER mo_rollback_commission AFTER UPDATE OF status ON mo_rollback_completion FOR EACH ROW EXECUTE FUNCTION private.calculate_booking_commission();
  FOREACH bid IN ARRAY ids LOOP
   INSERT INTO mo_rollback_completion VALUES(bid,h,200,'EUR','approved');
   UPDATE mo_rollback_completion SET status='completed' WHERE id=bid;
  END LOOP;
  IF (SELECT array_agg(commission_amount ORDER BY booking_number) FROM public.booking_commissions WHERE host_id=h) IS DISTINCT FROM ARRAY[0,0,0,20]::numeric[] THEN RAISE EXCEPTION 'Commission tier incorrect'; END IF;
  UPDATE public.booking_commissions SET completed_at=month_start::timestamp AT TIME ZONE 'Europe/Belgrade' WHERE host_id=h;
  PERFORM public.admin_generate_host_invoices(month_start);
  SELECT id INTO inv FROM public.host_invoices WHERE host_id=h AND currency='EUR' AND billing_month=month_start;
  IF inv IS NULL THEN RAISE EXCEPTION 'Draft missing'; END IF;
  PERFORM public.admin_generate_host_invoices(month_start);
  IF (SELECT count(*) FROM public.host_invoices WHERE host_id=h AND currency='EUR')<>1 OR (SELECT count(*) FROM public.host_invoice_items WHERE invoice_id=inv)<>4 THEN RAISE EXCEPTION 'Invoice generation not idempotent'; END IF;
  PERFORM public.admin_issue_host_invoice(inv,'ROLLBACK-TEST-001');
  d:=public.get_invoice_document(inv);
  IF (d->>'total_commission')::numeric<>20 OR jsonb_array_length(d->'items')<>4 OR d->'issuer_snapshot'->>'legal_name'<>'TEST ONLY' OR d->'recipient_snapshot'->>'legal_name'<>'TEST ONLY' OR (d->>'due_date')::date<>(d->>'issued_at')::timestamptz::date+15 THEN RAISE EXCEPTION 'Invoice document incorrect: %',d; END IF;
  PERFORM set_config('request.jwt.claim.sub',g::text,true);
  caught:=false;
  BEGIN PERFORM public.get_invoice_document(inv); EXCEPTION WHEN OTHERS THEN caught:=true; END;
  IF NOT caught THEN RAISE EXCEPTION 'Invoice exposed to unrelated guest'; END IF;
  PERFORM set_config('request.jwt.claim.sub',h::text,true);
  -- No email is sent by the database. Exercise only the queue/lease protocol.
  IF (SELECT state FROM private.invoice_email_outbox WHERE invoice_id=inv)<>'pending' THEN RAISE EXCEPTION 'Issue did not enqueue email'; END IF;
  IF has_function_privilege('authenticated','public.claim_invoice_email(uuid,uuid)','EXECUTE') OR has_function_privilege('authenticated','public.finish_invoice_email(uuid,uuid,uuid,text,text,text)','EXECUTE') OR has_table_privilege('authenticated','private.invoice_email_outbox','SELECT') THEN RAISE EXCEPTION 'Email queue exposed'; END IF;
  caught:=false;
  BEGIN PERFORM public.claim_invoice_email(inv,g); EXCEPTION WHEN OTHERS THEN caught:=true; END;
  IF NOT caught THEN RAISE EXCEPTION 'Non-admin received invoice data'; END IF;
  d:=public.claim_invoice_email(inv,h);
  IF d->>'state'<>'sending' OR d->>'recipient' IS NULL OR d->'document'->>'invoice_number'<>'ROLLBACK-TEST-001' THEN RAISE EXCEPTION 'Claim missing immutable document'; END IF;
  IF public.claim_invoice_email(inv,h) ? 'lease' THEN RAISE EXCEPTION 'Duplicate concurrent send'; END IF;
  caught:=false;
  BEGIN PERFORM public.admin_void_host_invoice(inv,'Rollback active email test'); EXCEPTION WHEN OTHERS THEN caught:=true; END;
  IF NOT caught THEN RAISE EXCEPTION 'Void raced with sending'; END IF;
  IF NOT public.finish_invoice_email(inv,h,(d->>'lease')::uuid,'failed',NULL,'provider_http_429') THEN RAISE EXCEPTION 'Failure not recorded'; END IF;
  d:=public.claim_invoice_email(inv,h);
  IF d->>'state'<>'sending' OR NOT public.finish_invoice_email(inv,h,(d->>'lease')::uuid,'accepted','ROLLBACK-TEST-PROVIDER-ID',NULL) THEN RAISE EXCEPTION 'Retry not accepted'; END IF;
  IF public.claim_invoice_email(inv,h)->>'state'<>'accepted' OR public.claim_invoice_email(inv,h) ? 'lease' THEN RAISE EXCEPTION 'Accepted invoice re-sent'; END IF;
  IF (public.admin_get_invoice_email_statuses()->inv::text->>'state')<>'accepted' THEN RAISE EXCEPTION 'Admin status unavailable'; END IF;
  replacement:=public.admin_void_host_invoice(inv,'Rollback smoke test only');
  IF (public.get_invoice_document(inv)->>'remaining_amount')::numeric<>0 OR (SELECT count(*) FROM public.host_invoice_items WHERE invoice_id=replacement AND is_active)<>4 THEN RAISE EXCEPTION 'Invoice void/replacement failed'; END IF;
  PERFORM public.admin_issue_host_invoice(replacement,'ROLLBACK-TEST-002');
  IF (SELECT state FROM private.invoice_email_outbox WHERE invoice_id=replacement)<>'pending' THEN RAISE EXCEPTION 'Replacement email not queued'; END IF;
  rem:=public.admin_record_invoice_payment(replacement,5,'TEST-TRANSFER-1',NULL);
  IF rem<>15 THEN RAISE EXCEPTION 'Partial payment failed'; END IF;
  caught:=false;
  BEGIN PERFORM public.admin_record_invoice_payment(replacement,16,'TEST-TRANSFER-2',NULL); EXCEPTION WHEN OTHERS THEN caught:=true; END;
  IF NOT caught THEN RAISE EXCEPTION 'Overpayment accepted'; END IF;
  caught:=false;
  BEGIN PERFORM public.admin_void_host_invoice(replacement,'Rollback paid test only'); EXCEPTION WHEN OTHERS THEN caught:=true; END;
  IF NOT caught THEN RAISE EXCEPTION 'Invoice with payment voided'; END IF;
  rem:=public.admin_record_invoice_payment(replacement,15,'TEST-TRANSFER-3',NULL);
  IF rem<>0 OR (public.get_invoice_document(replacement)->>'status')<>'paid' THEN RAISE EXCEPTION 'Paid invoice not closed'; END IF;
  -- Intentional rollback of ALL changes above; any other exception fails the test.
  RAISE SQLSTATE 'PT999' USING MESSAGE='MO_TEST_PASSED_ROLLBACK';
 EXCEPTION WHEN SQLSTATE 'PT999' THEN
  IF SQLERRM<>'MO_TEST_PASSED_ROLLBACK' THEN RAISE; END IF;
 END;
 IF EXISTS(SELECT 1 FROM public.bookings) OR EXISTS(SELECT 1 FROM public.booking_commissions) OR EXISTS(SELECT 1 FROM public.host_invoices) OR EXISTS(SELECT 1 FROM public.events WHERE id=-987654321) OR EXISTS(SELECT 1 FROM private.invoice_email_outbox) THEN RAISE EXCEPTION 'Test mutations did not roll back'; END IF;
END;
$test$;
SELECT 'PASS: invoice email outbox, authorization, lease, retry, duplicate prevention, rollback; all four categories, pricing, shared and independent availability, cancellation, contact privacy, actual commission trigger tiers, invoice generation/issue/document/void/payment and rollback' AS result;


