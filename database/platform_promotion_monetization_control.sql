CREATE TABLE public.platform_monetization (
 id boolean PRIMARY KEY DEFAULT true CHECK(id),
 commission_enabled boolean NOT NULL DEFAULT false,
 updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.platform_monetization ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.platform_monetization FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.platform_monetization TO anon,authenticated;
CREATE POLICY platform_monetization_read ON public.platform_monetization FOR SELECT TO anon,authenticated USING (true);
INSERT INTO public.platform_monetization(id,commission_enabled) VALUES(true,false);
ALTER TABLE public.bookings ADD COLUMN promotion_free boolean NOT NULL DEFAULT false;
ALTER TABLE public.booking_commissions ADD COLUMN promotion_free boolean NOT NULL DEFAULT false;
ALTER TABLE public.booking_commissions ADD CONSTRAINT promo_no_commission CHECK(NOT promotion_free OR (is_free_booking AND commission_rate=0));
-- Existing completed ledger entries are not changed; open reservations are grandfathered.
UPDATE public.bookings SET promotion_free=true WHERE status NOT IN ('completed','cancelled','rejected','expired','not_completed');
CREATE FUNCTION private.snapshot_promotion_free() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
BEGIN
 IF TG_OP='INSERT' THEN
   SELECT NOT commission_enabled INTO NEW.promotion_free FROM public.platform_monetization WHERE id;
   NEW.promotion_free:=coalesce(NEW.promotion_free,true);
 ELSIF NEW.promotion_free IS DISTINCT FROM OLD.promotion_free THEN
   RAISE EXCEPTION 'Commission policy is immutable';
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.snapshot_promotion_free() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER zzzzzz_snapshot_promotion_free BEFORE INSERT OR UPDATE OF promotion_free ON public.bookings FOR EACH ROW EXECUTE FUNCTION private.snapshot_promotion_free();
CREATE FUNCTION private.ceo_monetization_status() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
DECLARE state jsonb;
BEGIN
 IF NOT private.phase1_active_admin() THEN RAISE EXCEPTION 'Nemate administratorsku dozvolu.' USING ERRCODE='42501'; END IF;
 SELECT jsonb_build_object('commission_enabled',m.commission_enabled,'updated_at',m.updated_at,'rate',10,'free_bookings',3,'invoice_automation',coalesce((SELECT active FROM cron.job WHERE jobname='meetoutdoors-monthly-invoices'),false),
 'promotion_totals',(SELECT coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) FROM (SELECT currency,count(*) bookings,sum(booking_amount) turnover,round(sum(booking_amount)*0.10,2) hypothetical_commission FROM public.booking_commissions WHERE promotion_free GROUP BY currency) t)) INTO state FROM public.platform_monetization m WHERE id;
 RETURN state;
END $$;
CREATE FUNCTION private.ceo_set_monetization(p_enabled boolean,p_reason text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE old_state boolean;
BEGIN
 IF NOT private.phase1_active_admin() THEN RAISE EXCEPTION 'Nemate administratorsku dozvolu.' USING ERRCODE='42501'; END IF;
 IF p_enabled IS NULL OR length(btrim(coalesce(p_reason,''))) NOT BETWEEN 5 AND 300 THEN RAISE EXCEPTION 'Unesi razlog promene (5–300 znakova).'; END IF;
 SELECT commission_enabled INTO old_state FROM public.platform_monetization WHERE id FOR UPDATE;
 IF old_state IS DISTINCT FROM p_enabled THEN
 UPDATE public.platform_monetization SET commission_enabled=p_enabled,updated_at=now() WHERE id;
 INSERT INTO public.explore_admin_log(admin_id,action,entity_type,metadata) VALUES(auth.uid(),'change_monetization','finance',jsonb_build_object('before',old_state,'after',p_enabled,'reason',btrim(p_reason)));
 END IF;
 RETURN private.ceo_monetization_status();
END $$;
CREATE FUNCTION public.admin_ceo_monetization_status() RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO '' AS $$ SELECT private.ceo_monetization_status(); $$;
CREATE FUNCTION public.admin_ceo_set_monetization(p_enabled boolean,p_reason text) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path TO '' AS $$ SELECT private.ceo_set_monetization(p_enabled,p_reason); $$;
REVOKE ALL ON FUNCTION private.ceo_monetization_status(),private.ceo_set_monetization(boolean,text),public.admin_ceo_monetization_status(),public.admin_ceo_set_monetization(boolean,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.ceo_monetization_status(),private.ceo_set_monetization(boolean,text),public.admin_ceo_monetization_status(),public.admin_ceo_set_monetization(boolean,text) TO authenticated;
CREATE OR REPLACE FUNCTION private.calculate_booking_commission()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_booking_number integer;
    v_commission_rate numeric(5,2);
    v_is_free boolean;
BEGIN
    IF NEW.status IS DISTINCT FROM 'completed'
       OR OLD.status = 'completed'
    THEN
        RETURN NEW;
    END IF;

    -- Zakljucavanje obracuna po domacinu
    PERFORM pg_catalog.pg_advisory_xact_lock(
        pg_catalog.hashtextextended(
            NEW.host_id::text, 0
        )
    );

    -- Zastita od dvostrukog obracuna
    IF EXISTS (
        SELECT 1
        FROM public.booking_commissions
        WHERE booking_id = NEW.id
    ) THEN
        RETURN NEW;
    END IF;

    -- Redni broj realizovane rezervacije
    SELECT COALESCE(MAX(booking_number), 0) + 1
    INTO v_booking_number
    FROM public.booking_commissions
    WHERE host_id = NEW.host_id;

    v_is_free := NEW.promotion_free OR (SELECT count(*) FROM public.booking_commissions WHERE host_id=NEW.host_id AND is_free_booking AND NOT promotion_free) < 3;

    IF v_is_free THEN
        v_commission_rate := 0;
    ELSE
        v_commission_rate := 10;
    END IF;

    INSERT INTO public.booking_commissions (
        booking_id,
        host_id,
        booking_amount,
        currency,
        booking_number,
        commission_rate,
        is_free_booking,
        promotion_free,
        completed_at
    )
    VALUES (
        NEW.id,
        NEW.host_id,
        NEW.total_amount,
        NEW.currency,
        v_booking_number,
        v_commission_rate,
        v_is_free,
        NEW.promotion_free,
        now()
    );

    RETURN NEW;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.get_my_host_finances()
 RETURNS TABLE(currency text, completed_bookings bigint, free_bookings bigint, remaining_free_bookings bigint, total_booking_amount numeric, total_commission numeric, unbilled_commission numeric, total_paid numeric, outstanding_amount numeric, overdue_amount numeric)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_host_id uuid := auth.uid();
BEGIN
    IF v_host_id IS NULL OR NOT EXISTS (
        SELECT 1
        FROM public.profiles p
        WHERE p.id = v_host_id
        AND p.role = 'host'
        AND p.account_status = 'active'
    ) THEN
        RAISE EXCEPTION 'Nemate dozvolu za pristup.';
    END IF;

    RETURN QUERY
    WITH currencies AS (
        SELECT c.currency
        FROM public.booking_commissions c
        WHERE c.host_id = v_host_id

        UNION

        SELECT i.currency
        FROM public.host_invoices i
        WHERE i.host_id = v_host_id
    ),
    commissions AS (
        SELECT
            c.currency,
            COUNT(*) AS bookings,
            COUNT(*) FILTER (
                WHERE c.is_free_booking
            ) AS free_count,
            SUM(c.booking_amount) AS turnover,
            SUM(c.commission_amount) AS commission,
            SUM(c.commission_amount) FILTER (
                WHERE NOT EXISTS (
                    SELECT 1
                    FROM public.host_invoice_items ii
                    JOIN public.host_invoices i
                        ON i.id = ii.invoice_id
                    WHERE ii.commission_id = c.id AND ii.is_active
                    AND i.status IN (
                        'issued', 'overdue', 'paid'
                    )
                )
            ) AS unbilled
        FROM public.booking_commissions c
        WHERE c.host_id = v_host_id
        GROUP BY c.currency
    ),
    invoices AS (
        SELECT
            i.currency,
            SUM(COALESCE(pay.amount, 0)) AS paid,
            SUM(
                GREATEST(
                    i.total_commission
                    - COALESCE(pay.amount, 0), 0
                )
            ) FILTER (
                WHERE i.status IN ('issued', 'overdue')
            ) AS outstanding,
            SUM(
                GREATEST(
                    i.total_commission
                    - COALESCE(pay.amount, 0), 0
                )
            ) FILTER (
                WHERE i.status IN ('issued', 'overdue')
                AND i.due_date <
                    (now() AT TIME ZONE
                    'Europe/Belgrade')::date
            ) AS overdue
        FROM public.host_invoices i
        LEFT JOIN LATERAL (
            SELECT SUM(hp.amount) AS amount
            FROM public.host_invoice_payments hp
            WHERE hp.invoice_id = i.id
        ) pay ON true
        WHERE i.host_id = v_host_id
        AND i.status IN ('issued', 'overdue', 'paid')
        GROUP BY i.currency
    )
    SELECT
        cur.currency,
        COALESCE(c.bookings, 0),
        COALESCE(c.free_count, 0),
        GREATEST(
            3::bigint - (
                SELECT COUNT(*)
                FROM public.booking_commissions bc
                WHERE bc.host_id = v_host_id
                AND bc.is_free_booking AND NOT bc.promotion_free
            ),
            0::bigint
        ),
        COALESCE(c.turnover, 0),
        COALESCE(c.commission, 0),
        COALESCE(c.unbilled, 0),
        COALESCE(i.paid, 0),
        COALESCE(i.outstanding, 0),
        COALESCE(i.overdue, 0)
    FROM currencies cur
    LEFT JOIN commissions c
        ON c.currency = cur.currency
    LEFT JOIN invoices i
        ON i.currency = cur.currency
    ORDER BY cur.currency;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.get_my_host_commission_history(p_limit integer DEFAULT 25, p_offset integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE h uuid:=auth.uid(); entries jsonb;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=h AND role='host' AND account_status='active') THEN RAISE EXCEPTION 'Nemate dozvolu.'; END IF;
 IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 OR p_offset IS NULL OR p_offset<0 THEN RAISE EXCEPTION 'Neispravan opseg.'; END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.booking_number DESC),'[]'::jsonb) INTO entries FROM (
  SELECT c.booking_number,c.completed_at,c.booking_amount,c.currency,c.commission_rate,c.commission_amount,c.is_free_booking,c.promotion_free,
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
  'remaining_free_bookings',greatest(3-(SELECT count(*) FROM public.booking_commissions WHERE host_id=h AND is_free_booking AND NOT promotion_free),0));
END; $function$
;
;
