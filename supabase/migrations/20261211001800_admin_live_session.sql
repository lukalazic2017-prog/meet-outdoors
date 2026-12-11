-- Require a live Auth session for privileged administrator access.
-- Supabase JWT session_id identifies auth.sessions.id. Never trust user metadata.
CREATE OR REPLACE FUNCTION private.phase1_active_admin()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
 SELECT EXISTS (
 SELECT 1 FROM public.profiles p JOIN auth.users u ON u.id=p.id
 JOIN auth.sessions s ON s.user_id=u.id
 WHERE p.id=auth.uid() AND p.is_admin IS TRUE AND p.account_status='active'
 AND u.email_confirmed_at IS NOT NULL AND u.is_anonymous IS NOT TRUE
 AND s.id=CASE WHEN (auth.jwt()->>'session_id') ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN (auth.jwt()->>'session_id')::uuid ELSE NULL END
 AND (s.not_after IS NULL OR s.not_after>now())
 );
$$;
-- Remove redundant EXECUTE grants on all existing application trigger functions.
DO $$
DECLARE f record;
BEGIN
 FOR f IN SELECT n.nspname,p.proname,pg_get_function_identity_arguments(p.oid) args
 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE n.nspname IN('public','private','marketplace_monitor_private') AND p.prorettype='trigger'::regtype
 AND (has_function_privilege('anon',p.oid,'execute') OR has_function_privilege('authenticated',p.oid,'execute'))
 LOOP
 EXECUTE format('REVOKE EXECUTE ON FUNCTION %I.%I(%s) FROM PUBLIC,anon,authenticated',f.nspname,f.proname,f.args);
 END LOOP;
END; $$;

CREATE OR REPLACE FUNCTION private.current_user_can_read_booking(target_user_id uuid, target_host_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=auth.uid() AND p.account_status='active' AND (p.id=target_user_id OR p.id=target_host_id OR private.phase1_active_admin()))
$function$;

CREATE OR REPLACE FUNCTION public.admin_get_host_invoices()
 RETURNS TABLE(invoice_id uuid, host_id uuid, host_name text, username text, billing_month date, invoice_number text, currency text, total_booking_amount numeric, total_commission numeric, completed_bookings integer, free_bookings integer, paid_amount numeric, remaining_amount numeric, status text, issued_at timestamp with time zone, due_date date, paid_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
    IF NOT private.phase1_active_admin() THEN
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

CREATE OR REPLACE FUNCTION public.admin_moderate_package_review(p_review_id bigint, p_status text, p_reason text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_admin_id uuid := auth.uid();
    v_previous_status text;
    v_reason text;
BEGIN

    IF NOT private.phase1_active_admin() THEN
        RAISE EXCEPTION
            'Nemate administratorsku dozvolu.';
    END IF;

    IF p_status IS NULL
       OR p_status NOT IN ('published', 'hidden')
    THEN
        RAISE EXCEPTION 'Status nije validan.';
    END IF;

    v_reason := nullif(btrim(p_reason), '');

    IF v_reason IS NULL
       OR char_length(v_reason) NOT BETWEEN 10 AND 2000
    THEN
        RAISE EXCEPTION
            'Obrazlozenje mora imati od 10 do 2000 karaktera.';
    END IF;

    SELECT moderation_status
    INTO v_previous_status
    FROM public.package_reviews
    WHERE id = p_review_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Recenzija nije pronadjena.';
    END IF;

    IF v_previous_status = p_status THEN
        RETURN p_status;
    END IF;

    UPDATE public.package_reviews
    SET
        moderation_status = p_status,
        moderation_reason = v_reason,
        moderated_by = v_admin_id,
        moderated_at = clock_timestamp(),
        updated_at = clock_timestamp()
    WHERE id = p_review_id;

    INSERT INTO public.package_review_moderation_log (
        review_id,
        admin_id,
        previous_status,
        new_status,
        reason
    )
    VALUES (
        p_review_id,
        v_admin_id,
        v_previous_status,
        p_status,
        v_reason
    );

    RETURN p_status;

END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_get_invoice_issuers()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
 IF NOT private.phase1_active_admin() THEN RAISE EXCEPTION 'Nemate administratorsku dozvolu.'; END IF;
 RETURN coalesce((SELECT jsonb_object_agg(currency,details) FROM private.invoice_issuer_settings),'{}'::jsonb);
END; $function$;

CREATE OR REPLACE FUNCTION public.admin_save_invoice_issuer(p_currency text, p_details jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
 IF NOT private.phase1_active_admin() THEN RAISE EXCEPTION 'Nemate administratorsku dozvolu.'; END IF;
 IF p_currency IS NULL OR p_currency NOT IN ('EUR','RSD') THEN RAISE EXCEPTION 'Neispravna valuta.'; END IF;
 INSERT INTO private.invoice_issuer_settings(currency,details) VALUES(p_currency,private.sanitize_billing_details(p_details,true))
 ON CONFLICT(currency) DO UPDATE SET details=excluded.details,updated_at=now();
END; $function$;

CREATE OR REPLACE FUNCTION public.get_invoice_document(p_invoice_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE i public.host_invoices%ROWTYPE; is_admin boolean; pay numeric;
BEGIN
 SELECT private.phase1_active_admin() INTO is_admin FROM public.profiles p WHERE p.id=auth.uid() AND p.account_status='active';
 IF NOT FOUND THEN RAISE EXCEPTION 'Nemate dozvolu.'; END IF;
 SELECT * INTO i FROM public.host_invoices WHERE id=p_invoice_id;
 IF NOT FOUND OR (is_admin IS NOT TRUE AND (i.host_id<>auth.uid() OR i.status='draft')) THEN RAISE EXCEPTION 'Racun nije dostupan.'; END IF;
 SELECT coalesce(sum(amount),0) INTO pay FROM public.host_invoice_payments WHERE invoice_id=i.id;
 RETURN to_jsonb(i)||jsonb_build_object('status',private.effective_invoice_status(i.status,i.due_date),'paid_amount',pay,'remaining_amount',CASE WHEN i.status='cancelled' THEN 0 ELSE greatest(i.total_commission-pay,0) END,
 'items',coalesce(i.item_snapshot,(SELECT jsonb_agg(jsonb_build_object('booking_number',c.booking_number,'completed_at',c.completed_at,'booking_amount',c.booking_amount,'commission_rate',c.commission_rate,'commission_amount',c.commission_amount,'booking_category',b.booking_category,'title',p.title) ORDER BY c.booking_number) FROM public.host_invoice_items x JOIN public.booking_commissions c ON c.id=x.commission_id LEFT JOIN public.bookings b ON b.id=c.booking_id LEFT JOIN public.packages p ON p.id=b.package_id WHERE x.invoice_id=i.id),'[]'::jsonb),
 'payments',coalesce((SELECT jsonb_agg(jsonb_build_object('amount',x.amount,'paid_at',x.paid_at,'reference',x.payment_reference) ORDER BY x.paid_at) FROM public.host_invoice_payments x WHERE x.invoice_id=i.id),'[]'::jsonb));
END; $function$;

CREATE OR REPLACE FUNCTION public.admin_get_booking_disputes()
 RETURNS TABLE(dispute_id uuid, booking_id uuid, dispute_type text, dispute_status text, booking_status text, host_id uuid, host_name text, host_username text, user_id uuid, user_name text, user_username text, guests integer, total_amount numeric, currency text, scheduled_start_at timestamp with time zone, scheduled_end_at timestamp with time zone, host_outcome text, user_outcome text, qr_checked_in_at timestamp with time zone, resolution text, created_at timestamp with time zone, resolved_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN

    IF NOT private.phase1_active_admin() THEN
        RAISE EXCEPTION 'Nemate administratorsku dozvolu.';
    END IF;

    RETURN QUERY
    SELECT
        d.id,
        b.id,
        d.dispute_type,
        d.status,
        b.status,
        b.host_id,
        h.full_name::text,
        h.username::text,
        b.user_id,
        u.full_name::text,
        u.username::text,
        b.guests::integer,
        b.total_amount::numeric,
        b.currency::text,
        b.scheduled_start_at,
        b.scheduled_end_at,
        hc.outcome,
        uc.outcome,
        qt.used_at,
        d.resolution,
        d.created_at,
        d.resolved_at

    FROM public.booking_disputes d

    JOIN public.bookings b
        ON b.id = d.booking_id

    LEFT JOIN public.profiles h
        ON h.id = b.host_id

    LEFT JOIN public.profiles u
        ON u.id = b.user_id

    LEFT JOIN public.booking_completion_confirmations hc
        ON hc.booking_id = b.id
        AND hc.participant_role = 'host'
        AND hc.confirmed_by = b.host_id
        AND hc.confirmed_at >= b.scheduled_end_at

    LEFT JOIN public.booking_completion_confirmations uc
        ON uc.booking_id = b.id
        AND uc.participant_role = 'user'
        AND uc.confirmed_by = b.user_id
        AND uc.confirmed_at >= b.scheduled_end_at

    LEFT JOIN public.booking_checkin_tokens qt
        ON qt.booking_id = b.id
        AND qt.used_by = b.host_id

    ORDER BY
        CASE d.status
            WHEN 'open' THEN 1
            WHEN 'under_review' THEN 2
            ELSE 3
        END,
        d.created_at DESC;

END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_get_booking_dispute_details(p_dispute_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_admin_id uuid := auth.uid();
    v_result jsonb;
BEGIN

    IF NOT private.phase1_active_admin() THEN
        RAISE EXCEPTION
            'Nemate administratorsku dozvolu.';
    END IF;

    SELECT jsonb_build_object(

        'dispute', jsonb_build_object(
            'id', d.id,
            'type', d.dispute_type,
            'status', d.status,
            'resolution', d.resolution,
            'admin_notes', d.admin_notes,
            'created_at', d.created_at,
            'resolved_at', d.resolved_at,
            'resolved_by', d.resolved_by
        ),

        'booking', jsonb_build_object(
            'id', b.id,
            'package_id', b.package_id,
            'status', b.status,
            'guests', b.guests,
            'total_amount', b.total_amount,
            'currency', b.currency,
            'scheduled_start_at', b.scheduled_start_at,
            'scheduled_end_at', b.scheduled_end_at
        ),

        'host', jsonb_build_object(
            'id', b.host_id,
            'full_name', h.full_name,
            'username', h.username,
            'phone', hp.phone,
            'outcome', hc.outcome,
            'reason', hc.reason,
            'confirmed_at', hc.confirmed_at
        ),

        'user', jsonb_build_object(
            'id', b.user_id,
            'full_name', u.full_name,
            'username', u.username,
            'booking_first_name', b.first_name,
            'booking_last_name', b.last_name,
            'phone', up.phone,
            'booking_phone', b.phone,
            'email', b.email,
            'outcome', uc.outcome,
            'reason', uc.reason,
            'confirmed_at', uc.confirmed_at
        ),

        'checkin', jsonb_build_object(
            'verified', coalesce(
                qt.used_at IS NOT NULL
                AND qt.used_by = b.host_id,
                false
            ),
            'checked_in_at', qt.used_at,
            'checked_in_by', qt.used_by
        )

    )
    INTO v_result

    FROM public.booking_disputes d

    JOIN public.bookings b
        ON b.id = d.booking_id

    LEFT JOIN public.profiles h
        ON h.id = b.host_id

    LEFT JOIN public.profiles u
        ON u.id = b.user_id

    LEFT JOIN public.profile_private_contacts hp
        ON hp.profile_id = b.host_id

    LEFT JOIN public.profile_private_contacts up
        ON up.profile_id = b.user_id

    LEFT JOIN public.booking_completion_confirmations hc
        ON hc.booking_id = b.id
        AND hc.participant_role = 'host'
        AND hc.confirmed_by = b.host_id
        AND hc.confirmed_at >= b.scheduled_end_at

    LEFT JOIN public.booking_completion_confirmations uc
        ON uc.booking_id = b.id
        AND uc.participant_role = 'user'
        AND uc.confirmed_by = b.user_id
        AND uc.confirmed_at >= b.scheduled_end_at

    LEFT JOIN public.booking_checkin_tokens qt
        ON qt.booking_id = b.id

    WHERE d.id = p_dispute_id;

    IF v_result IS NULL THEN
        RAISE EXCEPTION 'Spor nije pronadjen.';
    END IF;

    INSERT INTO public.booking_dispute_access_log (
        dispute_id,
        admin_id,
        action
    )
    VALUES (
        p_dispute_id,
        v_admin_id,
        'view_private_contacts'
    );

    RETURN v_result;

END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_start_booking_dispute_review(p_dispute_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_admin_id uuid := auth.uid();
    v_status text;
BEGIN

    IF NOT private.phase1_active_admin() THEN
        RAISE EXCEPTION
            'Nemate administratorsku dozvolu.';
    END IF;

    SELECT status
    INTO v_status
    FROM public.booking_disputes
    WHERE id = p_dispute_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Spor nije pronadjen.';
    END IF;

    IF v_status = 'resolved' THEN
        RAISE EXCEPTION 'Spor je vec resen.';
    END IF;

    IF v_status = 'under_review' THEN
        RETURN 'under_review';
    END IF;

    UPDATE public.booking_disputes
    SET
        status = 'under_review',
        updated_at = clock_timestamp()
    WHERE id = p_dispute_id;

    INSERT INTO public.booking_dispute_access_log (
        dispute_id,
        admin_id,
        action,
        metadata
    )
    VALUES (
        p_dispute_id,
        v_admin_id,
        'start_review',
        jsonb_build_object(
            'previous_status', v_status,
            'new_status', 'under_review'
        )
    );

    RETURN 'under_review';

END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_resolve_booking_dispute(p_dispute_id uuid, p_resolution text, p_admin_notes text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_admin_id uuid := auth.uid();
    v_booking_id uuid;
    v_booking public.bookings%ROWTYPE;
    v_dispute public.booking_disputes%ROWTYPE;
    v_notes text;
    v_title text;
    v_message text;
BEGIN

    IF NOT private.phase1_active_admin() THEN
        RAISE EXCEPTION
            'Nemate administratorsku dozvolu.';
    END IF;

    IF p_resolution IS NULL
       OR p_resolution NOT IN (
           'completed', 'not_completed'
       )
    THEN
        RAISE EXCEPTION 'Odluka nije validna.';
    END IF;

    v_notes := nullif(btrim(p_admin_notes), '');

    IF v_notes IS NULL
       OR char_length(v_notes) NOT BETWEEN 20 AND 5000
    THEN
        RAISE EXCEPTION
            'Obrazlozenje mora imati od 20 do 5000 karaktera.';
    END IF;

    SELECT booking_id
    INTO v_booking_id
    FROM public.booking_disputes
    WHERE id = p_dispute_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Spor nije pronadjen.';
    END IF;

    SELECT *
    INTO v_booking
    FROM public.bookings
    WHERE id = v_booking_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Rezervacija nije pronadjena.';
    END IF;

    SELECT *
    INTO v_dispute
    FROM public.booking_disputes
    WHERE id = p_dispute_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Spor nije pronadjen.';
    END IF;

    IF v_dispute.status = 'resolved' THEN
        RAISE EXCEPTION 'Spor je vec resen.';
    END IF;

    IF v_dispute.status <> 'under_review' THEN
        RAISE EXCEPTION
            'Prvo preuzmite spor u obradu.';
    END IF;

    IF v_booking.status NOT IN (
        'approved', 'confirmed'
    ) THEN
        RAISE EXCEPTION
            'Rezervacija nije u odgovarajucem statusu.';
    END IF;

    IF v_booking.scheduled_end_at IS NULL
       OR clock_timestamp() < v_booking.scheduled_end_at
    THEN
        RAISE EXCEPTION
            'Termin avanture jos nije zavrsen.';
    END IF;

    UPDATE public.booking_disputes
    SET
        status = 'resolved',
        resolution = p_resolution,
        admin_notes = v_notes,
        resolved_by = v_admin_id,
        resolved_at = clock_timestamp(),
        updated_at = clock_timestamp()
    WHERE id = p_dispute_id;

    UPDATE public.bookings
    SET status = p_resolution
    WHERE id = v_booking_id;

    INSERT INTO public.booking_dispute_access_log (
        dispute_id,
        admin_id,
        action,
        metadata
    )
    VALUES (
        p_dispute_id,
        v_admin_id,
        'resolve_dispute',
        jsonb_build_object(
            'resolution', p_resolution,
            'previous_booking_status', v_booking.status
        )
    );

    v_title := 'Spor je resen';

    IF p_resolution = 'completed' THEN

        v_message :=
            'Nakon provere, administrator je utvrdio da je avantura realizovana.';

    ELSE

        v_message :=
            'Nakon provere, administrator je utvrdio da avantura nije realizovana.';

    END IF;

    INSERT INTO public.notifications (
        user_id,
        type,
        title,
        message,
        booking_id,
        is_read
    )
    VALUES
    (
        v_booking.host_id,
        'booking_dispute_resolved',
        v_title,
        v_message,
        v_booking_id,
        false
    ),
    (
        v_booking.user_id,
        'booking_dispute_resolved',
        v_title,
        v_message,
        v_booking_id,
        false
    );

    RETURN p_resolution;

END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_moderate_host_reply(p_review_id bigint, p_status text, p_reason text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_admin_id uuid := auth.uid();
    v_review public.package_reviews%ROWTYPE;
    v_reason text;
BEGIN

    IF NOT private.phase1_active_admin() THEN
        RAISE EXCEPTION
            'Nemate administratorsku dozvolu.';
    END IF;

    IF p_status IS NULL
       OR p_status NOT IN ('published', 'hidden')
    THEN
        RAISE EXCEPTION 'Status nije validan.';
    END IF;

    v_reason := nullif(btrim(p_reason), '');

    IF v_reason IS NULL
       OR char_length(v_reason) NOT BETWEEN 10 AND 2000
    THEN
        RAISE EXCEPTION
            'Obrazlozenje mora imati od 10 do 2000 karaktera.';
    END IF;

    SELECT *
    INTO v_review
    FROM public.package_reviews
    WHERE id = p_review_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Recenzija nije pronadjena.';
    END IF;

    IF v_review.host_reply IS NULL THEN
        RAISE EXCEPTION
            'Domacin nije odgovorio na recenziju.';
    END IF;

    IF v_review.host_reply_status = p_status THEN
        RETURN p_status;
    END IF;

    UPDATE public.package_reviews
    SET
        host_reply_status = p_status,
        host_reply_moderation_reason = v_reason,
        host_reply_moderated_by = v_admin_id,
        host_reply_moderated_at = clock_timestamp(),
        updated_at = clock_timestamp()
    WHERE id = p_review_id;

    INSERT INTO public.package_review_moderation_log (
        review_id,
        admin_id,
        previous_status,
        new_status,
        reason,
        moderation_target
    )
    VALUES (
        p_review_id,
        v_admin_id,
        v_review.host_reply_status,
        p_status,
        v_reason,
        'host_reply'
    );

    RETURN p_status;

END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_get_package_reviews(p_status text DEFAULT 'all'::text, p_limit integer DEFAULT 50, p_offset integer DEFAULT 0)
 RETURNS SETOF jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN

    IF NOT private.phase1_active_admin() THEN
        RAISE EXCEPTION
            'Nemate administratorsku dozvolu.';
    END IF;

    IF p_status IS NULL OR p_status NOT IN (
        'all', 'published', 'hidden', 'hidden_reply'
    ) THEN
        RAISE EXCEPTION 'Filter nije validan.';
    END IF;

    RETURN QUERY

    SELECT jsonb_build_object(

        'id', r.id,
        'booking_id', r.booking_id,
        'package_id', r.package_id,

        'user_id', r.user_id,
        'user_name', u.full_name,
        'user_username', u.username,

        'host_id', r.host_id,
        'host_name', h.full_name,
        'host_username', h.username,

        'rating', r.rating,
        'review', r.review,
        'created_at', r.created_at,
        'updated_at', r.updated_at,

        'host_reply', r.host_reply,
        'host_replied_at', r.host_replied_at,
        'host_reply_status', r.host_reply_status,

        'moderation_status', r.moderation_status,
        'moderation_reason', r.moderation_reason,
        'moderated_by', r.moderated_by,
        'moderated_at', r.moderated_at,

        'host_reply_moderation_reason',
            r.host_reply_moderation_reason,

        'host_reply_moderated_by',
            r.host_reply_moderated_by,

        'host_reply_moderated_at',
            r.host_reply_moderated_at,

        'is_verified', EXISTS (
            SELECT 1
            FROM public.bookings b
            WHERE b.id = r.booking_id
            AND b.user_id = r.user_id
            AND b.host_id = r.host_id
            AND b.package_id = r.package_id
            AND b.status = 'completed'
            AND b.scheduled_end_at <= now()
        ),

        'moderation_history', coalesce(
            (
                SELECT jsonb_agg(
                    jsonb_build_object(
                        'admin_id', l.admin_id,
                        'target', l.moderation_target,
                        'previous_status', l.previous_status,
                        'new_status', l.new_status,
                        'reason', l.reason,
                        'created_at', l.created_at
                    )
                    ORDER BY l.created_at DESC, l.id DESC
                )
                FROM public.package_review_moderation_log l
                WHERE l.review_id = r.id
            ),
            '[]'::jsonb
        )

    )

    FROM public.package_reviews r

    LEFT JOIN public.profiles u
        ON u.id = r.user_id

    LEFT JOIN public.profiles h
        ON h.id = r.host_id

    WHERE (
        p_status = 'all'
        OR r.moderation_status = p_status
        OR (
            p_status = 'hidden_reply'
            AND r.host_reply_status = 'hidden'
        )
    )

    ORDER BY r.created_at DESC NULLS LAST, r.id DESC

    LIMIT greatest(
        1,
        least(coalesce(p_limit, 50), 100)
    )

    OFFSET greatest(coalesce(p_offset, 0), 0);

END;
$function$;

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
    IF NOT private.phase1_active_admin() THEN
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

CREATE OR REPLACE FUNCTION public.admin_void_host_invoice(p_invoice_id uuid, p_reason text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE i public.host_invoices%ROWTYPE; new_id uuid; reason text:=nullif(btrim(p_reason),'');
BEGIN
 IF NOT private.phase1_active_admin() THEN RAISE EXCEPTION 'Nemate administratorsku dozvolu.'; END IF;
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
END; $function$;

CREATE OR REPLACE FUNCTION public.admin_invoice_email_allowed()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT private.phase1_active_admin()
$function$;

CREATE OR REPLACE FUNCTION public.admin_host_booking_readiness()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
 IF NOT private.phase1_active_admin() THEN RAISE EXCEPTION 'Nemate administratorsku dozvolu.'; END IF;
 RETURN coalesce((SELECT jsonb_agg(jsonb_build_object(
 'host_id',p.id,'name',p.full_name,'username',p.username,
 'profile_complete',private.is_profile_complete(p.id),'legal_accepted',private.booking_legal_ready(p.id),
 'commercial_accepted',EXISTS(SELECT 1 FROM private.host_commercial_acceptances WHERE host_id=p.id AND version='2026-12-07-v1'),
 'ready',private.host_ready_for_bookings(p.id),
 'listings',coalesce((SELECT jsonb_agg(to_jsonb(s) ORDER BY s.category,s.resource_id) FROM private.host_booking_listing_status(p.id) s),'[]'::jsonb))
 ORDER BY p.full_name,p.id) FROM public.profiles p WHERE p.role='host' AND p.account_status='active'),'[]'::jsonb);
END; $function$;

CREATE OR REPLACE FUNCTION public.admin_record_invoice_payment_at(p_invoice_id uuid, p_amount numeric, p_payment_reference text, p_payment_date date, p_notes text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE i public.host_invoices%ROWTYPE; previous public.host_invoice_payments%ROWTYPE; paid numeric;
 remaining numeric; ref text:=nullif(btrim(p_payment_reference),''); bank_time timestamptz;
BEGIN
 IF NOT private.phase1_active_admin() THEN RAISE EXCEPTION 'Nemate administratorsku dozvolu.'; END IF;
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
END; $function$;

CREATE OR REPLACE FUNCTION public.admin_preview_monthly_finances(p_month date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE month_start date; period_start timestamptz; period_end timestamptz; groups jsonb;
BEGIN
 IF NOT private.phase1_active_admin() THEN RAISE EXCEPTION 'Nemate administratorsku dozvolu.'; END IF;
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
END; $function$;
