-- Public-facing descriptive business information only; no license IDs or private legal data.
alter table public.profiles add column host_business_details jsonb not null default '{}'::jsonb;
alter table public.profiles add constraint host_business_details_shape check(jsonb_typeof(host_business_details)='object' and octet_length(host_business_details::text)<=12000);
grant select(host_business_details) on public.profiles to authenticated;
grant update(host_business_details) on public.profiles to authenticated;
create function private.host_specialty_details_complete(specialties text[],purposes text[],details jsonb)
returns boolean language sql immutable set search_path='' as $$
 select coalesce(cardinality(specialties)>0 and jsonb_typeof(details)='object' and not exists(
 select 1 from unnest(specialties) s
 where jsonb_typeof(details->s) is distinct from 'object'
 or jsonb_typeof(details->s->'focus') is distinct from 'string'
 or jsonb_typeof(details->s->'practice') is distinct from 'string'
 or length(btrim(details->s->>'focus')) not between 3 and 300
 or length(btrim(details->s->>'practice')) not between 3 and 500
 ) and not exists(
 select 1 from unnest(purposes) p where case p
 when 'adventures' then not(specialties && array['guide','mountaineering_club','adventure_operator']::text[])
 when 'service' then not(specialties && array['ski_instructor','ski_school','guide','mountaineering_club','other_service']::text[])
 when 'accommodation' then not('accommodation'=any(specialties))
 when 'rental' then not('equipment_rental'=any(specialties))
 else true end),false);
$$;
revoke all on function private.host_specialty_details_complete(text[],text[],jsonb) from public,anon,authenticated;
CREATE OR REPLACE FUNCTION private.is_profile_complete(p_profile_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
    SELECT EXISTS (
        SELECT 1
        FROM public.profiles p
        JOIN public.profile_private_contacts c
            ON c.profile_id = p.id
        WHERE p.id = p_profile_id
        AND p.account_status = 'active'
        AND p.onboarding_required IS NOT TRUE

        AND btrim(coalesce(p.full_name, '')) <> ''
        AND btrim(coalesce(p.username, '')) <> ''
        AND btrim(coalesce(c.phone, '')) <> ''

        AND (
            p.role = 'user'

            OR (
                p.role = 'host'

                AND btrim(coalesce(p.avatar_url, '')) <> ''
                AND btrim(coalesce(p.cover_url, '')) <> ''

                AND length(
                    btrim(coalesce(p.bio, ''))
                ) >= 80

                AND btrim(coalesce(p.city, '')) <> ''
                AND btrim(coalesce(p.country, '')) <> ''

                AND btrim(
                    coalesce(p.public_location, '')
                ) <> ''

                AND p.latitude BETWEEN -90 AND 90
                AND p.longitude BETWEEN -180 AND 180

                AND cardinality(p.host_purposes) > 0
                AND private.host_classification_complete(p.host_entity_type, p.host_specialties, p.host_purposes)
                AND private.host_specialty_details_complete(p.host_specialties,p.host_purposes,p.host_business_details)

                AND (
                    NOT ('adventures' = ANY(p.host_purposes))
                    OR cardinality(p.activities) > 0
                )
            )
        )
    );
$function$;
CREATE OR REPLACE FUNCTION host_badges_private.checklist(p_host_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  SELECT jsonb_build_object(
    'confirmed_email', coalesce(u.email_confirmed_at IS NOT NULL AND btrim(coalesce(u.email,'')) <> '',false),
    'name', btrim(coalesce(p.full_name,'')) <> '' AND btrim(coalesce(p.username,'')) <> '' AND lower(btrim(p.full_name)) NOT IN ('novi domaćin','novi korisnik','outdoor host','host'),
    'avatar', btrim(coalesce(p.avatar_url,'')) <> '',
    'cover', btrim(coalesce(p.cover_url,'')) <> '',
    'bio', length(btrim(coalesce(p.bio,''))) >= 80,
    'location', btrim(coalesce(p.city,'')) <> '' AND btrim(coalesce(p.country,'')) <> '' AND btrim(coalesce(p.public_location,'')) <> '' AND coalesce(p.latitude BETWEEN -90 AND 90 AND p.longitude BETWEEN -180 AND 180,false),
    'contact', btrim(coalesce(c.phone,'')) <> '',
    'host_types', coalesce(cardinality(p.host_purposes)>0 AND (NOT ('adventures'=ANY(p.host_purposes)) OR cardinality(p.activities)>0) AND private.host_classification_complete(p.host_entity_type,p.host_specialties,p.host_purposes) AND private.host_specialty_details_complete(p.host_specialties,p.host_purposes,p.host_business_details),false),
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
$function$;
