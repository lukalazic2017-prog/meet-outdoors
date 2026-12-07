-- Phase 3: manual finance reconciliation and idempotent payment records.
-- No business records changed; no financial cron jobs or email sends enabled.
CREATE OR REPLACE FUNCTION private.effective_invoice_status(p_status text,p_due date)
RETURNS text LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT CASE WHEN p_status='issued' AND p_due<(now() AT TIME ZONE 'Europe/Belgrade')::date THEN 'overdue' ELSE p_status END
$$;
REVOKE ALL ON FUNCTION private.effective_invoice_status(text,date) FROM PUBLIC,anon,authenticated,service_role;

CREATE INDEX IF NOT EXISTS booking_commissions_completed_host_currency_idx ON public.booking_commissions(completed_at,host_id,currency);

CREATE OR REPLACE FUNCTION public.admin_preview_monthly_finances(p_month date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE month_start date; period_start timestamptz; period_end timestamptz; groups jsonb;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=auth.uid() AND is_admin AND account_status='active') THEN RAISE EXCEPTION 'Nemate administratorsku dozvolu.'; END IF;
 IF p_month IS NULL OR NOT isfinite(p_month) THEN RAISE EXCEPTION 'Obracunski mesec je obavezan.'; END IF;
 month_start:=date_trunc('month',p_month)::date;
 IF month_start>=date_trunc('month',now() AT TIME ZONE 'Europe/Belgrade')::date THEN RAISE EXCEPTION 'Obracun je moguc samo za zavrsene mesece.'; END IF;
 period_start:=month_start::timestamp AT TIME ZONE 'Europe/Belgrade';
 period_end:=(month_start+interval '1 month')::timestamp AT TIME ZONE 'Europe/Belgrade';
 WITH ledger AS (
   SELECT c.host_id,c.currency,count(*)::int bookings,count(*) FILTER(WHERE c.is_free_booking)::int free_bookings,
     sum(c.booking_amount) turnover,sum(c.commission_amount) commission,
     coalesce(sum(c.commission_amount) FILTER(WHERE NOT EXISTS(SELECT 1 FROM public.host_invoice_items x WHERE x.commission_id=c.id AND x.is_active)),0) unallocated
   FROM public.booking_commissions c WHERE c.completed_at>=period_start AND c.completed_at<period_end
   GROUP BY c.host_id,c.currency
 )
 SELECT coalesce(jsonb_agg(jsonb_build_object('host_id',l.host_id,'host_name',coalesce(p.full_name,p.username,'Bivsi domacin'),
  'currency',l.currency,'bookings',l.bookings,'free_bookings',l.free_bookings,'turnover',l.turnover,'commission',l.commission,
  'unallocated',l.unallocated,'invoice_id',i.id,'invoice_status',private.effective_invoice_status(i.status,i.due_date),
  'invoice_commission',coalesce(i.total_commission,0),'issuer_ready',EXISTS(SELECT 1 FROM private.invoice_issuer_settings s WHERE s.currency=l.currency),
  'host_billing_ready',EXISTS(SELECT 1 FROM private.host_billing_details b WHERE b.host_id=l.host_id),
  'email_verified',private.verified_host_invoice_email(l.host_id) IS NOT NULL,
  'needs_reconciliation',i.id IS NOT NULL AND i.status<>'draft' AND (l.unallocated>0 OR i.total_commission<>l.commission)
 ) ORDER BY l.currency,p.full_name,l.host_id),'[]'::jsonb)
 INTO groups
 FROM ledger l LEFT JOIN public.profiles p ON p.id=l.host_id
 LEFT JOIN public.host_invoices i ON i.host_id=l.host_id AND i.currency=l.currency AND i.billing_month=month_start AND i.status<>'cancelled';
 RETURN jsonb_build_object('month',month_start,'groups',groups,
   'active_hosts',(SELECT count(*) FROM public.profiles WHERE role='host' AND account_status='active'),
   'billing_ready_hosts',(SELECT count(*) FROM public.profiles p JOIN private.host_billing_details b ON b.host_id=p.id WHERE p.role='host' AND p.account_status='active'),
   'verified_email_hosts',(SELECT count(*) FROM public.profiles p WHERE p.role='host' AND p.account_status='active' AND private.verified_host_invoice_email(p.id) IS NOT NULL),
   'issuer_currencies',coalesce((SELECT jsonb_agg(currency ORDER BY currency) FROM private.invoice_issuer_settings),'[]'::jsonb));
END; $$;

CREATE OR REPLACE FUNCTION public.get_my_host_commission_history(p_limit integer DEFAULT 25,p_offset integer DEFAULT 0)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE h uuid:=auth.uid(); entries jsonb;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=h AND role='host' AND account_status='active') THEN RAISE EXCEPTION 'Nemate dozvolu.'; END IF;
 IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 OR p_offset IS NULL OR p_offset<0 THEN RAISE EXCEPTION 'Neispravan opseg.'; END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.booking_number DESC),'[]'::jsonb) INTO entries FROM (
  SELECT c.booking_number,c.completed_at,c.booking_amount,c.currency,c.commission_rate,c.commission_amount,c.is_free_booking,
  b.booking_category,p.title,i.id AS invoice_id,i.invoice_number,
  CASE WHEN i.status='draft' THEN 'draft' ELSE private.effective_invoice_status(i.status,i.due_date) END AS invoice_status
  FROM public.booking_commissions c
  LEFT JOIN public.bookings b ON b.id=c.booking_id
  LEFT JOIN public.packages p ON p.id=b.package_id
  LEFT JOIN public.host_invoice_items x ON x.commission_id=c.id AND x.is_active
  LEFT JOIN public.host_invoices i ON i.id=x.invoice_id AND i.status<>'cancelled'
  WHERE c.host_id=h ORDER BY c.booking_number DESC LIMIT p_limit OFFSET p_offset
 ) q;
 RETURN jsonb_build_object('entries',entries,'total',(SELECT count(*) FROM public.booking_commissions WHERE host_id=h),
  'remaining_free_bookings',greatest(3-(SELECT count(*) FROM public.booking_commissions WHERE host_id=h AND is_free_booking),0));
END; $$;

-- Store the bank value date separately from recorded_at (existing created_at).
-- A retry of an identical transfer is harmless even after the invoice is paid.
CREATE OR REPLACE FUNCTION public.admin_record_invoice_payment_at(p_invoice_id uuid,p_amount numeric,p_payment_reference text,p_payment_date date,p_notes text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE i public.host_invoices%ROWTYPE; previous public.host_invoice_payments%ROWTYPE; paid numeric;
 remaining numeric; ref text:=nullif(btrim(p_payment_reference),''); bank_time timestamptz;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=auth.uid() AND is_admin AND account_status='active') THEN RAISE EXCEPTION 'Nemate administratorsku dozvolu.'; END IF;
 IF p_amount IS NULL OR p_amount<=0 OR p_amount>999999999999.99 OR p_amount<>round(p_amount,2) OR p_amount::text IN ('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'Neispravan iznos uplate.'; END IF;
 IF ref IS NULL OR char_length(ref)>160 OR ref ~ '[[:cntrl:]]' THEN RAISE EXCEPTION 'Unesite jedinstveni identifikator bankarske transakcije (do 160 znakova).'; END IF;
 IF char_length(coalesce(p_notes,''))>2000 THEN RAISE EXCEPTION 'Napomena je predugacka.'; END IF;
 IF p_payment_date IS NOT NULL AND (NOT isfinite(p_payment_date) OR p_payment_date>(now() AT TIME ZONE 'Europe/Belgrade')::date) THEN RAISE EXCEPTION 'Datum uplate ne moze biti u buducnosti.'; END IF;
 bank_time:=coalesce(p_payment_date::timestamp AT TIME ZONE 'Europe/Belgrade',clock_timestamp());
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('invoice-payment:'||ref,0));
 SELECT * INTO i FROM public.host_invoices WHERE id=p_invoice_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Racun nije pronadjen.'; END IF;
 SELECT coalesce(sum(amount),0) INTO paid FROM public.host_invoice_payments WHERE invoice_id=i.id;
 remaining:=i.total_commission-paid;
 SELECT * INTO previous FROM public.host_invoice_payments WHERE payment_method='bank_transfer' AND payment_reference=ref;
 IF FOUND THEN
   IF previous.invoice_id=i.id AND previous.amount=p_amount AND (p_payment_date IS NULL OR (previous.paid_at AT TIME ZONE 'Europe/Belgrade')::date=p_payment_date) THEN
    RETURN jsonb_build_object('remaining',remaining,'already_recorded',true,'status',private.effective_invoice_status(i.status,i.due_date));
   END IF;
   RAISE EXCEPTION 'Ovaj identifikator bankarske transakcije vec je evidentiran za druge podatke.';
 END IF;
 IF i.status NOT IN ('issued','overdue') THEN RAISE EXCEPTION 'Racun nije otvoren za uplatu.'; END IF;
 IF p_amount>remaining THEN RAISE EXCEPTION 'Uplata je veca od preostalog dugovanja.'; END IF;
 INSERT INTO public.host_invoice_payments(invoice_id,amount,payment_method,payment_reference,paid_at,recorded_by,notes)
 VALUES(i.id,p_amount,'bank_transfer',ref,bank_time,auth.uid(),nullif(btrim(p_notes),''));
 remaining:=remaining-p_amount;
 IF remaining=0 THEN
   UPDATE public.host_invoices SET status='paid',paid_at=(SELECT max(p.paid_at) FROM public.host_invoice_payments p WHERE p.invoice_id=i.id) WHERE id=i.id;
   INSERT INTO public.notifications(user_id,type,title,message,is_read) VALUES(i.host_id,'invoice_paid','Obracun je placen',format('Uplata za obracun %s je evidentirana. Dugovanje je izmireno.',i.invoice_number),false);
 END IF;
 INSERT INTO public.explore_admin_log(admin_id,action,entity_type,entity_id,metadata)
 VALUES(auth.uid(),'record_invoice_payment','finance',i.id,jsonb_build_object('amount',p_amount,'currency',i.currency,'remaining',remaining,'payment_reference',ref,'payment_date',(bank_time AT TIME ZONE 'Europe/Belgrade')::date));
 RETURN jsonb_build_object('remaining',remaining,'already_recorded',false,'status',CASE WHEN remaining=0 THEN 'paid' ELSE private.effective_invoice_status(i.status,i.due_date) END);
END; $$;
CREATE OR REPLACE FUNCTION public.admin_record_invoice_payment(p_invoice_id uuid,p_amount numeric,p_payment_reference text,p_notes text DEFAULT NULL)
RETURNS numeric LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 SELECT (public.admin_record_invoice_payment_at(p_invoice_id,p_amount,p_payment_reference,NULL,p_notes)->>'remaining')::numeric
$$;
REVOKE ALL ON FUNCTION public.admin_preview_monthly_finances(date),public.get_my_host_commission_history(integer,integer),public.admin_record_invoice_payment_at(uuid,numeric,text,date,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.admin_preview_monthly_finances(date),public.get_my_host_commission_history(integer,integer),public.admin_record_invoice_payment_at(uuid,numeric,text,date,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_issue_host_invoice(p_invoice_id uuid, p_invoice_number text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_invoice public.host_invoices%ROWTYPE;
    v_due_date date;
    v_issuer jsonb;
    v_recipient jsonb;
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM public.profiles
        WHERE id = auth.uid()
        AND is_admin = true
        AND account_status = 'active'
    ) THEN
        RAISE EXCEPTION
        'Nemate administratorsku dozvolu.';
    END IF;

    IF NULLIF(trim(p_invoice_number), '') IS NULL OR char_length(trim(p_invoice_number))>80 OR p_invoice_number ~ '[[:cntrl:]]' THEN
        RAISE EXCEPTION 'Unesite ispravan broj racuna (do 80 znakova).';
    END IF;

    SELECT *
    INTO v_invoice
    FROM public.host_invoices
    WHERE id = p_invoice_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Racun nije pronadjen.';
    END IF;

    IF v_invoice.status <> 'draft' THEN
        RAISE EXCEPTION 'Racun vise nije u nacrtu.';
    END IF;

    IF v_invoice.total_commission <= 0 THEN
        RAISE EXCEPTION 'Obracun nema iznos za naplatu.';
    END IF;

    -- Reconcile the draft against the immutable commission ledger before issuing.
    IF NOT EXISTS (
        SELECT 1 FROM public.host_invoice_items x JOIN public.booking_commissions c ON c.id=x.commission_id
        WHERE x.invoice_id=v_invoice.id AND x.is_active
        HAVING count(*)=v_invoice.completed_bookings
        AND count(*) FILTER(WHERE c.is_free_booking)=v_invoice.free_bookings
        AND sum(c.booking_amount)=v_invoice.total_booking_amount
        AND sum(c.commission_amount)=v_invoice.total_commission
        AND bool_and(c.host_id=v_invoice.host_id AND c.currency=v_invoice.currency
          AND date_trunc('month',c.completed_at AT TIME ZONE 'Europe/Belgrade')::date=v_invoice.billing_month)
    ) OR EXISTS (
        SELECT 1 FROM public.booking_commissions c
        WHERE c.host_id=v_invoice.host_id AND c.currency=v_invoice.currency
        AND c.completed_at>=v_invoice.billing_month::timestamp AT TIME ZONE 'Europe/Belgrade'
        AND c.completed_at<(v_invoice.billing_month+interval '1 month')::timestamp AT TIME ZONE 'Europe/Belgrade'
        AND NOT EXISTS(SELECT 1 FROM public.host_invoice_items x WHERE x.commission_id=c.id AND x.invoice_id=v_invoice.id AND x.is_active)
    ) THEN RAISE EXCEPTION 'Nacrt nije uskladjen sa provizijama. Ponovo generisite obracun za ovaj mesec.'; END IF;

    SELECT details INTO v_issuer FROM private.invoice_issuer_settings WHERE currency=v_invoice.currency;
    SELECT details INTO v_recipient FROM private.host_billing_details WHERE host_id=v_invoice.host_id;
    IF v_issuer IS NULL THEN RAISE EXCEPTION 'Prvo unesite podatke izdavaoca za valutu racuna.'; END IF;
    IF v_recipient IS NULL THEN RAISE EXCEPTION 'Domacin mora uneti podatke za fakturisanje.'; END IF;
    v_due_date :=
        (now() AT TIME ZONE 'Europe/Belgrade')::date + 15;

    UPDATE public.host_invoices
    SET
        invoice_number = trim(p_invoice_number),
        status = 'issued',
        issued_at = now(),
        due_date = v_due_date,
        issuer_snapshot = v_issuer,
        recipient_snapshot = v_recipient,
        issued_by = auth.uid(),
        item_snapshot = (SELECT coalesce(jsonb_agg(jsonb_build_object('booking_number',c.booking_number,'completed_at',c.completed_at,'booking_amount',c.booking_amount,'commission_rate',c.commission_rate,'commission_amount',c.commission_amount,'booking_category',b.booking_category,'title',p.title) ORDER BY c.booking_number),'[]'::jsonb) FROM public.host_invoice_items x JOIN public.booking_commissions c ON c.id=x.commission_id LEFT JOIN public.bookings b ON b.id=c.booking_id LEFT JOIN public.packages p ON p.id=b.package_id WHERE x.invoice_id=v_invoice.id AND x.is_active)
    WHERE id = p_invoice_id;

    INSERT INTO public.notifications (
        user_id,
        type,
        title,
        message,
        is_read
    )
    VALUES (
        v_invoice.host_id,
        'invoice_issued',
        'Novi mesecni racun',
        format(
            'Vas racun %s iznosi %s %s. Rok za uplatu: %s.',
            trim(p_invoice_number),
            v_invoice.total_commission,
            v_invoice.currency,
            to_char(v_due_date, 'DD.MM.YYYY.')
        ),
        false
    );
    INSERT INTO public.explore_admin_log(admin_id,action,entity_type,entity_id,metadata)
 VALUES(auth.uid(),'issue_invoice','finance',p_invoice_id,jsonb_build_object('invoice_number',trim(p_invoice_number),'currency',v_invoice.currency,'amount',v_invoice.total_commission));
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_get_host_invoices()
 RETURNS TABLE(invoice_id uuid, host_id uuid, host_name text, username text, billing_month date, invoice_number text, currency text, total_booking_amount numeric, total_commission numeric, completed_bookings integer, free_bookings integer, paid_amount numeric, remaining_amount numeric, status text, issued_at timestamp with time zone, due_date date, paid_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM public.profiles p
        WHERE p.id = auth.uid()
        AND p.is_admin = true
        AND p.account_status = 'active'
    ) THEN
        RAISE EXCEPTION
        'Nemate administratorsku dozvolu.';
    END IF;

    RETURN QUERY
    SELECT
        i.id,
        i.host_id,
        p.full_name::text,
        p.username::text,
        i.billing_month,
        i.invoice_number,
        i.currency,
        i.total_booking_amount,
        i.total_commission,
        i.completed_bookings,
        i.free_bookings,
        COALESCE(pay.total_paid, 0),
        CASE WHEN i.status='cancelled' THEN 0 ELSE GREATEST(i.total_commission-COALESCE(pay.total_paid,0),0) END,
        private.effective_invoice_status(i.status,i.due_date),
        i.issued_at,
        i.due_date,
        i.paid_at
    FROM public.host_invoices i
    LEFT JOIN public.profiles p
        ON p.id = i.host_id
    LEFT JOIN LATERAL (
        SELECT SUM(hp.amount) AS total_paid
        FROM public.host_invoice_payments hp
        WHERE hp.invoice_id = i.id
    ) pay ON true
    ORDER BY i.billing_month DESC, i.created_at DESC;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_invoice_document(p_invoice_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE i public.host_invoices%ROWTYPE; is_admin boolean; pay numeric;
BEGIN
 SELECT p.is_admin INTO is_admin FROM public.profiles p WHERE p.id=auth.uid() AND p.account_status='active';
 IF NOT FOUND THEN RAISE EXCEPTION 'Nemate dozvolu.'; END IF;
 SELECT * INTO i FROM public.host_invoices WHERE id=p_invoice_id;
 IF NOT FOUND OR (is_admin IS NOT TRUE AND (i.host_id<>auth.uid() OR i.status='draft')) THEN RAISE EXCEPTION 'Racun nije dostupan.'; END IF;
 SELECT coalesce(sum(amount),0) INTO pay FROM public.host_invoice_payments WHERE invoice_id=i.id;
 RETURN to_jsonb(i)||jsonb_build_object('status',private.effective_invoice_status(i.status,i.due_date),'paid_amount',pay,'remaining_amount',CASE WHEN i.status='cancelled' THEN 0 ELSE greatest(i.total_commission-pay,0) END,
 'items',coalesce(i.item_snapshot,(SELECT jsonb_agg(jsonb_build_object('booking_number',c.booking_number,'completed_at',c.completed_at,'booking_amount',c.booking_amount,'commission_rate',c.commission_rate,'commission_amount',c.commission_amount,'booking_category',b.booking_category,'title',p.title) ORDER BY c.booking_number) FROM public.host_invoice_items x JOIN public.booking_commissions c ON c.id=x.commission_id LEFT JOIN public.bookings b ON b.id=c.booking_id LEFT JOIN public.packages p ON p.id=b.package_id WHERE x.invoice_id=i.id),'[]'::jsonb),
 'payments',coalesce((SELECT jsonb_agg(jsonb_build_object('amount',x.amount,'paid_at',x.paid_at,'reference',x.payment_reference) ORDER BY x.paid_at) FROM public.host_invoice_payments x WHERE x.invoice_id=i.id),'[]'::jsonb));
END; $function$;

