
CREATE OR REPLACE FUNCTION private.agent_matched_hosts(p_activity text,p_location text,p_adventure boolean,p_stay boolean,p_service boolean,p_rental boolean,p_people integer,p_limit integer,p_preview boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb; kinds text[]; winter boolean:=coalesce(public.normalize_outdoor_activity(p_activity) IN ('skiing','snowboarding'),false);
BEGIN
 IF NOT p_preview AND NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=auth.uid() AND account_status='active' AND onboarding_required IS NOT TRUE) THEN RAISE EXCEPTION 'Active account required' USING ERRCODE='42501'; END IF;
 IF coalesce(p_people,1) NOT BETWEEN 1 AND 1000 OR length(coalesce(p_activity,''))>300 OR length(coalesce(p_location,''))>300 THEN RAISE EXCEPTION 'Invalid search'; END IF;
 kinds:=array_remove(ARRAY[CASE WHEN p_adventure AND NOT (winter AND p_service) THEN 'adventure' END,CASE WHEN p_stay THEN 'accommodation' END,CASE WHEN p_service THEN 'service' END,CASE WHEN p_rental THEN 'rental' END],NULL);
 WITH matched AS (
 SELECT p.id,p.full_name,p.username,p.avatar_url,p.cover_url,p.city,p.country,p.public_location,
 ARRAY(SELECT k FROM unnest(kinds) k WHERE public.marketplace_host_match_score(p.id,k,CASE WHEN k='accommodation' THEN NULL ELSE p_activity END,p_location)=100
 AND CASE WHEN k='accommodation' THEN EXISTS(SELECT 1 FROM public.host_accommodations a WHERE a.host_id=p.id AND a.is_active IS TRUE AND a.max_guests>=coalesce(p_people,1) AND public.marketplace_location_matches(p_location,a.location,p.city,p.public_location))
 WHEN k='adventure' THEN EXISTS(SELECT 1 FROM public.events e WHERE e.host_id=p.id AND e.is_active IS TRUE AND e.capacity>=coalesce(p_people,1) AND public.marketplace_location_matches(p_location,e.location,p.city,p.public_location) AND EXISTS(SELECT 1 FROM unnest(e.activities) a WHERE public.normalize_outdoor_activity(a)=public.normalize_outdoor_activity(p_activity)))
 ELSE TRUE END) capabilities
 FROM public.profiles p LEFT JOIN public.host_agent_capabilities h ON h.host_id=p.id
 WHERE p.role::text='host' AND p.account_status='active' AND p.onboarding_required IS NOT TRUE AND p.id IS DISTINCT FROM auth.uid() AND coalesce(h.accepts_custom_requests,true)
 ), ranked AS (
 SELECT *,cardinality(capabilities) covered FROM matched WHERE cardinality(capabilities)>0 ORDER BY cardinality(capabilities) DESC,id LIMIT greatest(1,least(coalesce(p_limit,8),20))
 )
 SELECT jsonb_build_object('success',true,'count',count(*),'locked',p_preview,'missing_needs',to_jsonb(ARRAY(SELECT k FROM unnest(kinds) k WHERE NOT EXISTS(SELECT 1 FROM ranked r WHERE k=ANY(r.capabilities)))),'hosts',CASE WHEN p_preview THEN '[]'::jsonb ELSE coalesce(jsonb_agg(jsonb_build_object('host_id',id,'full_name',full_name,'username',username,'avatar_url',avatar_url,'cover_url',cover_url,'city',city,'country',country,'public_location',public_location,'capabilities',capabilities,'covered_needs',covered,'total_needs',cardinality(kinds),'covers_everything',covered=cardinality(kinds),'match_score',100*covered/greatest(cardinality(kinds),1)) ORDER BY covered DESC,id),'[]'::jsonb) END) INTO result FROM ranked;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION private.agent_matched_hosts(text,text,boolean,boolean,boolean,boolean,integer,integer,boolean) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.search_agent_hosts(p_activity text DEFAULT NULL,p_location_text text DEFAULT NULL,p_needs_adventure boolean DEFAULT true,p_needs_accommodation boolean DEFAULT false,p_needs_service boolean DEFAULT false,p_needs_rental boolean DEFAULT false,p_people_count integer DEFAULT 1,p_limit integer DEFAULT 8)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$ SELECT private.agent_matched_hosts(p_activity,p_location_text,p_needs_adventure,p_needs_accommodation,p_needs_service,p_needs_rental,p_people_count,p_limit,false); $$;
CREATE OR REPLACE FUNCTION public.search_agent_hosts_preview(p_activity text DEFAULT NULL,p_location_text text DEFAULT NULL,p_needs_adventure boolean DEFAULT true,p_needs_accommodation boolean DEFAULT false,p_needs_service boolean DEFAULT false,p_needs_rental boolean DEFAULT false,p_people_count integer DEFAULT 1,p_limit integer DEFAULT 20)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$ SELECT private.agent_matched_hosts(p_activity,p_location_text,p_needs_adventure,p_needs_accommodation,p_needs_service,p_needs_rental,p_people_count,p_limit,true); $$;
REVOKE ALL ON FUNCTION public.search_agent_hosts(text,text,boolean,boolean,boolean,boolean,integer,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.search_agent_hosts(text,text,boolean,boolean,boolean,boolean,integer,integer) TO authenticated,service_role;
REVOKE ALL ON FUNCTION public.search_agent_hosts_preview(text,text,boolean,boolean,boolean,boolean,integer,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.search_agent_hosts_preview(text,text,boolean,boolean,boolean,boolean,integer,integer) TO anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.create_marketplace_plan(p_parts jsonb,p_location_text text,p_start_date date,p_end_date date,p_currency text DEFAULT 'RSD',p_has_car boolean DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE part jsonb; item jsonb; items jsonb:='[]'; seen text[]:='{}'; kind text; n int:=0;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
 IF jsonb_typeof(p_parts) IS DISTINCT FROM 'array' OR jsonb_array_length(p_parts) NOT BETWEEN 1 AND 4 THEN RAISE EXCEPTION 'Select 1–4 categories'; END IF;
 FOREACH kind IN ARRAY ARRAY['adventure','accommodation','service','rental'] LOOP
 FOR part IN SELECT value FROM jsonb_array_elements(p_parts) WHERE value->>'type'=kind LOOP
 IF kind=ANY(seen) THEN RAISE EXCEPTION 'Duplicate category'; END IF;
 seen:=array_append(seen,kind);
 item:=public.create_manual_outdoor_demand(kind,part->>'activity',p_location_text,p_start_date,p_end_date,(part->>'people')::int,(part->>'budget')::numeric,p_currency,part->>'difficulty',p_has_car,part->>'notes');
 IF item->>'success' IS DISTINCT FROM 'true' OR item->>'intent_id' IS NULL THEN RAISE EXCEPTION 'Demand not confirmed'; END IF;
 items:=items||jsonb_build_array(item);
 n:=n+coalesce((item->>'hosts_notified')::int,0);
 END LOOP;
 END LOOP;
 IF cardinality(seen)<>jsonb_array_length(p_parts) THEN RAISE EXCEPTION 'Invalid category'; END IF;
 RETURN jsonb_build_object('success',true,'intent_id',items->0->>'intent_id','requests',items,'hosts_notified',n);
END $$;
REVOKE ALL ON FUNCTION public.create_marketplace_plan(jsonb,text,date,date,text,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.create_marketplace_plan(jsonb,text,date,date,text,boolean) TO authenticated,service_role;
CREATE INDEX IF NOT EXISTS mo_responses_event_fk ON public.adventure_intent_responses(event_id);
CREATE INDEX IF NOT EXISTS mo_responses_package_fk ON public.adventure_intent_responses(package_id);
CREATE INDEX IF NOT EXISTS mo_dismissals_intent_fk ON public.adventure_demand_dismissals(intent_id);
CREATE INDEX IF NOT EXISTS mo_notifications_intent_user_type ON public.notifications(adventure_intent_id,user_id,type);
CREATE INDEX IF NOT EXISTS mo_notifications_unread_user ON public.notifications(user_id) WHERE is_read IS FALSE;
CREATE INDEX IF NOT EXISTS mo_events_place_fk ON public.events(place_id);
