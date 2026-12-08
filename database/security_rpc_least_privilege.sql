-- MeetOutdoors: restrict legacy/internal RPCs and protect signed-in actions.
-- Preserve the nine intentionally public read endpoints; no data changes.
-- Existing grants to authenticated/service_role are kept on signed-in actions.
REVOKE EXECUTE ON FUNCTION public.accept_place_host_tag(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.claim_explorer_reward(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.create_place(text,uuid,double precision,double precision,text,text,character,text,text,text,text,public.place_location_precision,integer,text,integer,text,boolean,boolean,text[],text[]) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.create_verified_checkin(uuid,double precision,double precision,double precision,text,public.checkin_visibility,timestamp with time zone) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_host_demand_intelligence() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_host_intelligence_analytics() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.is_current_user_admin() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.is_explore_admin() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.preview_place_protection(double precision,double precision) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.reject_place_host_tag(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.remove_own_place(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.remove_place_host_tag(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.search_adventure_inventory(text,text,date,date,integer,numeric,text,text,text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.update_outdoor_dna_from_intent(text,text,numeric,text,boolean,integer,text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.current_user_is_host() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.current_user_owns_event(bigint) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.current_user_owns_package(uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.evaluate_user_achievements(uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.find_matching_adventure_events(text,date,date,integer,integer) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.find_matching_adventure_packages(text,text,date,date,integer,numeric,text,text,integer) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.get_location_protection_rule(double precision,double precision) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.guard_adventure_intent_changes() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.get_ranked_marketplace_demands(integer,integer) FROM PUBLIC, anon;

-- Fail closed if any intended grants were inherited or public reads were lost.
DO $check$
DECLARE sig text;
BEGIN
  FOREACH sig IN ARRAY ARRAY['public.accept_place_host_tag(uuid)',
    'public.claim_explorer_reward(uuid)',
    'public.create_place(text,uuid,double precision,double precision,text,text,character,text,text,text,text,public.place_location_precision,integer,text,integer,text,boolean,boolean,text[],text[])',
    'public.create_verified_checkin(uuid,double precision,double precision,double precision,text,public.checkin_visibility,timestamp with time zone)',
    'public.get_host_demand_intelligence()',
    'public.get_host_intelligence_analytics()',
    'public.is_current_user_admin()',
    'public.is_explore_admin()',
    'public.preview_place_protection(double precision,double precision)',
    'public.reject_place_host_tag(uuid)',
    'public.remove_own_place(uuid)',
    'public.remove_place_host_tag(uuid)',
    'public.search_adventure_inventory(text,text,date,date,integer,numeric,text,text,text)',
    'public.update_outdoor_dna_from_intent(text,text,numeric,text,boolean,integer,text)',
    'public.current_user_is_host()',
    'public.current_user_owns_event(bigint)',
    'public.current_user_owns_package(uuid)',
    'public.evaluate_user_achievements(uuid)',
    'public.find_matching_adventure_events(text,date,date,integer,integer)',
    'public.find_matching_adventure_packages(text,text,date,date,integer,numeric,text,text,integer)',
    'public.get_location_protection_rule(double precision,double precision)',
    'public.guard_adventure_intent_changes()',
    'public.get_ranked_marketplace_demands(integer,integer)'] LOOP
    IF has_function_privilege('anon',sig,'EXECUTE') THEN RAISE EXCEPTION 'Unexpected guest grant: %',sig; END IF;
  END LOOP;
  FOREACH sig IN ARRAY ARRAY['public.current_user_is_host()',
    'public.current_user_owns_event(bigint)',
    'public.current_user_owns_package(uuid)',
    'public.evaluate_user_achievements(uuid)',
    'public.find_matching_adventure_events(text,date,date,integer,integer)',
    'public.find_matching_adventure_packages(text,text,date,date,integer,numeric,text,text,integer)',
    'public.get_location_protection_rule(double precision,double precision)',
    'public.guard_adventure_intent_changes()'] LOOP
    IF has_function_privilege('authenticated',sig,'EXECUTE') THEN RAISE EXCEPTION 'Unexpected client grant: %',sig; END IF;
  END LOOP;
  FOREACH sig IN ARRAY ARRAY['public.accept_place_host_tag(uuid)',
    'public.claim_explorer_reward(uuid)',
    'public.create_place(text,uuid,double precision,double precision,text,text,character,text,text,text,text,public.place_location_precision,integer,text,integer,text,boolean,boolean,text[],text[])',
    'public.create_verified_checkin(uuid,double precision,double precision,double precision,text,public.checkin_visibility,timestamp with time zone)',
    'public.get_host_demand_intelligence()',
    'public.get_host_intelligence_analytics()',
    'public.is_current_user_admin()',
    'public.is_explore_admin()',
    'public.preview_place_protection(double precision,double precision)',
    'public.reject_place_host_tag(uuid)',
    'public.remove_own_place(uuid)',
    'public.remove_place_host_tag(uuid)',
    'public.search_adventure_inventory(text,text,date,date,integer,numeric,text,text,text)',
    'public.update_outdoor_dna_from_intent(text,text,numeric,text,boolean,integer,text)'] LOOP
    IF NOT has_function_privilege('authenticated',sig,'EXECUTE') THEN RAISE EXCEPTION 'Signed-in endpoint unavailable: %',sig; END IF;
  END LOOP;
  FOREACH sig IN ARRAY ARRAY['public.get_complete_host_ids()',
    'public.get_event_booking_availability(bigint,timestamp with time zone)',
    'public.get_event_booking_details(bigint)',
    'public.get_event_interested_count(bigint)',
    'public.get_host_review_summary(uuid)',
    'public.get_host_verified_reviews(uuid,integer,integer)',
    'public.get_package_remaining_capacity(uuid)',
    'public.get_resource_booking_packages(text,bigint)',
    'public.search_agent_hosts_preview(text,text,boolean,boolean,boolean,boolean,integer,integer)'] LOOP
    IF NOT has_function_privilege('anon',sig,'EXECUTE') OR NOT has_function_privilege('authenticated',sig,'EXECUTE') THEN RAISE EXCEPTION 'Public endpoint unavailable: %',sig; END IF;
  END LOOP;
END $check$;
