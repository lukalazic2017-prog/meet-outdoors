CREATE TABLE private.host_monetization (
 host_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
 mode text NOT NULL CHECK(mode IN ('global','off','custom')),
 rate numeric(5,2) NOT NULL CHECK(rate BETWEEN 0 AND 30),
 free_limit integer NOT NULL CHECK(free_limit BETWEEN 0 AND 10000),
 valid_until date,
 note text NOT NULL CHECK(length(note) BETWEEN 5 AND 500),
 updated_at timestamptz NOT NULL DEFAULT now(),
 updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL
);
ALTER TABLE private.host_monetization ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.host_monetization FROM PUBLIC,anon,authenticated;
ALTER TABLE public.bookings ADD COLUMN policy_rate numeric(5,2) NOT NULL DEFAULT 10 CHECK(policy_rate BETWEEN 0 AND 30);
ALTER TABLE public.bookings ADD COLUMN policy_free_limit integer NOT NULL DEFAULT 3 CHECK(policy_free_limit BETWEEN 0 AND 10000);
ALTER TABLE public.booking_commissions ADD COLUMN quota_used boolean NOT NULL DEFAULT false;
UPDATE public.booking_commissions SET quota_used=true WHERE is_free_booking AND NOT promotion_free;
CREATE FUNCTION private.host_policy(p_host uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
 SELECT jsonb_build_object('global_enabled',coalesce(m.commission_enabled,false),
 'mode',coalesce(h.mode,'global'),'rate',coalesce(h.rate,10),'free_limit',CASE WHEN h.valid_until < (now() AT TIME ZONE 'Europe/Belgrade')::date THEN 3 ELSE coalesce(h.free_limit,3) END,
 'valid_until',h.valid_until,'expired',coalesce(h.valid_until < (now() AT TIME ZONE 'Europe/Belgrade')::date,false),
 'note',h.note,'updated_at',h.updated_at,
 'effective_rate',CASE WHEN NOT coalesce(m.commission_enabled,false) THEN 0 WHEN h.valid_until < (now() AT TIME ZONE 'Europe/Belgrade')::date THEN 10 WHEN h.mode='off' THEN 0 WHEN h.mode='custom' THEN h.rate ELSE 10 END,
 'configured_rate',CASE WHEN h.valid_until < (now() AT TIME ZONE 'Europe/Belgrade')::date THEN 10 WHEN h.mode='off' THEN 0 WHEN h.mode='custom' THEN h.rate ELSE 10 END)
 FROM (SELECT 1) x LEFT JOIN public.platform_monetization m ON m.id LEFT JOIN private.host_monetization h ON h.host_id=p_host;
$$;
REVOKE ALL ON FUNCTION private.host_policy(uuid) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION private.snapshot_promotion_free() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE policy jsonb;
BEGIN
 IF TG_OP='INSERT' THEN
   policy:=private.host_policy(NEW.host_id);
   NEW.promotion_free:=NOT coalesce((policy->>'global_enabled')::boolean,false);
   NEW.policy_rate:=coalesce((policy->>'effective_rate')::numeric,0);
   NEW.policy_free_limit:=coalesce((policy->>'free_limit')::int,3);
 ELSIF NEW.promotion_free IS DISTINCT FROM OLD.promotion_free OR NEW.policy_rate IS DISTINCT FROM OLD.policy_rate OR NEW.policy_free_limit IS DISTINCT FROM OLD.policy_free_limit THEN
   RAISE EXCEPTION 'Commission policy is immutable';
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER zzzzzz_snapshot_promotion_free ON public.bookings;
CREATE TRIGGER zzzzzz_snapshot_promotion_free BEFORE INSERT OR UPDATE OF promotion_free,policy_rate,policy_free_limit ON public.bookings FOR EACH ROW EXECUTE FUNCTION private.snapshot_promotion_free();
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

    v_is_free := NEW.promotion_free OR NEW.policy_rate=0 OR (SELECT count(*) FROM public.booking_commissions WHERE host_id=NEW.host_id AND quota_used) < NEW.policy_free_limit;

    IF v_is_free THEN
        v_commission_rate := 0;
    ELSE
        v_commission_rate := NEW.policy_rate;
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
        quota_used,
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
        (v_is_free AND NOT NEW.promotion_free AND NEW.policy_rate>0),
        now()
    );

    RETURN NEW;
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
  SELECT c.booking_number,c.completed_at,c.booking_amount,c.currency,c.commission_rate,c.commission_amount,c.is_free_booking,c.promotion_free,c.quota_used,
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
  'remaining_free_bookings',greatest(((private.host_policy(h)->>'free_limit')::int)-(SELECT count(*) FROM public.booking_commissions WHERE host_id=h AND quota_used),0),'policy',private.host_policy(h) - 'note');
END; $function$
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
            ((private.host_policy(v_host_id)->>'free_limit')::bigint) - (
                SELECT COUNT(*)
                FROM public.booking_commissions bc
                WHERE bc.host_id = v_host_id
                AND bc.quota_used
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
CREATE FUNCTION private.ceo_set_host_policy(p_host uuid,p_mode text,p_rate numeric,p_free_limit int,p_until date,p_note text,p_confirmed boolean) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE previous_policy jsonb; new_policy jsonb;
BEGIN
 IF NOT private.phase1_active_admin() THEN RAISE EXCEPTION 'Nemate administratorsku dozvolu.' USING ERRCODE='42501';END IF;
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_host AND role='host') THEN RAISE EXCEPTION 'Domaćin nije pronađen.';END IF;
 IF p_mode IS NULL OR p_mode NOT IN ('global','off','custom') OR p_rate IS NULL OR p_rate NOT BETWEEN 0 AND 30 OR p_free_limit IS NULL OR p_free_limit NOT BETWEEN 0 AND 10000 OR length(btrim(coalesce(p_note,''))) NOT BETWEEN 5 AND 500 OR p_confirmed IS NOT TRUE OR (p_until IS NOT NULL AND p_until<(now() AT TIME ZONE 'Europe/Belgrade')::date) THEN RAISE EXCEPTION 'Neispravni uslovi ili nedostaje potvrda dogovora.';END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_host::text,0));
 previous_policy:=private.host_policy(p_host);
 INSERT INTO private.host_monetization(host_id,mode,rate,free_limit,valid_until,note,updated_by) VALUES(p_host,p_mode,CASE WHEN p_mode='off' THEN 0 WHEN p_mode='global' THEN 10 ELSE p_rate END,p_free_limit,p_until,btrim(p_note),auth.uid()) ON CONFLICT(host_id) DO UPDATE SET mode=excluded.mode,rate=excluded.rate,free_limit=excluded.free_limit,valid_until=excluded.valid_until,note=excluded.note,updated_by=excluded.updated_by,updated_at=now();
 new_policy:=private.host_policy(p_host);
 INSERT INTO public.explore_admin_log(admin_id,action,entity_type,entity_id,reason,metadata) VALUES(auth.uid(),'host_monetization_change','profile',p_host,btrim(p_note),jsonb_build_object('before',previous_policy,'after',new_policy));
 RETURN new_policy;
END $$;
CREATE FUNCTION public.admin_ceo_set_host_policy(p_host uuid,p_mode text,p_rate numeric,p_free_limit int,p_until date,p_note text,p_confirmed boolean) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path TO '' AS $$ SELECT private.ceo_set_host_policy(p_host,p_mode,p_rate,p_free_limit,p_until,p_note,p_confirmed); $$;
REVOKE ALL ON FUNCTION private.ceo_set_host_policy(uuid,text,numeric,int,date,text,boolean),public.admin_ceo_set_host_policy(uuid,text,numeric,int,date,text,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.ceo_set_host_policy(uuid,text,numeric,int,date,text,boolean),public.admin_ceo_set_host_policy(uuid,text,numeric,int,date,text,boolean) TO authenticated;
;
