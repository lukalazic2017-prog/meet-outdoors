CREATE TABLE private.host_crm_notes(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),host_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,author_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,note text NOT NULL CHECK(length(note) BETWEEN 1 AND 2000),follow_up date,created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX host_crm_notes_host_idx ON private.host_crm_notes(host_id,created_at DESC);
ALTER TABLE private.host_crm_notes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.host_crm_notes FROM PUBLIC,anon,authenticated;
CREATE FUNCTION private.ceo_host_card(p_host uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE result jsonb;
BEGIN
 IF NOT private.phase1_active_admin() THEN RAISE EXCEPTION 'Nemate administratorsku dozvolu.' USING ERRCODE='42501';END IF;
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_host AND role='host') THEN RAISE EXCEPTION 'Domaćin nije pronađen.';END IF;
 INSERT INTO private.ceo_contact_access_log(admin_id,profile_id) VALUES(auth.uid(),p_host);
 WITH c AS (SELECT currency,count(*) bookings,count(*) FILTER(WHERE is_free_booking) free_bookings,count(*) FILTER(WHERE promotion_free) promo_bookings,sum(booking_amount) turnover,sum(commission_amount) commission,coalesce(sum(commission_amount) FILTER(WHERE NOT EXISTS(SELECT 1 FROM public.host_invoice_items x JOIN public.host_invoices i ON i.id=x.invoice_id WHERE x.commission_id=b.id AND x.is_active AND i.status IN ('issued','overdue','paid'))),0) unbilled FROM public.booking_commissions b WHERE host_id=p_host GROUP BY currency),
 i AS (SELECT i.currency,coalesce(sum(i.total_commission),0) invoiced,coalesce(sum(p.paid),0) paid,coalesce(sum(greatest(i.total_commission-coalesce(p.paid,0),0)) FILTER(WHERE i.status IN ('issued','overdue')),0) outstanding,coalesce(sum(greatest(i.total_commission-coalesce(p.paid,0),0)) FILTER(WHERE i.status IN ('issued','overdue') AND i.due_date<(now() AT TIME ZONE 'Europe/Belgrade')::date),0) overdue FROM public.host_invoices i LEFT JOIN LATERAL (SELECT sum(amount) paid FROM public.host_invoice_payments WHERE invoice_id=i.id) p ON true WHERE i.host_id=p_host AND i.status IN ('issued','overdue','paid') GROUP BY i.currency),
 f AS (SELECT coalesce(c.currency,i.currency) currency,coalesce(c.bookings,0) bookings,coalesce(c.free_bookings,0) free_bookings,coalesce(c.promo_bookings,0) promo_bookings,coalesce(c.turnover,0) turnover,coalesce(c.commission,0) commission,coalesce(c.unbilled,0) unbilled,coalesce(i.invoiced,0) invoiced,coalesce(i.paid,0) paid,coalesce(i.outstanding,0) outstanding,coalesce(i.overdue,0) overdue FROM c FULL JOIN i ON c.currency=i.currency)
 SELECT jsonb_build_object('policy',private.host_policy(p_host),'quota_used',(SELECT count(*) FROM public.booking_commissions WHERE host_id=p_host AND quota_used),
 'finance',coalesce((SELECT jsonb_agg(to_jsonb(f) ORDER BY currency) FROM f),'[]'),
 'booking_statuses',coalesce((SELECT jsonb_object_agg(status,n) FROM (SELECT status,count(*) n FROM public.bookings WHERE host_id=p_host GROUP BY status) b),'{}'),
 'active_listings',(SELECT count(*) FROM private.ceo_catalog WHERE host_id=p_host AND active),
 'rating',(SELECT round(avg(rating),2) FROM public.package_reviews WHERE host_id=p_host AND moderation_status='published'),
 'billing',(SELECT jsonb_build_object('legal_name',details->>'legal_name','address',details->>'address','country',details->>'country','tax_id',details->>'tax_id','registration_number',details->>'registration_number','email',details->>'email','updated_at',updated_at) FROM private.host_billing_details WHERE host_id=p_host),
 'commercial_acceptances',coalesce((SELECT jsonb_agg(to_jsonb(a) ORDER BY accepted_at DESC) FROM (SELECT version,accepted_at FROM private.host_commercial_acceptances WHERE host_id=p_host ORDER BY accepted_at DESC LIMIT 30) a),'[]'),
 'notes',coalesce((SELECT jsonb_agg(to_jsonb(n) ORDER BY created_at DESC) FROM (SELECT id,note,follow_up,created_at FROM private.host_crm_notes WHERE host_id=p_host ORDER BY created_at DESC LIMIT 100) n),'[]'),
 'history',coalesce((SELECT jsonb_agg(to_jsonb(a) ORDER BY created_at DESC) FROM (SELECT action,created_at,reason,metadata FROM public.explore_admin_log WHERE entity_id=p_host ORDER BY created_at DESC LIMIT 100) a),'[]')) INTO result;
 RETURN result;
END $$;
CREATE FUNCTION private.ceo_add_host_note(p_host uuid,p_note text,p_follow_up date) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE result uuid;
BEGIN
 IF NOT private.phase1_active_admin() THEN RAISE EXCEPTION 'Nemate administratorsku dozvolu.' USING ERRCODE='42501';END IF;
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_host AND role='host') OR length(btrim(coalesce(p_note,''))) NOT BETWEEN 1 AND 2000 THEN RAISE EXCEPTION 'Neispravna beleška.';END IF;
 INSERT INTO private.host_crm_notes(host_id,author_id,note,follow_up) VALUES(p_host,auth.uid(),btrim(p_note),p_follow_up) RETURNING id INTO result;
 RETURN result;
END $$;
CREATE FUNCTION public.admin_ceo_host_card(p_host uuid) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path TO '' AS $$ SELECT private.ceo_host_card(p_host); $$;
CREATE FUNCTION public.admin_ceo_add_host_note(p_host uuid,p_note text,p_follow_up date) RETURNS uuid LANGUAGE sql SECURITY INVOKER SET search_path TO '' AS $$ SELECT private.ceo_add_host_note(p_host,p_note,p_follow_up); $$;
REVOKE ALL ON FUNCTION private.ceo_host_card(uuid),private.ceo_add_host_note(uuid,text,date),public.admin_ceo_host_card(uuid),public.admin_ceo_add_host_note(uuid,text,date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.ceo_host_card(uuid),private.ceo_add_host_note(uuid,text,date),public.admin_ceo_host_card(uuid),public.admin_ceo_add_host_note(uuid,text,date) TO authenticated;;
