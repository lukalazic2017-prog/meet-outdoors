
CREATE OR REPLACE VIEW private.ceo_facts_extended AS SELECT * FROM private.ceo_facts
UNION ALL SELECT 'registered_'||p.role::text,NULL,NULL,private.ceo_country(p.country),CASE WHEN p.role='host' THEN p.id ELSE NULL END,p.id::text,coalesce(p.full_name,p.username,'Nalog'),p.account_status,1,NULL FROM public.profiles p
UNION ALL SELECT 'blocked_account',NULL,NULL,private.ceo_country(p.country),CASE WHEN p.role='host' THEN p.id ELSE NULL END,p.id::text,coalesce(p.full_name,p.username,'Nalog'),p.account_status,1,NULL FROM public.profiles p WHERE p.account_status IN ('banned','suspended')
UNION ALL SELECT 'new_legal_consent',p.legal_consent_at,NULL,private.ceo_country(p.country),CASE WHEN p.role='host' THEN p.id ELSE NULL END,p.id::text,coalesce(p.full_name,p.username,'Nalog'),p.legal_consent_version,1,NULL FROM public.profiles p WHERE p.legal_consent_at IS NOT NULL
UNION ALL SELECT 'catalog_total_'||c.category,NULL,c.category,c.country,c.host_id,c.id,c.title,CASE WHEN c.active THEN 'active' ELSE 'inactive' END,1,NULL FROM private.ceo_catalog c
UNION ALL SELECT 'new_unit',u.created_at,'accommodation',private.ceo_country(p.country),u.host_id,u.id::text,u.title,CASE WHEN u.is_active THEN 'active' ELSE 'inactive' END,1,NULL FROM public.accommodation_units u LEFT JOIN public.profiles p ON p.id=u.host_id
UNION ALL SELECT 'active_unit',NULL,'accommodation',private.ceo_country(p.country),u.host_id,u.id::text,u.title,'active',1,NULL FROM public.accommodation_units u JOIN public.host_accommodations a ON a.id=u.accommodation_id JOIN public.profiles p ON p.id=u.host_id WHERE u.is_active AND a.is_active AND p.account_status='active'
UNION ALL SELECT 'new_variant',v.created_at,o.offer_type,private.ceo_country(p.country),v.host_id,v.id::text,v.title,CASE WHEN v.is_active THEN 'active' ELSE 'inactive' END,1,NULL FROM public.host_offer_variants v JOIN public.host_offers o ON o.id=v.offer_id LEFT JOIN public.profiles p ON p.id=v.host_id
UNION ALL SELECT 'active_variant',NULL,o.offer_type,private.ceo_country(p.country),v.host_id,v.id::text,v.title,'active',1,NULL FROM public.host_offer_variants v JOIN public.host_offers o ON o.id=v.offer_id JOIN public.profiles p ON p.id=v.host_id WHERE v.is_active AND o.is_active AND p.account_status='active'
UNION ALL SELECT 'new_ski_offer',o.created_at,'service',private.ceo_country(p.country),o.host_id,o.id::text,o.title,CASE WHEN o.is_active THEN 'active' ELSE 'inactive' END,1,NULL FROM public.host_offers o LEFT JOIN public.profiles p ON p.id=o.host_id WHERE o.offer_type='service' AND o.ski_lesson IS NOT NULL AND o.ski_lesson<>'{}'::jsonb
UNION ALL SELECT 'active_ski_offer',NULL,'service',private.ceo_country(p.country),o.host_id,o.id::text,o.title,'active',1,NULL FROM public.host_offers o JOIN public.profiles p ON p.id=o.host_id WHERE o.offer_type='service' AND o.is_active AND p.account_status='active' AND o.ski_lesson IS NOT NULL AND o.ski_lesson<>'{}'::jsonb
UNION ALL SELECT 'accommodation_inquiry',i.created_at,'accommodation',private.ceo_country(p.country),i.host_id,i.id::text,a.title,i.status,1,NULL FROM public.host_accommodation_inquiries i JOIN public.host_accommodations a ON a.id=i.accommodation_id LEFT JOIN public.profiles p ON p.id=i.host_id
UNION ALL SELECT 'offer_inquiry',i.created_at,o.offer_type,private.ceo_country(p.country),i.host_id,i.id::text,o.title,i.status,1,NULL FROM public.host_offer_inquiries i JOIN public.host_offers o ON o.id=i.offer_id LEFT JOIN public.profiles p ON p.id=i.host_id
UNION ALL SELECT 'booking_checkin',c.checked_in_at,b.booking_category,b.country,c.host_id,c.id::text,b.title,c.status,1,NULL FROM public.booking_checkins c JOIN private.ceo_booking b ON b.id=c.booking_id WHERE c.checked_in_at IS NOT NULL
UNION ALL SELECT 'booking_confirmation',c.confirmed_at,b.booking_category,b.country,b.host_id,c.booking_id::text||':'||c.participant_role,b.title,c.outcome,1,NULL FROM public.booking_completion_confirmations c JOIN private.ceo_booking b ON b.id=c.booking_id
UNION ALL SELECT 'booking_reminder',c.created_at,b.booking_category,b.country,b.host_id,c.id::text,b.title,c.reminder_type,1,NULL FROM public.booking_outcome_reminders c JOIN private.ceo_booking b ON b.id=c.booking_id
UNION ALL SELECT 'marketplace_outcome',o.reported_at,i.intent_type,private.ceo_country(p.country),r.host_id,o.response_id::text||':'||o.party,coalesce(i.activity,'Smeštaj'),o.outcome,1,NULL FROM marketplace_monitor_private.outcomes o JOIN public.adventure_intent_responses r ON r.id=o.response_id JOIN public.adventure_intents i ON i.id=r.intent_id LEFT JOIN public.profiles p ON p.id=r.host_id
UNION ALL SELECT 'host_analytics_event',e.created_at,coalesce(pk.booking_category,CASE WHEN e.event_id IS NOT NULL THEN 'adventure' END),private.ceo_country(p.country),e.host_id,e.id::text,e.action,e.source,1,NULL FROM public.host_analytics_events e LEFT JOIN public.profiles p ON p.id=e.host_id LEFT JOIN public.packages pk ON pk.id=e.package_id
UNION ALL SELECT 'admin_action',a.created_at,NULL,NULL,NULL,a.id::text,a.action,a.entity_type,1,NULL FROM public.explore_admin_log a
UNION ALL SELECT 'draft_invoice',NULL,NULL,private.ceo_country(p.country),i.host_id,i.id::text,coalesce(i.invoice_number,'Nacrt obračuna'),i.status,1,NULL FROM public.host_invoices i LEFT JOIN public.profiles p ON p.id=i.host_id WHERE i.status='draft'
UNION ALL SELECT 'email_invoice_accepted',e.accepted_at,NULL,private.ceo_country(p.country),i.host_id,e.invoice_id::text,coalesce(i.invoice_number,'Obračun'),e.state,1,NULL FROM private.invoice_email_outbox e JOIN public.host_invoices i ON i.id=e.invoice_id LEFT JOIN public.profiles p ON p.id=i.host_id WHERE e.accepted_at IS NOT NULL
UNION ALL SELECT 'invoice_email_attention',NULL,NULL,private.ceo_country(p.country),i.host_id,e.invoice_id::text,coalesce(i.invoice_number,'Obračun'),e.state,1,NULL FROM private.invoice_email_outbox e JOIN public.host_invoices i ON i.id=e.invoice_id LEFT JOIN public.profiles p ON p.id=i.host_id WHERE e.accepted_at IS NULL AND (e.attempts>0 OR e.uncertain);
REVOKE ALL ON private.ceo_facts_extended FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION private.ceo_overview(p_from date, p_to date, p_group text, p_category text, p_country text, p_host uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE result jsonb; start_at timestamptz; end_at timestamptz; prev_at timestamptz; span integer;
BEGIN
 PERFORM private.ceo_guard(p_from,p_to,p_group,p_category,p_country);
 span:=p_to-p_from+1;
 start_at:=p_from::timestamp AT TIME ZONE 'Europe/Belgrade'; end_at:=(p_to+1)::timestamp AT TIME ZONE 'Europe/Belgrade'; prev_at:=(p_from-span)::timestamp AT TIME ZONE 'Europe/Belgrade';
 WITH scoped AS MATERIALIZED (
 SELECT * FROM private.ceo_facts_extended f WHERE (p_category IS NULL OR f.category=p_category) AND (p_country IS NULL OR f.country=p_country) AND (p_host IS NULL OR f.host_id=p_host) AND (f.happened_at IS NULL OR (f.happened_at>=prev_at AND f.happened_at<end_at))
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
END $function$
;
CREATE OR REPLACE FUNCTION private.ceo_details(p_from date, p_to date, p_metric text, p_category text, p_country text, p_host uuid, p_search text, p_limit integer, p_offset integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE result jsonb;
BEGIN
 PERFORM private.ceo_guard(p_from,p_to,'year',p_category,p_country);
 IF length(coalesce(p_metric,''))>80 OR length(coalesce(p_search,''))>100 OR coalesce(p_offset,0)<0 OR coalesce(p_offset,0)>1000000 THEN RAISE EXCEPTION 'Neispravan filter.'; END IF;
 WITH scoped AS MATERIALIZED (SELECT f.*,coalesce(h.full_name,h.username) host_name FROM private.ceo_facts_extended f LEFT JOIN public.profiles h ON h.id=f.host_id WHERE f.metric=p_metric AND (f.happened_at IS NULL OR (f.happened_at>=p_from::timestamp AT TIME ZONE 'Europe/Belgrade' AND f.happened_at<(p_to+1)::timestamp AT TIME ZONE 'Europe/Belgrade')) AND (p_category IS NULL OR f.category=p_category) AND (p_country IS NULL OR f.country=p_country) AND (p_host IS NULL OR f.host_id=p_host) AND (nullif(btrim(p_search),'') IS NULL OR position(lower(btrim(p_search)) IN lower(concat_ws(' ',f.label,f.source_id,f.status,h.full_name,h.username)))>0)),
 page AS (SELECT * FROM scoped ORDER BY happened_at DESC NULLS LAST,source_id LIMIT greatest(1,least(coalesce(p_limit,50),100)) OFFSET coalesce(p_offset,0))
 SELECT jsonb_build_object('total',(SELECT count(*) FROM scoped),'rows',coalesce((SELECT jsonb_agg(to_jsonb(pg) ORDER BY happened_at DESC NULLS LAST,source_id) FROM page pg),'[]'::jsonb)) INTO result;
 RETURN result;
END $function$
;
CREATE OR REPLACE FUNCTION private.ceo_detail_page(p_from date, p_to date, p_metric text, p_category text, p_country text, p_host uuid, p_search text, p_limit integer, p_offset integer, p_currency text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE result jsonb;
BEGIN
 PERFORM private.ceo_guard(p_from,p_to,'year',p_category,p_country);
 IF length(coalesce(p_metric,''))>80 OR length(coalesce(p_search,''))>100 OR coalesce(p_offset,0)<0 OR coalesce(p_offset,0)>1000000 THEN RAISE EXCEPTION 'Neispravan filter.'; END IF;
 WITH scoped AS MATERIALIZED (SELECT f.*,coalesce(h.full_name,h.username) host_name FROM private.ceo_facts_extended f LEFT JOIN public.profiles h ON h.id=f.host_id WHERE f.metric=p_metric AND (p_currency IS NULL OR f.currency=p_currency) AND (f.happened_at IS NULL OR (f.happened_at>=p_from::timestamp AT TIME ZONE 'Europe/Belgrade' AND f.happened_at<(p_to+1)::timestamp AT TIME ZONE 'Europe/Belgrade')) AND (p_category IS NULL OR f.category=p_category) AND (p_country IS NULL OR f.country=p_country) AND (p_host IS NULL OR f.host_id=p_host) AND (nullif(btrim(p_search),'') IS NULL OR position(lower(btrim(p_search)) IN lower(concat_ws(' ',f.label,f.source_id,f.status,h.full_name,h.username)))>0)),
 page AS (SELECT * FROM scoped ORDER BY happened_at DESC NULLS LAST,source_id LIMIT greatest(1,least(coalesce(p_limit,50),100)) OFFSET coalesce(p_offset,0))
 SELECT jsonb_build_object('total',(SELECT count(*) FROM scoped),'rows',coalesce((SELECT jsonb_agg(to_jsonb(pg) ORDER BY happened_at DESC NULLS LAST,source_id) FROM page pg),'[]'::jsonb)) INTO result;
 RETURN result;
END $function$
;
REVOKE ALL ON FUNCTION private.ceo_detail_page(date,date,text,text,text,uuid,text,integer,integer,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.ceo_detail_page(date,date,text,text,text,uuid,text,integer,integer,text) TO authenticated;
CREATE OR REPLACE FUNCTION public.admin_ceo_detail_page(p_from date,p_to date,p_metric text,p_category text DEFAULT NULL,p_country text DEFAULT NULL,p_host uuid DEFAULT NULL,p_search text DEFAULT NULL,p_limit integer DEFAULT 50,p_offset integer DEFAULT 0,p_currency text DEFAULT NULL)
RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$ SELECT private.ceo_detail_page(p_from,p_to,p_metric,p_category,p_country,p_host,p_search,p_limit,p_offset,p_currency); $$;
REVOKE ALL ON FUNCTION public.admin_ceo_detail_page(date,date,text,text,text,uuid,text,integer,integer,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_ceo_detail_page(date,date,text,text,text,uuid,text,integer,integer,text) TO authenticated;
