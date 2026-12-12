-- Batch existing reads. All wrappers run with the caller's privileges and RLS.
CREATE FUNCTION public.get_home_profile_counts()
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO '' AS $$
 SELECT jsonb_build_object('users',count(*),'hosts',count(*) FILTER(WHERE role='host' AND account_status='active'))
 FROM public.profiles;
$$;
CREATE FUNCTION public.get_home_stays()
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO '' AS $$
 WITH eligible AS MATERIALIZED (
 SELECT a.id,a.host_id,a.title,a.type,a.location,a.max_guests,a.price_per_night,a.currency,a.price_on_request,a.cover_url,a.created_at,a.is_active
 FROM public.host_accommodations a
 WHERE a.is_active=true AND a.host_id IN(SELECT host_id FROM public.get_complete_host_ids())
 ), recent AS (
 SELECT * FROM eligible ORDER BY created_at DESC,id ASC LIMIT 8
 )
 SELECT jsonb_build_object('count',(SELECT count(*) FROM eligible),'items',coalesce((SELECT jsonb_agg(to_jsonb(r) ORDER BY r.created_at DESC,r.id ASC) FROM recent r),'[]'::jsonb));
$$;
CREATE FUNCTION public.get_my_auth_context()
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO '' AS $$
 SELECT jsonb_build_object('profile',to_jsonb(p),'complete',public.is_my_profile_complete())
 FROM public.get_my_profile() p;
$$;
CREATE FUNCTION public.get_my_home_host_counts()
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO '' AS $$
 SELECT jsonb_build_object('events',(SELECT count(*) FROM public.events WHERE host_id=(SELECT auth.uid()) AND is_active=true),'stays',(SELECT count(*) FROM public.host_accommodations WHERE host_id=(SELECT auth.uid()) AND is_active=true))
 WHERE auth.uid() IS NOT NULL;
$$;
REVOKE ALL ON FUNCTION public.get_home_profile_counts(),public.get_home_stays(),public.get_my_auth_context(),public.get_my_home_host_counts() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_home_profile_counts(),public.get_home_stays() TO anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_auth_context(),public.get_my_home_host_counts() TO authenticated;
