
-- Read-only finance reconciliation. No invoice generation, delivery or charging.
CREATE FUNCTION public.admin_finance_reconciliation()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
DECLARE result jsonb; today date:=(now() AT TIME ZONE 'Europe/Belgrade')::date;
BEGIN
 IF NOT private.phase1_active_admin() THEN RAISE EXCEPTION 'Nemate administratorsku dozvolu.' USING ERRCODE='42501'; END IF;
 WITH invoice_rows AS MATERIALIZED (
 SELECT i.id,i.host_id,i.currency,i.billing_month,i.status,i.due_date,i.invoice_number,i.total_commission,
 i.total_booking_amount,i.completed_bookings,i.free_bookings,
 coalesce(p.paid,0) paid,coalesce(x.total,0) ledger_commission,coalesce(x.turnover,0) ledger_turnover,
 coalesce(x.n,0) ledger_count,coalesce(x.free_n,0) ledger_free,coalesce(x.scope_ok,true) scope_ok,
 coalesce(x.missing,0) missing_items,
 i.issuer_snapshot IS NOT NULL AND i.recipient_snapshot IS NOT NULL AND i.item_snapshot IS NOT NULL snapshots_ready
 FROM public.host_invoices i
 LEFT JOIN LATERAL (SELECT sum(a.amount) paid FROM public.host_invoice_payments a WHERE a.invoice_id=i.id) p ON true
 LEFT JOIN LATERAL (
 SELECT sum(c.commission_amount) total,sum(c.booking_amount) turnover,count(c.id) n,count(c.id) FILTER(WHERE c.is_free_booking) free_n,
 bool_and(c.host_id=i.host_id AND c.currency=i.currency AND date_trunc('month',c.completed_at AT TIME ZONE 'Europe/Belgrade')::date=i.billing_month) scope_ok,
 count(*) FILTER(WHERE c.id IS NULL) missing
 FROM public.host_invoice_items j LEFT JOIN public.booking_commissions c ON c.id=j.commission_id WHERE j.invoice_id=i.id AND j.is_active
 ) x ON true
 ), findings AS (
 SELECT 'missing_commission' code,b.id entity_id,b.host_id,b.currency FROM public.bookings b WHERE b.status='completed' AND NOT EXISTS(SELECT 1 FROM public.booking_commissions c WHERE c.booking_id=b.id)
 UNION ALL
 SELECT 'commission_mismatch',c.id,c.host_id,c.currency FROM public.booking_commissions c JOIN public.bookings b ON b.id=c.booking_id
 WHERE b.status<>'completed' OR c.host_id IS DISTINCT FROM b.host_id OR c.currency IS DISTINCT FROM b.currency OR c.booking_amount IS DISTINCT FROM b.total_amount
 OR c.commission_amount IS DISTINCT FROM round(c.booking_amount*c.commission_rate/100,2)
 OR c.commission_rate IS DISTINCT FROM CASE WHEN c.is_free_booking THEN 0 ELSE b.policy_rate END
 OR c.promotion_free IS DISTINCT FROM b.promotion_free
 OR (c.promotion_free AND (c.commission_amount<>0 OR c.quota_used))
 UNION ALL
 SELECT 'invoice_ledger_mismatch',i.id,i.host_id,i.currency FROM invoice_rows i
 WHERE i.status<>'cancelled' AND (i.total_commission IS DISTINCT FROM i.ledger_commission OR i.total_booking_amount IS DISTINCT FROM i.ledger_turnover OR i.completed_bookings IS DISTINCT FROM i.ledger_count OR i.free_bookings IS DISTINCT FROM i.ledger_free OR NOT i.scope_ok OR i.missing_items>0)
 UNION ALL
 SELECT 'invoice_payment_mismatch',i.id,i.host_id,i.currency FROM invoice_rows i
 WHERE i.paid>i.total_commission OR (i.status='paid' AND i.paid<>i.total_commission) OR (i.status IN('draft','cancelled') AND i.paid<>0) OR (i.status IN('issued','overdue') AND i.paid>=i.total_commission)
 UNION ALL
 SELECT 'issued_snapshot_missing',i.id,i.host_id,i.currency FROM invoice_rows i WHERE i.status IN('issued','overdue','paid') AND (NOT i.snapshots_ready OR i.invoice_number IS NULL OR i.due_date IS NULL)
 UNION ALL
 SELECT 'unallocated_after_issue',c.id,c.host_id,c.currency FROM public.booking_commissions c
 WHERE c.commission_amount>0 AND EXISTS(SELECT 1 FROM invoice_rows i WHERE i.host_id=c.host_id AND i.currency=c.currency AND i.billing_month=date_trunc('month',c.completed_at AT TIME ZONE 'Europe/Belgrade')::date AND i.status IN('issued','overdue','paid'))
 AND NOT EXISTS(SELECT 1 FROM public.host_invoice_items j WHERE j.commission_id=c.id AND j.is_active)
 ), currencies AS (
 SELECT currency FROM public.booking_commissions UNION SELECT currency FROM invoice_rows UNION SELECT 'EUR' UNION SELECT 'RSD'
 ), money AS (
 SELECT cur.currency,
 coalesce((SELECT sum(c.commission_amount) FROM public.booking_commissions c WHERE c.currency=cur.currency),0) commission,
 coalesce((SELECT sum(c.booking_amount) FROM public.booking_commissions c WHERE c.currency=cur.currency),0) turnover,
 coalesce((SELECT sum(c.commission_amount) FROM public.booking_commissions c WHERE c.currency=cur.currency AND NOT EXISTS(SELECT 1 FROM public.host_invoice_items j JOIN public.host_invoices i ON i.id=j.invoice_id WHERE j.commission_id=c.id AND j.is_active AND i.status IN('issued','overdue','paid'))),0) unbilled,
 coalesce((SELECT sum(i.total_commission) FROM invoice_rows i WHERE i.currency=cur.currency AND i.status='draft'),0) drafts,
 coalesce((SELECT sum(i.total_commission) FROM invoice_rows i WHERE i.currency=cur.currency AND i.status IN('issued','overdue','paid')),0) issued,
 coalesce((SELECT sum(i.paid) FROM invoice_rows i WHERE i.currency=cur.currency AND i.status IN('issued','overdue','paid')),0) paid,
 coalesce((SELECT sum(greatest(i.total_commission-i.paid,0)) FROM invoice_rows i WHERE i.currency=cur.currency AND i.status IN('issued','overdue')),0) outstanding,
 coalesce((SELECT sum(greatest(i.total_commission-i.paid,0)) FROM invoice_rows i WHERE i.currency=cur.currency AND i.status IN('issued','overdue') AND i.due_date<today),0) overdue
 FROM currencies cur
 ), hosts AS (
 SELECT p.id,private.host_policy(p.id) policy,
 EXISTS(SELECT 1 FROM private.host_billing_details b WHERE b.host_id=p.id) billing_ready,
 private.verified_host_invoice_email(p.id) IS NOT NULL email_ready
 FROM public.profiles p WHERE p.role='host' AND p.account_status='active'
 )
 SELECT jsonb_build_object(
 'global_enabled',coalesce((SELECT commission_enabled FROM public.platform_monetization WHERE id),false),
 'jobs',coalesce((SELECT jsonb_agg(jsonb_build_object('name',jobname,'active',active) ORDER BY jobname) FROM cron.job WHERE jobname IN('meetoutdoors-monthly-invoices','meetoutdoors-overdue-invoices')),'[]'::jsonb),
 'readiness',jsonb_build_object('active_hosts',(SELECT count(*) FROM hosts),'billing_ready',(SELECT count(*) FROM hosts WHERE billing_ready),'email_ready',(SELECT count(*) FROM hosts WHERE email_ready),'issuer_currencies',coalesce((SELECT jsonb_agg(currency ORDER BY currency) FROM private.invoice_issuer_settings),'[]'::jsonb),
 'effective_paid_hosts',(SELECT count(*) FROM hosts WHERE (policy->>'effective_rate')::numeric>0),'individual_off',(SELECT count(*) FROM hosts WHERE policy->>'mode'='off' AND NOT (policy->>'expired')::boolean),'individual_custom',(SELECT count(*) FROM hosts WHERE policy->>'mode'='custom' AND NOT (policy->>'expired')::boolean)),
 'counts',jsonb_build_object('bookings',(SELECT count(*) FROM public.bookings),'ledger',(SELECT count(*) FROM public.booking_commissions),'invoices',(SELECT count(*) FROM invoice_rows),'payments',(SELECT count(*) FROM public.host_invoice_payments)),
 'currencies',coalesce((SELECT jsonb_agg(to_jsonb(m) ORDER BY currency) FROM money m),'[]'::jsonb),
 'issue_count',(SELECT count(*) FROM findings),
 'issue_groups',coalesce((SELECT jsonb_agg(to_jsonb(g) ORDER BY code) FROM (SELECT code,count(*) AS count FROM findings GROUP BY code) g),'[]'::jsonb),
 'issues',coalesce((SELECT jsonb_agg(to_jsonb(f) ORDER BY code,entity_id) FROM (SELECT * FROM findings ORDER BY code,entity_id LIMIT 100) f),'[]'::jsonb),
 'email_states',coalesce((SELECT jsonb_agg(to_jsonb(g) ORDER BY state) FROM (SELECT state,count(*) AS count FROM private.invoice_email_outbox GROUP BY state) g),'[]'::jsonb)
 ) INTO result;
 RETURN result;
END; $$;
REVOKE ALL ON FUNCTION public.admin_finance_reconciliation() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.admin_finance_reconciliation() TO authenticated;
