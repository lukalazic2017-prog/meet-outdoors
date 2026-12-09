
CREATE OR REPLACE FUNCTION private.ceo_country(v text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path='' AS $$
SELECT CASE lower(btrim(coalesce(v,''))) WHEN '' THEN 'Nepoznato' WHEN 'rs' THEN 'Srbija' WHEN 'serbia' THEN 'Srbija' WHEN 'srbija' THEN 'Srbija' WHEN 'србија' THEN 'Srbija' WHEN 'me' THEN 'Crna Gora' WHEN 'montenegro' THEN 'Crna Gora' WHEN 'crna gora' THEN 'Crna Gora' WHEN 'ba' THEN 'Bosna i Hercegovina' WHEN 'bih' THEN 'Bosna i Hercegovina' WHEN 'bosnia and herzegovina' THEN 'Bosna i Hercegovina' WHEN 'hr' THEN 'Hrvatska' WHEN 'croatia' THEN 'Hrvatska' WHEN 'hrvatska' THEN 'Hrvatska' WHEN 'si' THEN 'Slovenija' WHEN 'slovenia' THEN 'Slovenija' WHEN 'mk' THEN 'Severna Makedonija' WHEN 'north macedonia' THEN 'Severna Makedonija' ELSE btrim(v) END
$$;
CREATE TABLE IF NOT EXISTS private.ceo_expenses (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), expense_date date NOT NULL, category text NOT NULL CHECK(category IN ('marketing','hosting','ai','accounting','staff','legal','tax','other')), description text NOT NULL CHECK(length(btrim(description)) BETWEEN 1 AND 300), amount numeric(14,2) NOT NULL CHECK(amount>0), currency text NOT NULL CHECK(currency IN ('RSD','EUR','USD')), created_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), voided_at timestamptz, voided_by uuid, void_reason text
);
ALTER TABLE private.ceo_expenses ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.ceo_expenses FROM PUBLIC,anon,authenticated;
CREATE TABLE IF NOT EXISTS private.ceo_agent_daily (
 day_utc date PRIMARY KEY, admitted integer NOT NULL DEFAULT 0, guests integer NOT NULL DEFAULT 0, CHECK(admitted>=0 AND guests>=0)
);
ALTER TABLE private.ceo_agent_daily ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.ceo_agent_daily FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION private.ceo_capture_agent_daily() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NEW.bucket IN ('global:day','guest:day') THEN
 INSERT INTO private.ceo_agent_daily(day_utc,admitted,guests) VALUES ((NEW.period_start AT TIME ZONE 'UTC')::date,CASE WHEN NEW.bucket='global:day' THEN NEW.used ELSE 0 END,CASE WHEN NEW.bucket='guest:day' THEN NEW.used ELSE 0 END)
 ON CONFLICT(day_utc) DO UPDATE SET admitted=greatest(private.ceo_agent_daily.admitted,excluded.admitted),guests=greatest(private.ceo_agent_daily.guests,excluded.guests);
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.ceo_capture_agent_daily() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS ceo_agent_daily_capture ON private.agent_request_budget;
CREATE TRIGGER ceo_agent_daily_capture AFTER INSERT OR UPDATE OF used ON private.agent_request_budget FOR EACH ROW EXECUTE FUNCTION private.ceo_capture_agent_daily();
INSERT INTO private.ceo_agent_daily(day_utc,admitted,guests)
 SELECT (period_start AT TIME ZONE 'UTC')::date,coalesce(max(used) FILTER(WHERE bucket='global:day'),0),coalesce(max(used) FILTER(WHERE bucket='guest:day'),0) FROM private.agent_request_budget WHERE bucket IN ('global:day','guest:day') GROUP BY 1
 ON CONFLICT(day_utc) DO UPDATE SET admitted=greatest(private.ceo_agent_daily.admitted,excluded.admitted),guests=greatest(private.ceo_agent_daily.guests,excluded.guests);

CREATE OR REPLACE VIEW private.ceo_catalog AS
 SELECT 'adventure'::text category,e.id::text id,e.host_id,e.title,e.created_at, e.is_active IS TRUE active,private.ceo_country(coalesce(nullif(btrim(e.country),''),p.country)) country,e.location FROM public.events e JOIN public.profiles p ON p.id=e.host_id
 UNION ALL SELECT 'accommodation',a.id::text,a.host_id,a.title,a.created_at,a.is_active IS TRUE,private.ceo_country(p.country),a.location FROM public.host_accommodations a JOIN public.profiles p ON p.id=a.host_id
 UNION ALL SELECT o.offer_type,o.id::text,o.host_id,o.title,o.created_at,o.is_active IS TRUE,private.ceo_country(p.country),o.location FROM public.host_offers o JOIN public.profiles p ON p.id=o.host_id WHERE o.offer_type IN ('service','rental');
REVOKE ALL ON private.ceo_catalog FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE VIEW private.ceo_booking AS
 SELECT b.*,private.ceo_country(coalesce(nullif(btrim(e.country),''),h.country)) country,coalesce(pk.title,e.title,a.title,o.title,'Rezervacija') title
 FROM public.bookings b LEFT JOIN public.profiles h ON h.id=b.host_id LEFT JOIN public.packages pk ON pk.id=b.package_id LEFT JOIN public.events e ON e.id=pk.event_id LEFT JOIN public.host_accommodations a ON a.id=pk.accommodation_id LEFT JOIN public.host_offers o ON o.id=pk.offer_id;
REVOKE ALL ON private.ceo_booking FROM PUBLIC,anon,authenticated;
-- A fact has one event date, a metric, explicit source, and (where meaningful) host/category/country.
CREATE OR REPLACE VIEW private.ceo_facts AS
 SELECT 'new_'||p.role::text metric,p.created_at happened_at,NULL::text category,private.ceo_country(p.country) country,CASE WHEN p.role='host' THEN p.id ELSE NULL::uuid END host_id,p.id::text source_id,coalesce(p.full_name,p.username,'Nalog') label,p.account_status status,1::numeric amount,NULL::text currency FROM public.profiles p
 UNION ALL SELECT 'active_'||p.role::text,NULL,NULL,private.ceo_country(p.country),CASE WHEN p.role='host' THEN p.id ELSE NULL::uuid END,p.id::text,coalesce(p.full_name,p.username,'Nalog'),p.account_status,1,NULL FROM public.profiles p WHERE p.account_status='active'
 UNION ALL SELECT 'incomplete_host',NULL,NULL,private.ceo_country(p.country),p.id,p.id::text,coalesce(p.full_name,p.username,'Domaćin'),p.account_status,1,NULL FROM public.profiles p WHERE p.role='host' AND p.account_status='active' AND NOT private.is_profile_complete(p.id)
 UNION ALL SELECT 'verified_host',NULL,NULL,private.ceo_country(p.country),p.id,p.id::text,coalesce(p.full_name,p.username,'Domaćin'),p.account_status,1,NULL FROM public.profiles p WHERE p.role='host' AND p.account_status='active' AND p.is_verified IS TRUE
 UNION ALL SELECT 'new_'||c.category,c.created_at,c.category,c.country,c.host_id,c.id,c.title,CASE WHEN c.active THEN 'active' ELSE 'inactive' END,1,NULL FROM private.ceo_catalog c
 UNION ALL SELECT 'active_'||c.category,NULL,c.category,c.country,c.host_id,c.id,c.title,'active',1,NULL FROM private.ceo_catalog c WHERE c.active AND EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=c.host_id AND p.account_status='active')
 UNION ALL SELECT 'new_demand',i.created_at,i.intent_type,private.ceo_country(p.country),NULL,i.id::text,coalesce(i.activity,'Smeštaj'),i.status,1,NULL FROM public.adventure_intents i LEFT JOIN public.profiles p ON p.id=i.user_id
 UNION ALL SELECT 'open_demand',NULL,i.intent_type,private.ceo_country(p.country),NULL,i.id::text,coalesce(i.activity,'Smeštaj'),i.status,1,NULL FROM public.adventure_intents i LEFT JOIN public.profiles p ON p.id=i.user_id WHERE i.status='open'
 UNION ALL SELECT 'unanswered_demand',NULL,i.intent_type,private.ceo_country(p.country),NULL,i.id::text,coalesce(i.activity,'Smeštaj'),i.status,1,NULL FROM public.adventure_intents i LEFT JOIN public.profiles p ON p.id=i.user_id WHERE i.status='open' AND NOT EXISTS(SELECT 1 FROM public.adventure_intent_responses r WHERE r.intent_id=i.id AND r.intent_revision=i.revision AND r.status='pending')
 UNION ALL SELECT 'new_response',r.created_at,i.intent_type,private.ceo_country(h.country),r.host_id,r.id::text,coalesce(i.activity,'Smeštaj'),r.status,1,NULL FROM public.adventure_intent_responses r JOIN public.adventure_intents i ON i.id=r.intent_id LEFT JOIN public.profiles h ON h.id=r.host_id
 UNION ALL SELECT 'accepted_response',r.accepted_at,i.intent_type,private.ceo_country(h.country),r.host_id,r.id::text,coalesce(i.activity,'Smeštaj'),r.status,1,NULL FROM public.adventure_intent_responses r JOIN public.adventure_intents i ON i.id=r.intent_id LEFT JOIN public.profiles h ON h.id=r.host_id WHERE r.accepted_at IS NOT NULL
 UNION ALL SELECT 'new_booking',b.created_at,b.booking_category,b.country,b.host_id,b.id::text,b.title,b.status,1,NULL FROM private.ceo_booking b
 UNION ALL SELECT 'booking_'||b.status,NULL,b.booking_category,b.country,b.host_id,b.id::text,b.title,b.status,1,NULL FROM private.ceo_booking b
 UNION ALL SELECT 'completed_booking',b.completed_at,b.booking_category,b.country,b.host_id,b.id::text,b.title,b.status,1,NULL FROM private.ceo_booking b WHERE b.status='completed' AND b.completed_at IS NOT NULL
 UNION ALL SELECT 'cancelled_booking',b.cancelled_at,b.booking_category,b.country,b.host_id,b.id::text,b.title,b.status,1,NULL FROM private.ceo_booking b WHERE b.status='cancelled' AND b.cancelled_at IS NOT NULL
 UNION ALL SELECT 'booking_value',b.created_at,b.booking_category,b.country,b.host_id,b.id::text,b.title,b.status,coalesce(b.total_amount,0),b.currency FROM private.ceo_booking b
 UNION ALL SELECT 'completed_value',b.completed_at,b.booking_category,b.country,b.host_id,b.id::text,b.title,b.status,coalesce(b.total_amount,0),b.currency FROM private.ceo_booking b WHERE b.status='completed' AND b.completed_at IS NOT NULL
 UNION ALL SELECT 'commission',c.completed_at,b.booking_category,b.country,c.host_id,c.id::text,b.title,CASE WHEN c.is_free_booking THEN 'free' ELSE 'charged' END,coalesce(c.commission_amount,0),c.currency FROM public.booking_commissions c JOIN private.ceo_booking b ON b.id=c.booking_id
 UNION ALL SELECT CASE WHEN c.is_free_booking THEN 'free_booking' ELSE 'commissionable_booking' END,c.completed_at,b.booking_category,b.country,c.host_id,c.id::text,b.title,b.status,1,NULL FROM public.booking_commissions c JOIN private.ceo_booking b ON b.id=c.booking_id
 UNION ALL SELECT 'issued_invoice',i.issued_at,NULL,private.ceo_country(h.country),i.host_id,i.id::text,coalesce(i.invoice_number,'Obračun'),i.status,i.total_commission,i.currency FROM public.host_invoices i LEFT JOIN public.profiles h ON h.id=i.host_id WHERE i.status<>'cancelled' AND i.issued_at IS NOT NULL
 UNION ALL SELECT 'invoice_count',i.created_at,NULL,private.ceo_country(h.country),i.host_id,i.id::text,coalesce(i.invoice_number,'Obračun'),i.status,1,NULL FROM public.host_invoices i LEFT JOIN public.profiles h ON h.id=i.host_id
 UNION ALL SELECT 'invoice_payment',p.paid_at,NULL,private.ceo_country(h.country),i.host_id,p.id::text,coalesce(i.invoice_number,'Uplata'),i.status,p.amount,i.currency FROM public.host_invoice_payments p JOIN public.host_invoices i ON i.id=p.invoice_id LEFT JOIN public.profiles h ON h.id=i.host_id
 UNION ALL SELECT 'open_invoice_balance',NULL,NULL,private.ceo_country(h.country),i.host_id,i.id::text,coalesce(i.invoice_number,'Obračun'),i.status,greatest(i.total_commission-coalesce(p.paid,0),0),i.currency FROM public.host_invoices i LEFT JOIN public.profiles h ON h.id=i.host_id LEFT JOIN LATERAL (SELECT sum(amount) paid FROM public.host_invoice_payments WHERE invoice_id=i.id) p ON true WHERE i.status NOT IN ('draft','cancelled') AND i.issued_at IS NOT NULL AND greatest(i.total_commission-coalesce(p.paid,0),0)>0
 UNION ALL SELECT 'overdue_invoice_balance',NULL,NULL,private.ceo_country(h.country),i.host_id,i.id::text,coalesce(i.invoice_number,'Obračun'),i.status,greatest(i.total_commission-coalesce(p.paid,0),0),i.currency FROM public.host_invoices i LEFT JOIN public.profiles h ON h.id=i.host_id LEFT JOIN LATERAL (SELECT sum(amount) paid FROM public.host_invoice_payments WHERE invoice_id=i.id) p ON true WHERE i.status NOT IN ('draft','cancelled') AND i.issued_at IS NOT NULL AND i.due_date<(now() AT TIME ZONE 'Europe/Belgrade')::date AND greatest(i.total_commission-coalesce(p.paid,0),0)>0
 UNION ALL SELECT 'company_expense',e.expense_date::timestamp AT TIME ZONE 'Europe/Belgrade',NULL,NULL,NULL,e.id::text,e.description,e.category,e.amount,e.currency FROM private.ceo_expenses e WHERE e.voided_at IS NULL
 UNION ALL SELECT 'new_review',r.created_at,b.booking_category,b.country,r.host_id,r.id::text,'Ocena '||r.rating::text,r.moderation_status,1,NULL FROM public.package_reviews r LEFT JOIN private.ceo_booking b ON b.id=r.booking_id
 UNION ALL SELECT 'new_dispute',d.created_at,b.booking_category,b.country,b.host_id,d.id::text,d.dispute_type,d.status,1,NULL FROM public.booking_disputes d JOIN private.ceo_booking b ON b.id=d.booking_id
 UNION ALL SELECT 'open_dispute',NULL,b.booking_category,b.country,b.host_id,d.id::text,d.dispute_type,d.status,1,NULL FROM public.booking_disputes d JOIN private.ceo_booking b ON b.id=d.booking_id WHERE d.status<>'resolved'
 UNION ALL SELECT 'host_invitation',i.created_at,NULL,NULL,NULL,i.id::text,'Poziv domaćinu',CASE WHEN i.accepted_at IS NOT NULL THEN 'accepted' WHEN i.sent_at IS NOT NULL THEN 'sent' ELSE 'created' END,1,NULL FROM private.host_invitations i
 UNION ALL SELECT 'accepted_invitation',i.accepted_at,NULL,NULL,NULL,i.id::text,'Prihvaćen poziv','accepted',1,NULL FROM private.host_invitations i WHERE i.accepted_at IS NOT NULL
 UNION ALL SELECT 'notification',n.created_at,NULL,private.ceo_country(p.country),NULL,n.id::text,n.type,CASE WHEN n.is_read THEN 'read' ELSE 'unread' END,1,NULL FROM public.notifications n LEFT JOIN public.profiles p ON p.id=n.user_id
 UNION ALL SELECT 'new_place',p.created_at,NULL,private.ceo_country(coalesce(nullif(p.country_name,''),p.country_code::text)),NULL,p.id::text,p.name,p.moderation_status::text,1,NULL FROM public.places p WHERE p.deleted_at IS NULL
 UNION ALL SELECT 'new_checkin',c.created_at,NULL,private.ceo_country(coalesce(nullif(p.country_name,''),p.country_code::text)),NULL,c.id::text,p.name,c.review_status,1,NULL FROM public.place_checkins c JOIN public.places p ON p.id=c.place_id
 UNION ALL SELECT 'new_report',r.created_at,NULL,private.ceo_country(coalesce(nullif(p.country_name,''),p.country_code::text)),NULL,r.id::text,'Prijava sadržaja',r.status,1,NULL FROM public.place_reports r LEFT JOIN public.places p ON p.id=r.place_id
 UNION ALL SELECT 'open_report',NULL,NULL,private.ceo_country(coalesce(nullif(p.country_name,''),p.country_code::text)),NULL,r.id::text,'Prijava sadržaja',r.status,1,NULL FROM public.place_reports r LEFT JOIN public.places p ON p.id=r.place_id WHERE r.resolved_at IS NULL
 UNION ALL SELECT 'agent_admitted',d.day_utc::timestamp AT TIME ZONE 'Europe/Belgrade',NULL,NULL,NULL,d.day_utc::text,'AI zahtevi (UTC)','admitted',d.admitted,NULL FROM private.ceo_agent_daily d
 UNION ALL SELECT 'agent_guest',d.day_utc::timestamp AT TIME ZONE 'Europe/Belgrade',NULL,NULL,NULL,d.day_utc::text,'AI gosti (UTC)','admitted',d.guests,NULL FROM private.ceo_agent_daily d;
REVOKE ALL ON private.ceo_facts FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION private.ceo_guard(p_from date,p_to date,p_group text,p_category text,p_country text)
RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT private.phase1_active_admin() THEN RAISE EXCEPTION 'Nemate administratorsku dozvolu.' USING ERRCODE='42501'; END IF;
 IF p_from IS NULL OR p_to IS NULL OR p_to<p_from OR p_from<date '2000-01-01' OR p_to>date '2100-01-01' OR p_to-p_from>3660 OR p_group NOT IN ('day','week','month','year') OR p_group IS NULL OR (p_group='day' AND p_to-p_from>399) OR (p_group='week' AND p_to-p_from>2790) THEN RAISE EXCEPTION 'Neispravan period ili grupisanje.'; END IF;
 IF p_category IS NOT NULL AND p_category NOT IN ('adventure','accommodation','service','rental','mixed') OR length(coalesce(p_country,''))>100 THEN RAISE EXCEPTION 'Neispravan filter.'; END IF;
END $$;
REVOKE ALL ON FUNCTION private.ceo_guard(date,date,text,text,text) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION private.ceo_overview(p_from date,p_to date,p_group text,p_category text,p_country text,p_host uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb; start_at timestamptz; end_at timestamptz; prev_at timestamptz; span integer;
BEGIN
 PERFORM private.ceo_guard(p_from,p_to,p_group,p_category,p_country);
 span:=p_to-p_from+1;
 start_at:=p_from::timestamp AT TIME ZONE 'Europe/Belgrade'; end_at:=(p_to+1)::timestamp AT TIME ZONE 'Europe/Belgrade'; prev_at:=(p_from-span)::timestamp AT TIME ZONE 'Europe/Belgrade';
 WITH scoped AS MATERIALIZED (
 SELECT * FROM private.ceo_facts f WHERE (p_category IS NULL OR f.category=p_category) AND (p_country IS NULL OR f.country=p_country) AND (p_host IS NULL OR f.host_id=p_host) AND (f.happened_at IS NULL OR (f.happened_at>=prev_at AND f.happened_at<end_at))
 ), stats AS (SELECT metric,currency, sum(amount) FILTER(WHERE happened_at>=start_at) current_value,sum(amount) FILTER(WHERE happened_at<start_at) previous_value,sum(amount) FILTER(WHERE happened_at IS NULL) snapshot FROM scoped GROUP BY 1,2),
 trend AS (SELECT date_trunc(p_group,happened_at AT TIME ZONE 'Europe/Belgrade')::date bucket,metric,currency,sum(amount) amount FROM scoped WHERE happened_at>=start_at GROUP BY 1,2,3),
 distribution AS (SELECT coalesce(category,'—') category,coalesce(country,'Nepoznato / nije primenljivo') country,metric,currency,sum(amount) amount FROM scoped WHERE happened_at>=start_at OR happened_at IS NULL GROUP BY 1,2,3,4),
 top_hosts AS (SELECT f.host_id,coalesce(p.full_name,p.username,'Domaćin') name,private.ceo_country(p.country) country,count(*) FILTER(WHERE metric='new_booking' AND happened_at>=start_at) bookings,count(*) FILTER(WHERE metric='completed_booking' AND happened_at>=start_at) completed,count(*) FILTER(WHERE metric LIKE 'active_%' AND category IS NOT NULL) listings,count(*) FILTER(WHERE metric='accepted_response' AND happened_at>=start_at) accepted FROM scoped f JOIN public.profiles p ON p.id=f.host_id GROUP BY 1,2,3 ORDER BY completed DESC,bookings DESC,listings DESC, name LIMIT 100)
 SELECT jsonb_build_object('from',p_from,'to',p_to,'previous_from',p_from-span,'previous_to',p_from-1,'group',p_group,'generated_at',now(),
 'stats',coalesce((SELECT jsonb_agg(to_jsonb(s) ORDER BY metric,currency) FROM stats s),'[]'::jsonb),
 'trend',coalesce((SELECT jsonb_agg(to_jsonb(t) ORDER BY bucket,metric,currency) FROM trend t),'[]'::jsonb),
 'distribution',coalesce((SELECT jsonb_agg(to_jsonb(d) ORDER BY country,category,metric) FROM distribution d),'[]'::jsonb),
 'top_hosts',coalesce((SELECT jsonb_agg(to_jsonb(h) ORDER BY completed DESC,bookings DESC,listings DESC,name) FROM top_hosts h),'[]'::jsonb),
 'countries',coalesce((SELECT jsonb_agg(country ORDER BY country) FROM (SELECT DISTINCT country FROM private.ceo_catalog UNION SELECT DISTINCT private.ceo_country(country) FROM public.profiles UNION SELECT DISTINCT private.ceo_country(coalesce(nullif(country_name,''),country_code::text)) FROM public.places) c),'[]'::jsonb),
 'hosts',coalesce((SELECT jsonb_agg(jsonb_build_object('id',id,'name',coalesce(full_name,username,'Domaćin'),'country',private.ceo_country(country)) ORDER BY coalesce(full_name,username,''),id) FROM (SELECT id,full_name,username,country FROM public.profiles WHERE role='host' ORDER BY full_name NULLS LAST,id LIMIT 5000) h),'[]'::jsonb),
 'agent_history_from',(SELECT min(day_utc) FROM private.ceo_agent_daily),
 'automation',coalesce((SELECT jsonb_agg(jsonb_build_object('name',jobname,'active',active,'schedule',schedule) ORDER BY jobname) FROM cron.job WHERE jobname LIKE 'meetoutdoors-%'),'[]'::jsonb)
 ) INTO result;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION private.ceo_overview(date,date,text,text,text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.ceo_overview(date,date,text,text,text,uuid) TO authenticated;
CREATE OR REPLACE FUNCTION public.admin_ceo_overview(p_from date,p_to date,p_group text DEFAULT 'day',p_category text DEFAULT NULL,p_country text DEFAULT NULL,p_host uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$ SELECT private.ceo_overview(p_from,p_to,p_group,p_category,p_country,p_host); $$;
REVOKE ALL ON FUNCTION public.admin_ceo_overview(date,date,text,text,text,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_ceo_overview(date,date,text,text,text,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION private.ceo_details(p_from date,p_to date,p_metric text,p_category text,p_country text,p_host uuid,p_search text,p_limit integer,p_offset integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb;
BEGIN
 PERFORM private.ceo_guard(p_from,p_to,'year',p_category,p_country);
 IF length(coalesce(p_metric,''))>80 OR length(coalesce(p_search,''))>100 OR coalesce(p_offset,0)<0 OR coalesce(p_offset,0)>1000000 THEN RAISE EXCEPTION 'Neispravan filter.'; END IF;
 WITH scoped AS MATERIALIZED (SELECT f.*,coalesce(h.full_name,h.username) host_name FROM private.ceo_facts f LEFT JOIN public.profiles h ON h.id=f.host_id WHERE f.metric=p_metric AND (f.happened_at IS NULL OR (f.happened_at>=p_from::timestamp AT TIME ZONE 'Europe/Belgrade' AND f.happened_at<(p_to+1)::timestamp AT TIME ZONE 'Europe/Belgrade')) AND (p_category IS NULL OR f.category=p_category) AND (p_country IS NULL OR f.country=p_country) AND (p_host IS NULL OR f.host_id=p_host) AND (nullif(btrim(p_search),'') IS NULL OR position(lower(btrim(p_search)) IN lower(concat_ws(' ',f.label,f.source_id,f.status,h.full_name,h.username)))>0)),
 page AS (SELECT * FROM scoped ORDER BY happened_at DESC NULLS LAST,source_id LIMIT greatest(1,least(coalesce(p_limit,50),100)) OFFSET coalesce(p_offset,0))
 SELECT jsonb_build_object('total',(SELECT count(*) FROM scoped),'rows',coalesce((SELECT jsonb_agg(to_jsonb(pg) ORDER BY happened_at DESC NULLS LAST,source_id) FROM page pg),'[]'::jsonb)) INTO result;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION private.ceo_details(date,date,text,text,text,uuid,text,integer,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.ceo_details(date,date,text,text,text,uuid,text,integer,integer) TO authenticated;
CREATE OR REPLACE FUNCTION public.admin_ceo_details(p_from date,p_to date,p_metric text,p_category text DEFAULT NULL,p_country text DEFAULT NULL,p_host uuid DEFAULT NULL,p_search text DEFAULT NULL,p_limit integer DEFAULT 50,p_offset integer DEFAULT 0)
RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$ SELECT private.ceo_details(p_from,p_to,p_metric,p_category,p_country,p_host,p_search,p_limit,p_offset); $$;
REVOKE ALL ON FUNCTION public.admin_ceo_details(date,date,text,text,text,uuid,text,integer,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_ceo_details(date,date,text,text,text,uuid,text,integer,integer) TO authenticated;

CREATE OR REPLACE FUNCTION private.ceo_expense_change(p_action text,p_id uuid,p_date date,p_category text,p_description text,p_amount numeric,p_currency text,p_reason text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result uuid;
BEGIN
 IF NOT private.phase1_active_admin() THEN RAISE EXCEPTION 'Nemate administratorsku dozvolu.' USING ERRCODE='42501'; END IF;
 IF p_action='add' THEN
 IF p_date IS NULL OR p_date> (now() AT TIME ZONE 'Europe/Belgrade')::date OR p_date<date '2000-01-01' OR p_amount IS NULL OR NOT (p_amount>0 AND p_amount<1000000000000) THEN RAISE EXCEPTION 'Neispravan datum ili iznos.'; END IF;
 INSERT INTO private.ceo_expenses(expense_date,category,description,amount,currency,created_by) VALUES(p_date,p_category,btrim(p_description),p_amount,p_currency,auth.uid()) RETURNING id INTO result;
 ELSIF p_action='void' THEN
 IF length(btrim(coalesce(p_reason,''))) NOT BETWEEN 5 AND 300 THEN RAISE EXCEPTION 'Unesi razlog ispravke (5–300 znakova).'; END IF;
 UPDATE private.ceo_expenses SET voided_at=now(),voided_by=auth.uid(),void_reason=btrim(p_reason) WHERE id=p_id AND voided_at IS NULL RETURNING id INTO result;
 IF result IS NULL THEN RAISE EXCEPTION 'Trošak nije pronađen ili je već storniran.'; END IF;
 ELSE RAISE EXCEPTION 'Nepoznata akcija.'; END IF;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION private.ceo_expense_change(text,uuid,date,text,text,numeric,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.ceo_expense_change(text,uuid,date,text,text,numeric,text,text) TO authenticated;
CREATE OR REPLACE FUNCTION public.admin_ceo_expense_change(p_action text,p_id uuid DEFAULT NULL,p_date date DEFAULT NULL,p_category text DEFAULT NULL,p_description text DEFAULT NULL,p_amount numeric DEFAULT NULL,p_currency text DEFAULT NULL,p_reason text DEFAULT NULL)
RETURNS uuid LANGUAGE sql SET search_path='' AS $$ SELECT private.ceo_expense_change(p_action,p_id,p_date,p_category,p_description,p_amount,p_currency,p_reason); $$;
REVOKE ALL ON FUNCTION public.admin_ceo_expense_change(text,uuid,date,text,text,numeric,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_ceo_expense_change(text,uuid,date,text,text,numeric,text,text) TO authenticated;
