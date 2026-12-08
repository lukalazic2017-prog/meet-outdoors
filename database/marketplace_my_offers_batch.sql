-- One authenticated, host-scoped read replaces a request per historical offer.
CREATE OR REPLACE FUNCTION marketplace_preview_private.my_offer_demands(p_intent_ids uuid[])
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE v_host uuid:=auth.uid();
BEGIN
 IF v_host IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=v_host AND p.role='host' AND p.account_status='active' AND p.onboarding_required IS NOT TRUE) THEN
   RAISE EXCEPTION 'Only active hosts can view sent offers' USING ERRCODE='42501';
 END IF;
 IF coalesce(cardinality(p_intent_ids),0)>200 THEN RAISE EXCEPTION 'Too many requests'; END IF;
 RETURN (
   SELECT coalesce(jsonb_agg(jsonb_build_object('id',i.id,'intent_type',i.intent_type,'activity',i.activity,'location_text',i.location_text,'start_date',i.start_date,'end_date',i.end_date,'people_count',i.people_count,'status',i.status,
      'requester',CASE WHEN p.id IS NULL THEN NULL ELSE jsonb_build_object('full_name',nullif(btrim(p.full_name),''),'avatar_url',p.avatar_url) END)
      ORDER BY i.created_at DESC,i.id DESC),'[]'::jsonb)
   FROM public.adventure_intents i
   JOIN public.adventure_intent_responses r ON r.intent_id=i.id AND r.host_id=v_host
   LEFT JOIN public.profiles p ON p.id=i.user_id AND p.account_status='active' AND p.onboarding_required IS NOT TRUE
   WHERE i.id=ANY(p_intent_ids) AND i.user_id<>v_host
 );
END;
$$;
REVOKE ALL ON FUNCTION marketplace_preview_private.my_offer_demands(uuid[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION marketplace_preview_private.my_offer_demands(uuid[]) TO authenticated;
CREATE OR REPLACE FUNCTION public.get_my_marketplace_offer_demands(p_intent_ids uuid[])
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT marketplace_preview_private.my_offer_demands(p_intent_ids);
$$;
REVOKE ALL ON FUNCTION public.get_my_marketplace_offer_demands(uuid[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_marketplace_offer_demands(uuid[]) TO authenticated;
