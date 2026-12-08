-- Marketplace oversight and explicit outcome reporting. No booking/commission changes.
CREATE SCHEMA IF NOT EXISTS marketplace_monitor_private;
REVOKE ALL ON SCHEMA marketplace_monitor_private FROM PUBLIC,anon,authenticated;
GRANT USAGE ON SCHEMA marketplace_monitor_private TO authenticated;

CREATE TABLE IF NOT EXISTS marketplace_monitor_private.outcomes (
  response_id uuid NOT NULL REFERENCES public.adventure_intent_responses(id) ON DELETE CASCADE,
  party text NOT NULL CHECK (party IN ('user','host')),
  outcome text NOT NULL CHECK (outcome IN ('realized','not_realized')),
  reported_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (response_id,party)
);
ALTER TABLE marketplace_monitor_private.outcomes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE marketplace_monitor_private.outcomes FROM PUBLIC,anon,authenticated;

-- Internal state is based only on reports, never on the date or accepted status.
CREATE OR REPLACE FUNCTION marketplace_monitor_private.state(p_response_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
  WITH votes AS (
    SELECT max(outcome) FILTER (WHERE party='user') AS u,
           max(outcome) FILTER (WHERE party='host') AS h,
           max(reported_at) FILTER (WHERE party='user') AS ut,
           max(reported_at) FILTER (WHERE party='host') AS ht
    FROM marketplace_monitor_private.outcomes WHERE response_id=p_response_id
  )
  SELECT jsonb_build_object(
    'status',CASE WHEN u IS NULL AND h IS NULL THEN 'awaiting'
                  WHEN u IS NULL OR h IS NULL THEN 'one_report'
                  WHEN u<>h THEN 'conflict'
                  ELSE u END,
    'user_outcome',u,'host_outcome',h,'user_reported_at',ut,'host_reported_at',ht
  ) FROM votes;
$$;
REVOKE ALL ON FUNCTION marketplace_monitor_private.state(uuid) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION marketplace_monitor_private.participant_outcome(p_response_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE a uuid:=auth.uid(); r record; party text; result jsonb;
BEGIN
  IF a IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=a AND account_status='active') THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501';
  END IF;
  SELECT i.user_id,r0.host_id INTO r FROM public.adventure_intent_responses r0
  JOIN public.adventure_intents i ON i.id=r0.intent_id
  WHERE r0.id=p_response_id AND r0.status='accepted' AND i.status='matched';
  IF NOT FOUND OR a NOT IN (r.user_id,r.host_id) THEN RAISE EXCEPTION 'Not a participant' USING ERRCODE='42501'; END IF;
  party:=CASE WHEN a=r.user_id THEN 'user' ELSE 'host' END;
  result:=marketplace_monitor_private.state(p_response_id);
  RETURN result||jsonb_build_object('party',party,'own_outcome',result->>(party||'_outcome'));
END;
$$;

CREATE OR REPLACE FUNCTION marketplace_monitor_private.report_outcome(p_response_id uuid,p_outcome text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a uuid:=auth.uid(); r record; party_name text; other_id uuid; before_state jsonb; after_state jsonb; previous text;
BEGIN
  IF p_outcome IS NULL OR p_outcome NOT IN ('realized','not_realized') THEN RAISE EXCEPTION 'Invalid outcome'; END IF;
  IF a IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=a AND account_status='active' AND onboarding_required IS NOT TRUE) THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501';
  END IF;
  -- Serialize concurrent reports for this accepted offer.
  SELECT i.id AS intent_id,i.user_id,r0.host_id INTO r FROM public.adventure_intent_responses r0
  JOIN public.adventure_intents i ON i.id=r0.intent_id
  WHERE r0.id=p_response_id AND r0.status='accepted' AND i.status='matched'
  FOR UPDATE OF r0;
  IF NOT FOUND OR a NOT IN (r.user_id,r.host_id) THEN RAISE EXCEPTION 'Not a participant' USING ERRCODE='42501'; END IF;
  party_name:=CASE WHEN a=r.user_id THEN 'user' ELSE 'host' END;
  other_id:=CASE WHEN party_name='user' THEN r.host_id ELSE r.user_id END;
  before_state:=marketplace_monitor_private.state(p_response_id);
  previous:=before_state->>(party_name||'_outcome');
  IF previous=p_outcome THEN RETURN before_state||jsonb_build_object('party',party_name,'own_outcome',previous); END IF;
  IF before_state->>'status' IN ('realized','not_realized') THEN RAISE EXCEPTION 'Both participants already confirmed the outcome'; END IF;
  INSERT INTO marketplace_monitor_private.outcomes(response_id,party,outcome,reported_at)
  VALUES(p_response_id,party_name,p_outcome,now())
  ON CONFLICT(response_id,party) DO UPDATE SET outcome=excluded.outcome,reported_at=excluded.reported_at;
  after_state:=marketplace_monitor_private.state(p_response_id);
  -- A first report or a resolved outcome creates one in-app status reminder.
  IF previous IS NULL OR after_state->>'status' IN ('realized','not_realized') THEN
    INSERT INTO public.notifications(user_id,type,title,message,adventure_intent_id,from_user_id,is_read)
    VALUES(other_id,CASE WHEN party_name='user' THEN 'marketplace_outcome_host' ELSE 'marketplace_outcome_user' END,
      CASE WHEN after_state->>'status'='realized' THEN 'Realizacija je potvrđena'
           WHEN after_state->>'status'='not_realized' THEN 'Nerealizovana ponuda potvrđena'
           ELSE 'Potvrdi ishod dogovora' END,
      CASE WHEN after_state->>'status' IN ('realized','not_realized') THEN 'Obe strane su potvrdile ishod dogovora na Marketplace-u.'
           ELSE 'Druga strana je evidentirala ishod. Otvori dogovor i potvrdi da li je realizovan.' END,
      r.intent_id,a,false);
  END IF;
  RETURN after_state||jsonb_build_object('party',party_name,'own_outcome',p_outcome);
END;
$$;

-- Admin-only, paginated overview. No private contact numbers or emails returned.
CREATE OR REPLACE FUNCTION marketplace_monitor_private.admin_list(p_query text,p_stage text,p_type text,p_limit integer,p_offset integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb;
BEGIN
  IF NOT private.phase1_active_admin() THEN RAISE EXCEPTION 'Administrator access required' USING ERRCODE='42501'; END IF;
  WITH offers AS (
    SELECT intent_id,count(*) AS offers_count,count(*) FILTER(WHERE status='pending') AS pending_count,
      max(updated_at) AS last_offer_at,(array_agg(id ORDER BY accepted_at DESC NULLS LAST,id) FILTER(WHERE status='accepted'))[1] AS accepted_id
    FROM public.adventure_intent_responses GROUP BY intent_id
  ), base AS (
    SELECT i.id,i.intent_type,i.activity,i.location_text,i.start_date,i.end_date,i.people_count,
      i.budget_per_person,i.currency,i.status,i.revision,i.created_at,i.updated_at,
      jsonb_build_object('id',p.id,'full_name',nullif(btrim(p.full_name),''),'username',p.username,'avatar_url',p.avatar_url,'role',p.role) AS requester,
      coalesce(o.offers_count,0) AS offers_count,coalesce(o.pending_count,0) AS pending_count,o.last_offer_at,o.accepted_id,
      CASE WHEN o.accepted_id IS NOT NULL THEN marketplace_monitor_private.state(o.accepted_id)->>'status' ELSE NULL END AS outcome_status
    FROM public.adventure_intents i LEFT JOIN offers o ON o.intent_id=i.id LEFT JOIN public.profiles p ON p.id=i.user_id
  ), coded AS (
    SELECT *,CASE WHEN status='matched' THEN coalesce(outcome_status,'awaiting')
                 WHEN status IN ('closed','cancelled') THEN 'closed'
                 WHEN offers_count=0 THEN 'no_offers'
                 WHEN pending_count=0 THEN 'no_pending'
                 ELSE 'receiving' END AS stage
    FROM base
  ), filtered AS (
    SELECT * FROM coded WHERE (coalesce(p_type,'all')='all' OR intent_type=p_type)
      AND (coalesce(p_stage,'all')='all' OR stage=p_stage OR (p_stage='awaiting' AND stage='one_report'))
      AND (nullif(btrim(p_query),'') IS NULL OR strpos(lower(concat_ws(' ',activity,location_text,requester->>'full_name',requester->>'username')),lower(left(btrim(p_query),200)))>0
          OR EXISTS(SELECT 1 FROM public.adventure_intent_responses r JOIN public.profiles h ON h.id=r.host_id
            WHERE r.intent_id=coded.id AND strpos(lower(concat_ws(' ',h.full_name,h.username)),lower(left(btrim(p_query),200)))>0))
  ), page AS (
    SELECT * FROM filtered ORDER BY created_at DESC,id DESC LIMIT greatest(1,least(coalesce(p_limit,30),100)) OFFSET greatest(0,coalesce(p_offset,0))
  )
  SELECT jsonb_build_object(
    'summary',(SELECT jsonb_build_object('total',count(*),'no_offers',count(*) FILTER(WHERE stage='no_offers'),
      'receiving',count(*) FILTER(WHERE stage='receiving'),'no_pending',count(*) FILTER(WHERE stage='no_pending'),
      'matched',count(*) FILTER(WHERE status='matched'),'awaiting',count(*) FILTER(WHERE stage IN ('awaiting','one_report')),
      'realized',count(*) FILTER(WHERE stage='realized'),'not_realized',count(*) FILTER(WHERE stage='not_realized'),
      'conflict',count(*) FILTER(WHERE stage='conflict'),'closed',count(*) FILTER(WHERE stage='closed'),
      'offers',coalesce(sum(offers_count),0),'hosts_sent',(SELECT count(DISTINCT host_id) FROM public.adventure_intent_responses),
      'offers_last_7d',(SELECT count(*) FROM public.adventure_intent_responses WHERE created_at>=now()-interval '7 days')) FROM coded),
    'filtered_total',(SELECT count(*) FROM filtered),
    'items',coalesce((SELECT jsonb_agg(to_jsonb(page) ORDER BY created_at DESC,id DESC) FROM page),'[]'::jsonb)
  ) INTO result;
  RETURN result;
END;
$$;

CREATE OR REPLACE FUNCTION marketplace_monitor_private.admin_detail(p_intent_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb;
BEGIN
  IF NOT private.phase1_active_admin() THEN RAISE EXCEPTION 'Administrator access required' USING ERRCODE='42501'; END IF;
  SELECT jsonb_build_object(
    'id',i.id,'intent_type',i.intent_type,'activity',i.activity,'location_text',i.location_text,'start_date',i.start_date,'end_date',i.end_date,
    'people_count',i.people_count,'budget_per_person',i.budget_per_person,'currency',i.currency,'difficulty',i.difficulty,'has_car',i.has_car,
    'notes',i.notes,'status',i.status,'revision',i.revision,'created_at',i.created_at,'updated_at',i.updated_at,
    'requester',jsonb_build_object('id',p.id,'full_name',nullif(btrim(p.full_name),''),'username',p.username,'avatar_url',p.avatar_url,'role',p.role),
    'notified_hosts',(SELECT count(DISTINCT n.user_id) FROM public.notifications n WHERE n.adventure_intent_id=i.id AND n.type IN ('adventure_demand','accommodation_demand','mixed_demand','service_demand','rental_demand')),
    'offers',coalesce((SELECT jsonb_agg(jsonb_build_object(
      'id',r.id,'host',jsonb_build_object('id',h.id,'full_name',nullif(btrim(h.full_name),''),'username',h.username,'avatar_url',h.avatar_url),
      'message',r.message,'proposed_price',r.proposed_price,'currency',r.currency,'status',r.status,'intent_revision',r.intent_revision,
      'created_at',r.created_at,'updated_at',r.updated_at,'accepted_at',r.accepted_at,'package_id',r.package_id,'event_id',r.event_id,
      'listing_title',coalesce(e.title,k.title),'outcome',CASE WHEN r.status='accepted' THEN marketplace_monitor_private.state(r.id) ELSE NULL END)
      ORDER BY r.created_at DESC,r.id DESC)
      FROM public.adventure_intent_responses r LEFT JOIN public.profiles h ON h.id=r.host_id LEFT JOIN public.events e ON e.id=r.event_id LEFT JOIN public.packages k ON k.id=r.package_id WHERE r.intent_id=i.id),'[]'::jsonb)
  ) INTO result FROM public.adventure_intents i LEFT JOIN public.profiles p ON p.id=i.user_id WHERE i.id=p_intent_id;
  IF result IS NULL THEN RAISE EXCEPTION 'Demand not found'; END IF;
  RETURN result;
END;
$$;

-- Public functions are invoker wrappers; privileged implementation is in a non-exposed schema.
CREATE OR REPLACE FUNCTION public.get_marketplace_outcome(p_response_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$ SELECT marketplace_monitor_private.participant_outcome(p_response_id); $$;
CREATE OR REPLACE FUNCTION public.report_marketplace_outcome(p_response_id uuid,p_outcome text)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT marketplace_monitor_private.report_outcome(p_response_id,p_outcome); $$;
CREATE OR REPLACE FUNCTION public.admin_marketplace_list(p_query text DEFAULT '',p_stage text DEFAULT 'all',p_type text DEFAULT 'all',p_limit integer DEFAULT 30,p_offset integer DEFAULT 0)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$ SELECT marketplace_monitor_private.admin_list(p_query,p_stage,p_type,p_limit,p_offset); $$;
CREATE OR REPLACE FUNCTION public.admin_marketplace_detail(p_intent_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$ SELECT marketplace_monitor_private.admin_detail(p_intent_id); $$;
REVOKE ALL ON FUNCTION marketplace_monitor_private.participant_outcome(uuid),marketplace_monitor_private.report_outcome(uuid,text),marketplace_monitor_private.admin_list(text,text,text,integer,integer),marketplace_monitor_private.admin_detail(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION marketplace_monitor_private.participant_outcome(uuid),marketplace_monitor_private.report_outcome(uuid,text),marketplace_monitor_private.admin_list(text,text,text,integer,integer),marketplace_monitor_private.admin_detail(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.get_marketplace_outcome(uuid),public.report_marketplace_outcome(uuid,text),public.admin_marketplace_list(text,text,text,integer,integer),public.admin_marketplace_detail(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_marketplace_outcome(uuid),public.report_marketplace_outcome(uuid,text),public.admin_marketplace_list(text,text,text,integer,integer),public.admin_marketplace_detail(uuid) TO authenticated;
