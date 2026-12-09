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
 top_hosts AS (SELECT f.host_id,coalesce(p.full_name,p.username,'Domaćin') name,private.ceo_country(p.country) country,count(*) FILTER(WHERE metric='new_booking' AND happened_at>=start_at) bookings,count(*) FILTER(WHERE metric='completed_booking' AND happened_at>=start_at) completed,count(*) FILTER(WHERE metric IN ('active_adventure','active_accommodation','active_service','active_rental')) listings,count(*) FILTER(WHERE metric='accepted_response' AND happened_at>=start_at) accepted FROM scoped f JOIN public.profiles p ON p.id=f.host_id GROUP BY 1,2,3 ORDER BY completed DESC,bookings DESC,listings DESC, name LIMIT 100)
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
