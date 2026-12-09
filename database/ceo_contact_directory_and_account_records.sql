
CREATE TABLE IF NOT EXISTS private.ceo_contact_access_log (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, admin_id uuid NOT NULL, profile_id uuid NOT NULL, accessed_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE private.ceo_contact_access_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.ceo_contact_access_log FROM PUBLIC,anon,authenticated;
CREATE INDEX IF NOT EXISTS ceo_contact_log_admin_at_idx ON private.ceo_contact_access_log(admin_id,accessed_at DESC);
CREATE INDEX IF NOT EXISTS ceo_contact_log_profile_at_idx ON private.ceo_contact_access_log(profile_id,accessed_at DESC);
CREATE OR REPLACE FUNCTION private.ceo_people(p_query text,p_role text,p_status text,p_country text,p_limit int,p_offset int)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb; q text:=lower(btrim(coalesce(p_query,'')));
BEGIN
 IF NOT private.phase1_active_admin() THEN RAISE EXCEPTION 'Nemate administratorsku dozvolu.' USING ERRCODE='42501'; END IF;
 IF length(q)>150 OR coalesce(p_offset,0)<0 OR coalesce(p_offset,0)>1000000 OR (p_role IS NOT NULL AND p_role NOT IN ('host','user')) THEN RAISE EXCEPTION 'Neispravan filter.'; END IF;
 WITH matched AS MATERIALIZED (
 SELECT p.id,p.full_name,p.username,p.role::text role,p.account_status,p.city,private.ceo_country(p.country) country,p.is_verified,p.is_admin,p.created_at,p.onboarding_required,u.last_sign_in_at, u.email_confirmed_at IS NOT NULL email_verified,
 nullif(btrim(coalesce(u.email,'')),'') IS NOT NULL has_email,
 nullif(btrim(coalesce(c.phone,'')),'') IS NOT NULL has_phone
 FROM public.profiles p LEFT JOIN auth.users u ON u.id=p.id LEFT JOIN public.profile_private_contacts c ON c.profile_id=p.id
 WHERE (p_role IS NULL OR p.role::text=p_role) AND (p_status IS NULL OR p.account_status=p_status) AND (p_country IS NULL OR private.ceo_country(p.country)=p_country)
 AND (q='' OR position(q in lower(concat_ws(' ',p.full_name,p.username,p.city,p.id::text)))>0
 OR lower(coalesce(u.email,''))=q OR (length(q)>=6 AND regexp_replace(coalesce(c.phone,''),'[^0-9]','','g')=regexp_replace(q,'[^0-9]','','g') AND length(regexp_replace(q,'[^0-9]','','g'))>=6))
 ), page AS (SELECT * FROM matched ORDER BY created_at DESC NULLS LAST,id LIMIT greatest(1,least(coalesce(p_limit,30),100)) OFFSET coalesce(p_offset,0))
 SELECT jsonb_build_object('total',(SELECT count(*) FROM matched),'rows',coalesce((SELECT jsonb_agg(to_jsonb(s) ORDER BY created_at DESC NULLS LAST,id) FROM page s),'[]'::jsonb),'countries',coalesce((SELECT jsonb_agg(country ORDER BY country) FROM (SELECT DISTINCT private.ceo_country(country) country FROM public.profiles) c),'[]'::jsonb)) INTO result;
 RETURN result;
END $$;
CREATE OR REPLACE FUNCTION private.ceo_person(p_profile uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb;
BEGIN
 IF NOT private.phase1_active_admin() THEN RAISE EXCEPTION 'Nemate administratorsku dozvolu.' USING ERRCODE='42501'; END IF;
 SELECT jsonb_build_object('id',p.id,'name',p.full_name,'username',p.username,'role',p.role,'status',p.account_status,'verified',p.is_verified,'admin',p.is_admin,'city',p.city,'country',private.ceo_country(p.country),'location',p.public_location,'bio',p.bio,'activities',p.activities,'host_purposes',p.host_purposes,'created_at',p.created_at,'updated_at',p.updated_at,'complete',private.is_profile_complete(p.id),'email',u.email,'email_confirmed_at',u.email_confirmed_at,'last_sign_in_at',u.last_sign_in_at,'phone',c.phone,'instagram',c.instagram_url,'website',c.website_url,'terms_accepted',p.terms_accepted,'privacy_accepted',p.privacy_accepted,'host_terms_accepted',p.host_terms_accepted,'safety_rules_accepted',p.safety_rules_accepted,'legal_consent_at',p.legal_consent_at,'legal_consent_version',p.legal_consent_version,'ban_reason',p.ban_reason,'suspended_until',p.suspended_until,
 'counts',jsonb_build_object(
 'listings',(SELECT count(*) FROM private.ceo_catalog WHERE host_id=p.id),
 'units',(SELECT count(*) FROM public.accommodation_units WHERE host_id=p.id),
 'variants',(SELECT count(*) FROM public.host_offer_variants WHERE host_id=p.id),
 'bookings',(SELECT count(*) FROM public.bookings WHERE user_id=p.id OR host_id=p.id),
 'demands',(SELECT count(*) FROM public.adventure_intents WHERE user_id=p.id),
 'responses',(SELECT count(*) FROM public.adventure_intent_responses r JOIN public.adventure_intents i ON i.id=r.intent_id WHERE r.host_id=p.id OR i.user_id=p.id),
 'inquiries',(SELECT count(*) FROM public.host_accommodation_inquiries WHERE user_id=p.id OR host_id=p.id)+(SELECT count(*) FROM public.host_offer_inquiries WHERE user_id=p.id OR host_id=p.id),
 'commissions',(SELECT count(*) FROM public.booking_commissions WHERE host_id=p.id),
 'invoices',(SELECT count(*) FROM public.host_invoices WHERE host_id=p.id),
 'payments',(SELECT count(*) FROM public.host_invoice_payments pay JOIN public.host_invoices i ON i.id=pay.invoice_id WHERE i.host_id=p.id),
 'reviews',(SELECT count(*) FROM public.package_reviews WHERE user_id=p.id OR host_id=p.id),
 'notifications',(SELECT count(*) FROM public.notifications WHERE user_id=p.id),
 'disputes',(SELECT count(*) FROM public.booking_disputes d JOIN public.bookings b ON b.id=d.booking_id WHERE b.user_id=p.id OR b.host_id=p.id)
 )) INTO result FROM public.profiles p LEFT JOIN auth.users u ON u.id=p.id LEFT JOIN public.profile_private_contacts c ON c.profile_id=p.id WHERE p.id=p_profile;
 IF result IS NULL THEN RAISE EXCEPTION 'Nalog nije pronađen.'; END IF;
 INSERT INTO private.ceo_contact_access_log(admin_id,profile_id) VALUES(auth.uid(),p_profile);
 RETURN result;
END $$;
CREATE OR REPLACE FUNCTION private.ceo_person_records(p_profile uuid,p_section text,p_limit int,p_offset int)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb;
BEGIN
 IF NOT private.phase1_active_admin() THEN RAISE EXCEPTION 'Nemate administratorsku dozvolu.' USING ERRCODE='42501'; END IF;
 IF p_profile IS NULL OR p_section IS NULL OR p_section NOT IN ('listings','units','variants','bookings','demands','responses','inquiries','commissions','invoices','payments','reviews','notifications','disputes') OR coalesce(p_offset,0)<0 OR coalesce(p_offset,0)>1000000 THEN RAISE EXCEPTION 'Neispravan zahtev.'; END IF;
 WITH records AS MATERIALIZED (
 SELECT c.id,c.created_at at,c.title label,c.category,CASE WHEN c.active THEN 'active' ELSE 'inactive' END status,NULL::numeric amount,NULL::text currency,c.location detail,NULL::uuid related_id FROM private.ceo_catalog c WHERE p_section='listings' AND c.host_id=p_profile
 UNION ALL SELECT u.id::text,u.created_at,u.title,'accommodation',CASE WHEN u.is_active THEN 'active' ELSE 'inactive' END,u.price_per_night,u.currency,'Kapacitet: '||u.max_guests,NULL FROM public.accommodation_units u WHERE p_section='units' AND u.host_id=p_profile
 UNION ALL SELECT v.id::text,v.created_at,v.title,o.offer_type,CASE WHEN v.is_active THEN 'active' ELSE 'inactive' END,v.price_from,v.currency,o.title,NULL FROM public.host_offer_variants v JOIN public.host_offers o ON o.id=v.offer_id WHERE p_section='variants' AND v.host_id=p_profile
 UNION ALL SELECT b.id::text,b.created_at,b.title,b.booking_category,b.status,b.total_amount,b.currency,concat_ws(' · ',CASE WHEN b.host_id=p_profile THEN 'Gost: '||coalesce(g.full_name,g.username,'Nepoznato') ELSE 'Domaćin: '||coalesce(h.full_name,h.username,'Nepoznato') END,'Termin: '||b.scheduled_start_at::date::text,'Broj osoba: '||b.guests::text),CASE WHEN b.host_id=p_profile THEN b.user_id ELSE b.host_id END FROM private.ceo_booking b LEFT JOIN public.profiles g ON g.id=b.user_id LEFT JOIN public.profiles h ON h.id=b.host_id WHERE p_section='bookings' AND (b.user_id=p_profile OR b.host_id=p_profile)
 UNION ALL SELECT i.id::text,i.created_at,coalesce(i.activity,'Smeštaj'),i.intent_type,i.status,i.budget_per_person,i.currency,concat_ws(' · ',i.location_text,i.start_date::text,i.end_date::text,'Osoba: '||i.people_count),NULL FROM public.adventure_intents i WHERE p_section='demands' AND i.user_id=p_profile
 UNION ALL SELECT r.id::text,r.created_at,coalesce(i.activity,'Smeštaj'),i.intent_type,r.status,r.proposed_price,r.currency,concat_ws(' · ',i.location_text,'Potražnja: '||i.id::text),CASE WHEN r.host_id=p_profile THEN i.user_id ELSE r.host_id END FROM public.adventure_intent_responses r JOIN public.adventure_intents i ON i.id=r.intent_id WHERE p_section='responses' AND (r.host_id=p_profile OR i.user_id=p_profile)
 UNION ALL SELECT i.id::text,i.created_at,a.title,'accommodation',i.status,NULL,NULL,concat_ws(' · ',i.check_in::text,i.check_out::text,'Osoba: '||i.people_count),CASE WHEN i.host_id=p_profile THEN i.user_id ELSE i.host_id END FROM public.host_accommodation_inquiries i JOIN public.host_accommodations a ON a.id=i.accommodation_id WHERE p_section='inquiries' AND (i.host_id=p_profile OR i.user_id=p_profile)
 UNION ALL SELECT i.id::text,i.created_at,o.title,o.offer_type,i.status,NULL,NULL,'Osoba: '||i.people_count,CASE WHEN i.host_id=p_profile THEN i.user_id ELSE i.host_id END FROM public.host_offer_inquiries i JOIN public.host_offers o ON o.id=i.offer_id WHERE p_section='inquiries' AND (i.host_id=p_profile OR i.user_id=p_profile)
 UNION ALL SELECT c.id::text,c.completed_at,coalesce(b.title,'Provizija'),b.booking_category,CASE WHEN c.is_free_booking THEN 'free' ELSE 'charged' END,c.commission_amount,c.currency,concat_ws(' · ','Rezervacija: '||c.booking_id::text,'Stopa: '||c.commission_rate::text||'%'),NULL FROM public.booking_commissions c LEFT JOIN private.ceo_booking b ON b.id=c.booking_id WHERE p_section='commissions' AND c.host_id=p_profile
 UNION ALL SELECT i.id::text,i.created_at,coalesce(i.invoice_number,'Nacrt'),NULL,i.status,i.total_commission,i.currency,concat_ws(' · ','Mesec: '||i.billing_month::text,'Rok: '||i.due_date::text,'Uplaćeno: '||coalesce((SELECT sum(amount) FROM public.host_invoice_payments WHERE invoice_id=i.id),0)::text),NULL FROM public.host_invoices i WHERE p_section='invoices' AND i.host_id=p_profile
 UNION ALL SELECT pay.id::text,pay.paid_at,coalesce(i.invoice_number,'Uplata'),NULL,i.status,pay.amount,i.currency,'Faktura: '||i.id::text,NULL FROM public.host_invoice_payments pay JOIN public.host_invoices i ON i.id=pay.invoice_id WHERE p_section='payments' AND i.host_id=p_profile
 UNION ALL SELECT r.id::text,r.created_at,'Ocena: '||r.rating::text,NULL,r.moderation_status,NULL,NULL,'Rezervacija: '||r.booking_id::text,CASE WHEN r.host_id=p_profile THEN r.user_id ELSE r.host_id END FROM public.package_reviews r WHERE p_section='reviews' AND (r.host_id=p_profile OR r.user_id=p_profile)
 UNION ALL SELECT n.id::text,n.created_at,n.title,NULL,CASE WHEN n.is_read THEN 'read' ELSE 'unread' END,NULL,NULL,n.type,NULL FROM public.notifications n WHERE p_section='notifications' AND n.user_id=p_profile
 UNION ALL SELECT d.id::text,d.created_at,d.dispute_type,b.booking_category,d.status,NULL,NULL,'Rezervacija: '||d.booking_id::text,CASE WHEN b.host_id=p_profile THEN b.user_id ELSE b.host_id END FROM public.booking_disputes d JOIN public.bookings b ON b.id=d.booking_id WHERE p_section='disputes' AND (b.host_id=p_profile OR b.user_id=p_profile)
 ), page AS (SELECT * FROM records ORDER BY at DESC NULLS LAST,id LIMIT greatest(1,least(coalesce(p_limit,30),100)) OFFSET coalesce(p_offset,0))
 SELECT jsonb_build_object('total',(SELECT count(*) FROM records),'rows',coalesce((SELECT jsonb_agg(to_jsonb(pg) ORDER BY at DESC NULLS LAST,id) FROM page pg),'[]'::jsonb)) INTO result;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION private.ceo_people(text,text,text,text,int,int),private.ceo_person(uuid),private.ceo_person_records(uuid,text,int,int) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.ceo_people(text,text,text,text,int,int),private.ceo_person(uuid),private.ceo_person_records(uuid,text,int,int) TO authenticated;
CREATE OR REPLACE FUNCTION public.admin_ceo_people(p_query text DEFAULT NULL,p_role text DEFAULT NULL,p_status text DEFAULT NULL,p_country text DEFAULT NULL,p_limit int DEFAULT 30,p_offset int DEFAULT 0) RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$ SELECT private.ceo_people(p_query,p_role,p_status,p_country,p_limit,p_offset) $$;
CREATE OR REPLACE FUNCTION public.admin_ceo_person(p_profile uuid) RETURNS jsonb LANGUAGE sql SET search_path='' AS $$ SELECT private.ceo_person(p_profile) $$;
CREATE OR REPLACE FUNCTION public.admin_ceo_person_records(p_profile uuid,p_section text,p_limit int DEFAULT 30,p_offset int DEFAULT 0) RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$ SELECT private.ceo_person_records(p_profile,p_section,p_limit,p_offset) $$;
REVOKE ALL ON FUNCTION public.admin_ceo_people(text,text,text,text,int,int),public.admin_ceo_person(uuid),public.admin_ceo_person_records(uuid,text,int,int) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_ceo_people(text,text,text,text,int,int),public.admin_ceo_person(uuid),public.admin_ceo_person_records(uuid,text,int,int) TO authenticated;
