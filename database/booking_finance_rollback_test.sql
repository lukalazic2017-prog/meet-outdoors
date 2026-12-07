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
  -- The fifth realization is in another currency; free slots are global.
  SELECT id INTO bid FROM public.bookings WHERE booking_category='service' AND host_id=h LIMIT 1;
  IF bid IS NULL THEN RAISE EXCEPTION 'Missing RSD test booking'; END IF;
  INSERT INTO mo_rollback_completion VALUES(bid,h,4000,'RSD','approved');
  UPDATE mo_rollback_completion SET status='completed' WHERE id=bid;
  IF NOT EXISTS(SELECT 1 FROM public.booking_commissions WHERE booking_id=bid AND booking_number=5 AND commission_rate=10 AND commission_amount=400) THEN RAISE EXCEPTION 'Cross-currency free tier reset'; END IF;
  UPDATE public.booking_commissions SET completed_at=month_start::timestamp AT TIME ZONE 'Europe/Belgrade' WHERE host_id=h;
  d:=public.admin_preview_monthly_finances(month_start);
  IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(d->'groups') x WHERE x->>'currency'='EUR' AND (x->>'commission')::numeric=20 AND (x->>'unallocated')::numeric=20 AND (x->>'free_bookings')::int=3)
  OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(d->'groups') x WHERE x->>'currency'='RSD' AND (x->>'commission')::numeric=400 AND (x->>'unallocated')::numeric=400 AND (x->>'free_bookings')::int=0) THEN RAISE EXCEPTION 'Monthly preview mismatch: %',d; END IF;
  d:=public.get_my_host_commission_history(2,0);
  IF (d->>'total')::int<>5 OR (d->>'remaining_free_bookings')::int<>0 OR jsonb_array_length(d->'entries')<>2 OR (d->'entries'->0->>'booking_number')::int<>5 THEN RAISE EXCEPTION 'Host ledger mismatch'; END IF;
  PERFORM set_config('request.jwt.claim.sub',g::text,true);
  caught:=false; BEGIN PERFORM public.admin_preview_monthly_finances(month_start); EXCEPTION WHEN OTHERS THEN caught:=true; END;
  IF NOT caught THEN RAISE EXCEPTION 'Admin preview exposed to guest'; END IF;
  caught:=false; BEGIN PERFORM public.get_my_host_commission_history(25,0); EXCEPTION WHEN OTHERS THEN caught:=true; END;
  IF NOT caught THEN RAISE EXCEPTION 'Host ledger exposed to guest'; END IF;
  PERFORM set_config('request.jwt.claim.sub',h::text,true);
  PERFORM public.admin_generate_host_invoices(month_start);
  SELECT id INTO inv FROM public.host_invoices WHERE host_id=h AND currency='EUR' AND billing_month=month_start;
  IF inv IS NULL THEN RAISE EXCEPTION 'Draft missing'; END IF;
  PERFORM public.admin_generate_host_invoices(month_start);
  IF (SELECT count(*) FROM public.host_invoices WHERE host_id=h AND currency='EUR')<>1 OR (SELECT count(*) FROM public.host_invoice_items WHERE invoice_id=inv)<>4 THEN RAISE EXCEPTION 'Invoice generation not idempotent'; END IF;
  d:=public.admin_preview_monthly_finances(month_start);
  IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(d->'groups') x WHERE x->>'currency'='EUR' AND x->>'invoice_status'='draft' AND (x->>'unallocated')::numeric=0) THEN RAISE EXCEPTION 'Draft preview not reconciled'; END IF;
  UPDATE public.host_invoices SET total_commission=21 WHERE id=inv;
  caught:=false; BEGIN PERFORM public.admin_issue_host_invoice(inv,'ROLLBACK-STALE'); EXCEPTION WHEN OTHERS THEN caught:=SQLERRM LIKE 'Nacrt nije uskladjen%'; END;
  IF NOT caught OR (SELECT status FROM public.host_invoices WHERE id=inv)<>'draft' THEN RAISE EXCEPTION 'Stale invoice issued'; END IF;
  PERFORM public.admin_generate_host_invoices(month_start);
  PERFORM public.admin_issue_host_invoice(inv,'ROLLBACK-TEST-001');
  d:=public.get_invoice_document(inv);
  IF (d->>'total_commission')::numeric<>20 OR jsonb_array_length(d->'items')<>4 OR d->'issuer_snapshot'->>'legal_name'<>'TEST ONLY' OR d->'recipient_snapshot'->>'legal_name'<>'TEST ONLY' OR (d->>'due_date')::date<>(d->>'issued_at')::timestamptz::date+15 THEN RAISE EXCEPTION 'Invoice document incorrect: %',d; END IF;
  PERFORM set_config('request.jwt.claim.sub',g::text,true);
  caught:=false;
  BEGIN PERFORM public.get_invoice_document(inv); EXCEPTION WHEN OTHERS THEN caught:=true; END;
  IF NOT caught THEN RAISE EXCEPTION 'Invoice exposed to unrelated guest'; END IF;
  PERFORM set_config('request.jwt.claim.sub',h::text,true);
  replacement:=public.admin_void_host_invoice(inv,'Rollback smoke test only');
  IF (public.get_invoice_document(inv)->>'remaining_amount')::numeric<>0 OR (SELECT count(*) FROM public.host_invoice_items WHERE invoice_id=replacement AND is_active)<>4 THEN RAISE EXCEPTION 'Invoice void/replacement failed'; END IF;
  PERFORM public.admin_issue_host_invoice(replacement,'ROLLBACK-TEST-002');
  -- Due status must be correct even though the overdue cron is disabled.
  UPDATE public.host_invoices SET due_date=(now() AT TIME ZONE 'Europe/Belgrade')::date-1 WHERE id=replacement;
  IF (public.get_invoice_document(replacement)->>'status')<>'overdue' OR NOT EXISTS(SELECT 1 FROM public.admin_get_host_invoices() WHERE invoice_id=replacement AND status='overdue')
   OR (SELECT status FROM public.host_invoices WHERE id=replacement)<>'issued' THEN RAISE EXCEPTION 'Effective overdue status incorrect'; END IF;
  d:=public.admin_record_invoice_payment_at(replacement,5,'TEST-TRANSFER-1',(now() AT TIME ZONE 'Europe/Belgrade')::date,NULL);
  IF (d->>'remaining')::numeric<>15 OR (d->>'already_recorded')::boolean OR d->>'status'<>'overdue' THEN RAISE EXCEPTION 'Partial payment failed: %',d; END IF;
  d:=public.admin_record_invoice_payment_at(replacement,5,'TEST-TRANSFER-1',(now() AT TIME ZONE 'Europe/Belgrade')::date,NULL);
  IF (d->>'remaining')::numeric<>15 OR NOT (d->>'already_recorded')::boolean OR (SELECT count(*) FROM public.host_invoice_payments WHERE invoice_id=replacement)<>1 THEN RAISE EXCEPTION 'Duplicate partial payment'; END IF;
  caught:=false; BEGIN PERFORM public.admin_record_invoice_payment_at(replacement,6,'TEST-TRANSFER-1',(now() AT TIME ZONE 'Europe/Belgrade')::date,NULL); EXCEPTION WHEN OTHERS THEN caught:=true; END;
  IF NOT caught THEN RAISE EXCEPTION 'Conflicting bank reference accepted'; END IF;
  caught:=false; BEGIN PERFORM public.admin_record_invoice_payment_at(replacement,1,'TEST-FUTURE',(now() AT TIME ZONE 'Europe/Belgrade')::date+1,NULL); EXCEPTION WHEN OTHERS THEN caught:=true; END;
  IF NOT caught THEN RAISE EXCEPTION 'Future bank payment accepted'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.host_invoice_payments WHERE invoice_id=replacement AND (paid_at AT TIME ZONE 'Europe/Belgrade')::date=(now() AT TIME ZONE 'Europe/Belgrade')::date) THEN RAISE EXCEPTION 'Bank date not captured'; END IF;
  caught:=false;
  BEGIN PERFORM public.admin_record_invoice_payment(replacement,16,'TEST-TRANSFER-2',NULL); EXCEPTION WHEN OTHERS THEN caught:=true; END;
  IF NOT caught THEN RAISE EXCEPTION 'Overpayment accepted'; END IF;
  caught:=false;
  BEGIN PERFORM public.admin_void_host_invoice(replacement,'Rollback paid test only'); EXCEPTION WHEN OTHERS THEN caught:=true; END;
  IF NOT caught THEN RAISE EXCEPTION 'Invoice with payment voided'; END IF;
  rem:=public.admin_record_invoice_payment(replacement,15,'TEST-TRANSFER-3',NULL);
  IF rem<>0 OR (public.get_invoice_document(replacement)->>'status')<>'paid' THEN RAISE EXCEPTION 'Paid invoice not closed'; END IF;
  d:=public.admin_record_invoice_payment_at(replacement,15,'TEST-TRANSFER-3',NULL,NULL);
  IF NOT(d->>'already_recorded')::boolean OR (d->>'remaining')::numeric<>0 OR (SELECT count(*) FROM public.host_invoice_payments WHERE invoice_id=replacement)<>2 THEN RAISE EXCEPTION 'Settled payment retry duplicated'; END IF;
  -- Intentional rollback of ALL changes above; any other exception fails the test.
  RAISE SQLSTATE 'PT999' USING MESSAGE='MO_TEST_PASSED_ROLLBACK';
 EXCEPTION WHEN SQLSTATE 'PT999' THEN
  IF SQLERRM<>'MO_TEST_PASSED_ROLLBACK' THEN RAISE; END IF;
 END;
 IF EXISTS(SELECT 1 FROM public.bookings) OR EXISTS(SELECT 1 FROM public.booking_commissions) OR EXISTS(SELECT 1 FROM public.host_invoices) OR EXISTS(SELECT 1 FROM public.events WHERE id=-987654321) THEN RAISE EXCEPTION 'Test mutations did not roll back'; END IF;
END;
$test$;
SELECT 'PASS: all four categories, pricing, shared and independent availability, cancellation, contact privacy, actual commission trigger tiers, invoice preview/reconciliation/issue/document/void/payment, cross-currency tiers, effective overdue, bank dates, idempotent payments, role access, rollback' AS result;

