ALTER TABLE public.profiles ADD CONSTRAINT profiles_private_contacts_not_public CHECK (nullif(btrim(phone),'') IS NULL AND nullif(btrim(instagram_url),'') IS NULL AND nullif(btrim(website_url),'') IS NULL);

CREATE FUNCTION private.account_deletion_marketplace_review(p_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
 SELECT EXISTS(SELECT 1 FROM public.adventure_intents i WHERE i.user_id=p_id AND i.status='matched')
 OR EXISTS(SELECT 1 FROM public.adventure_intent_responses r JOIN public.adventure_intents i ON i.id=r.intent_id WHERE (r.host_id=p_id OR i.user_id=p_id) AND (r.status IN('accepted','pending') OR EXISTS(SELECT 1 FROM marketplace_monitor_private.outcomes o WHERE o.response_id=r.id) OR EXISTS(SELECT 1 FROM private.marketplace_booking_links l WHERE l.response_id=r.id)));
$$;
REVOKE ALL ON FUNCTION private.account_deletion_marketplace_review(uuid) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION private.account_deletion_requires_review(p_id uuid)
RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path TO '' AS $$
 select exists(select 1 from public.profiles where id=p_id and is_admin)
 or exists(select 1 from public.bookings b where b.user_id=p_id or b.host_id=p_id or exists(select 1 from public.packages p where p.id=b.package_id and p.host_id=p_id))
 or exists(select 1 from public.package_reviews r where r.user_id=p_id or r.host_id=p_id or exists(select 1 from public.packages p where p.id=r.package_id and p.host_id=p_id))
 or exists(select 1 from private.host_billing_details where host_id=p_id)
 or exists(select 1 from public.host_invoices where host_id=p_id)
 or exists(select 1 from public.booking_commissions where host_id=p_id)
 or exists(select 1 from public.host_expenses where host_id=p_id)
 or exists(select 1 from public.host_documents where host_id=p_id)
 or private.account_deletion_marketplace_review(p_id);
$$;
REVOKE ALL ON FUNCTION private.account_deletion_requires_review(uuid) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION private.guard_requested_account_deletion()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
BEGIN
 PERFORM 1 FROM public.packages WHERE host_id=old.id FOR UPDATE;
 IF private.account_deletion_requires_review(old.id) THEN RAISE EXCEPTION 'Account deletion requires a review of associated records'; END IF;
 IF EXISTS(SELECT 1 FROM private.account_deletion_requests WHERE user_id=old.id) THEN DELETE FROM public.packages WHERE host_id=old.id; END IF;
 RETURN old;
END; $$;
REVOKE ALL ON FUNCTION private.guard_requested_account_deletion() FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.get_my_account_deletion_preview()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
DECLARE u uuid:=auth.uid(); state text;
BEGIN
 IF u IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=u) THEN RAISE EXCEPTION 'Nalog nije dostupan.' USING ERRCODE='42501'; END IF;
 SELECT d.state INTO state FROM private.account_deletion_requests d WHERE d.user_id=u;
 RETURN jsonb_build_object(
 'requires_review',private.account_deletion_requires_review(u),
 'bookings',EXISTS(SELECT 1 FROM public.bookings b WHERE b.user_id=u OR b.host_id=u OR EXISTS(SELECT 1 FROM public.packages p WHERE p.id=b.package_id AND p.host_id=u)),
 'marketplace',private.account_deletion_marketplace_review(u),
 'reviews',EXISTS(SELECT 1 FROM public.package_reviews r WHERE r.user_id=u OR r.host_id=u OR EXISTS(SELECT 1 FROM public.packages p WHERE p.id=r.package_id AND p.host_id=u)),
 'business_records',EXISTS(SELECT 1 FROM private.host_billing_details WHERE host_id=u) OR EXISTS(SELECT 1 FROM public.host_invoices WHERE host_id=u) OR EXISTS(SELECT 1 FROM public.booking_commissions WHERE host_id=u) OR EXISTS(SELECT 1 FROM public.host_expenses WHERE host_id=u) OR EXISTS(SELECT 1 FROM public.host_documents WHERE host_id=u),
 'admin_account',EXISTS(SELECT 1 FROM public.profiles WHERE id=u AND is_admin),
 'request_state',state);
END; $$;
REVOKE ALL ON FUNCTION public.get_my_account_deletion_preview() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_account_deletion_preview() TO authenticated;