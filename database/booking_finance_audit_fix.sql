-- Repair finance audit log and record invoice lifecycle actions. No cron changes.
CREATE OR REPLACE FUNCTION public.admin_generate_host_invoices(p_month date)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_count integer;
BEGIN
    IF auth.uid() IS NULL
       OR public.is_current_user_admin()
          IS DISTINCT FROM true
    THEN
        RAISE EXCEPTION
        'Nemate administratorsku dozvolu.';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.profiles
        WHERE id = auth.uid()
        AND account_status = 'active'
        AND is_admin = true
    ) THEN
        RAISE EXCEPTION
        'Administratorski nalog nije aktivan.';
    END IF;

    v_count :=
        public.generate_monthly_host_invoices(p_month);

    INSERT INTO public.explore_admin_log (
        admin_id,
        action,
        entity_type,
        entity_id,
        reason,
        metadata
    )
    VALUES (
        auth.uid(),
        'generate_invoices',
        'finance',
        gen_random_uuid(), -- unique ID of this batch operation
        'Generisanje mesecnih obracuna',
        jsonb_build_object(
            'billing_month', p_month,
            'invoice_count', v_count
        )
    );

    RETURN v_count;
END;
$function$
;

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

    IF NULLIF(trim(p_invoice_number), '') IS NULL THEN
        RAISE EXCEPTION 'Broj racuna je obavezan.';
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
$function$
;

CREATE OR REPLACE FUNCTION public.admin_record_invoice_payment(p_invoice_id uuid, p_amount numeric, p_payment_reference text, p_notes text DEFAULT NULL::text)
 RETURNS numeric
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_invoice public.host_invoices%ROWTYPE;
    v_paid numeric;
    v_remaining numeric;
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

    IF p_amount IS NULL
       OR p_amount <= 0
       OR p_amount > 999999999999.99
       OR p_amount <> round(p_amount, 2)
    THEN
        RAISE EXCEPTION 'Neispravan iznos uplate.';
    END IF;

    IF NULLIF(trim(p_payment_reference), '') IS NULL THEN
        RAISE EXCEPTION
        'Identifikator bankarske transakcije je obavezan.';
    END IF;

    SELECT *
    INTO v_invoice
    FROM public.host_invoices
    WHERE id = p_invoice_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Racun nije pronadjen.';
    END IF;

    IF v_invoice.status NOT IN ('issued', 'overdue') THEN
        RAISE EXCEPTION
        'Racun nije otvoren za uplatu.';
    END IF;

    SELECT COALESCE(SUM(amount), 0)
    INTO v_paid
    FROM public.host_invoice_payments
    WHERE invoice_id = p_invoice_id;

    v_remaining := v_invoice.total_commission - v_paid;

    IF p_amount > v_remaining THEN
        RAISE EXCEPTION
        'Uplata je veca od preostalog dugovanja.';
    END IF;

    INSERT INTO public.host_invoice_payments (
        invoice_id,
        amount,
        payment_method,
        payment_reference,
        recorded_by,
        notes
    )
    VALUES (
        p_invoice_id,
        p_amount,
        'bank_transfer',
        trim(p_payment_reference),
        auth.uid(),
        p_notes
    );

    v_remaining := v_remaining - p_amount;

    IF v_remaining = 0 THEN
        UPDATE public.host_invoices
        SET
            status = 'paid',
            paid_at = now()
        WHERE id = p_invoice_id;
    END IF;

    INSERT INTO public.explore_admin_log(admin_id,action,entity_type,entity_id,metadata)
 VALUES(auth.uid(),'record_invoice_payment','finance',p_invoice_id,jsonb_build_object('amount',p_amount,'currency',v_invoice.currency,'remaining',v_remaining,'payment_reference',trim(p_payment_reference)));
    RETURN v_remaining;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_void_host_invoice(p_invoice_id uuid, p_reason text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE i public.host_invoices%ROWTYPE; new_id uuid; reason text:=nullif(btrim(p_reason),'');
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=auth.uid() AND is_admin AND account_status='active') THEN RAISE EXCEPTION 'Nemate administratorsku dozvolu.'; END IF;
 IF reason IS NULL OR char_length(reason) NOT BETWEEN 10 AND 2000 THEN RAISE EXCEPTION 'Unesite obrazlozenje od 10 do 2000 znakova.'; END IF;
 SELECT * INTO i FROM public.host_invoices WHERE id=p_invoice_id FOR UPDATE;
 IF NOT FOUND OR i.status NOT IN ('issued','overdue') THEN RAISE EXCEPTION 'Samo izdat ili dospeo racun se moze stornirati.'; END IF;
 IF EXISTS(SELECT 1 FROM public.host_invoice_payments WHERE invoice_id=i.id) THEN RAISE EXCEPTION 'Racun sa uplatom zahteva racunovodstvenu korekciju.'; END IF;
 UPDATE public.host_invoices SET status='cancelled',void_reason=reason,voided_at=now(),voided_by=auth.uid() WHERE id=i.id;
 UPDATE public.host_invoice_items SET is_active=false WHERE invoice_id=i.id;
 INSERT INTO public.host_invoices(host_id,billing_month,currency,total_booking_amount,total_commission,completed_bookings,free_bookings,supersedes_invoice_id)
 VALUES(i.host_id,i.billing_month,i.currency,i.total_booking_amount,i.total_commission,i.completed_bookings,i.free_bookings,i.id) RETURNING id INTO new_id;
 INSERT INTO public.host_invoice_items(invoice_id,commission_id) SELECT new_id,commission_id FROM public.host_invoice_items WHERE invoice_id=i.id;
 INSERT INTO public.notifications(user_id,type,title,message,is_read) VALUES(i.host_id,'invoice_cancelled','Obracun je storniran',format('Obracun %s je storniran. Novi obracun ce biti izdat nakon provere.',i.invoice_number),false);
 INSERT INTO public.explore_admin_log(admin_id,action,entity_type,entity_id,reason,metadata)
 VALUES(auth.uid(),'void_invoice','finance',i.id,reason,jsonb_build_object('replacement_invoice_id',new_id,'invoice_number',i.invoice_number));
 RETURN new_id;
END; $function$
;


