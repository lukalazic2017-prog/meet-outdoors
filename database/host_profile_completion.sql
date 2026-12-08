-- Derived profile-completion badge, not identity verification.
-- No writes to profiles, auth.users or listings and no scheduled jobs.
-- The dedicated schema is not exposed through PostgREST.
CREATE SCHEMA IF NOT EXISTS host_badges_private;
REVOKE ALL ON SCHEMA host_badges_private FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA host_badges_private TO anon, authenticated;

CREATE OR REPLACE FUNCTION host_badges_private.checklist(p_host_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'confirmed_email', coalesce(u.email_confirmed_at IS NOT NULL AND btrim(coalesce(u.email,'')) <> '',false),
    'name', btrim(coalesce(p.full_name,'')) <> '' AND btrim(coalesce(p.username,'')) <> '' AND lower(btrim(p.full_name)) NOT IN ('novi domaćin','novi korisnik','outdoor host','host'),
    'avatar', btrim(coalesce(p.avatar_url,'')) <> '',
    'cover', btrim(coalesce(p.cover_url,'')) <> '',
    'bio', length(btrim(coalesce(p.bio,''))) >= 80,
    'location', btrim(coalesce(p.city,'')) <> '' AND btrim(coalesce(p.country,'')) <> '' AND btrim(coalesce(p.public_location,'')) <> '' AND coalesce(p.latitude BETWEEN -90 AND 90 AND p.longitude BETWEEN -180 AND 180,false),
    'contact', btrim(coalesce(c.phone,'')) <> '',
    'host_types', coalesce(cardinality(p.host_purposes)>0 AND (NOT ('adventures'=ANY(p.host_purposes)) OR cardinality(p.activities)>0),false),
    'legal', coalesce(p.terms_accepted AND p.privacy_accepted AND p.host_terms_accepted AND p.safety_rules_accepted AND p.legal_consent_at IS NOT NULL,false),
    'active_offer', (
      EXISTS (SELECT 1 FROM public.events e WHERE e.host_id=p.id AND e.is_active IS TRUE AND e.status='active'
        AND (CASE WHEN e.booking_mode='on_request' THEN e.end_date ELSE coalesce(e.end_date,e.start_date) END IS NULL
          OR CASE WHEN e.booking_mode='on_request' THEN e.end_date ELSE coalesce(e.end_date,e.start_date) END > now()))
      OR EXISTS (SELECT 1 FROM public.host_accommodations a WHERE a.host_id=p.id AND a.is_active IS TRUE)
      OR EXISTS (SELECT 1 FROM public.host_offers o WHERE o.host_id=p.id AND o.is_active IS TRUE AND o.offer_type IN ('service','rental'))
    )
  )
  FROM public.profiles p
  LEFT JOIN auth.users u ON u.id=p.id
  LEFT JOIN public.profile_private_contacts c ON c.profile_id=p.id
  WHERE p.id=p_host_id AND p.role='host' AND p.account_status='active' AND p.onboarding_required IS NOT TRUE;
$$;

CREATE OR REPLACE FUNCTION host_badges_private.my_completion()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  -- Authenticated owner only. No caller-supplied profile ID.
  SELECT CASE WHEN flags IS NULL THEN NULL ELSE jsonb_build_object(
    'checks',flags,
    'complete', NOT EXISTS (SELECT 1 FROM jsonb_each(flags) f WHERE f.value IS DISTINCT FROM 'true'::jsonb)
  ) END
  FROM (SELECT host_badges_private.checklist(auth.uid()) AS flags WHERE auth.uid() IS NOT NULL) s;
$$;

CREATE OR REPLACE FUNCTION host_badges_private.complete_ids(p_host_ids uuid[])
RETURNS TABLE(host_id uuid) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  -- Public catalog endpoint: only eligible public host IDs; never return individual checks or contacts.
  SELECT p.id FROM public.profiles p
  CROSS JOIN LATERAL (SELECT host_badges_private.checklist(p.id) AS flags OFFSET 0) s
  WHERE cardinality(p_host_ids) BETWEEN 1 AND 1000 AND p.id=ANY(p_host_ids)
    AND p.role='host' AND p.account_status='active' AND p.onboarding_required IS NOT TRUE
    AND s.flags IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM jsonb_each(s.flags) f WHERE f.value IS DISTINCT FROM 'true'::jsonb);
$$;

REVOKE ALL ON FUNCTION host_badges_private.checklist(uuid) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION host_badges_private.my_completion() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION host_badges_private.complete_ids(uuid[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION host_badges_private.my_completion() TO authenticated;
GRANT EXECUTE ON FUNCTION host_badges_private.complete_ids(uuid[]) TO anon,authenticated;

-- Invoker wrappers expose two tightly limited RPCs, not SECURITY DEFINER endpoints.
CREATE OR REPLACE FUNCTION public.get_my_host_completion()
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT host_badges_private.my_completion();
$$;
CREATE OR REPLACE FUNCTION public.get_host_completion_badges(p_host_ids uuid[])
RETURNS TABLE(host_id uuid) LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT * FROM host_badges_private.complete_ids(p_host_ids);
$$;
REVOKE ALL ON FUNCTION public.get_my_host_completion() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.get_host_completion_badges(uuid[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_host_completion() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_host_completion_badges(uuid[]) TO anon,authenticated;
