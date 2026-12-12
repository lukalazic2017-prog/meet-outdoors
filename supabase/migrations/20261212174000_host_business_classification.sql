-- Classification is descriptive, not an authorization role. Existing hosts choose their own type.
alter table public.profiles
  add column host_entity_type text,
  add column host_specialties text[] not null default '{}';
alter table public.profiles
  add constraint profiles_host_entity_type_check check (host_entity_type in ('independent','organization','association')),
  add constraint profiles_host_specialties_check check (
    host_specialties <@ array['ski_instructor','ski_school','guide','mountaineering_club','adventure_operator','accommodation','equipment_rental','other_service']::text[]
    and array_position(host_specialties,null) is null
  );
grant select (host_entity_type,host_specialties) on public.profiles to anon,authenticated;
grant update (host_entity_type,host_specialties) on public.profiles to authenticated;

create function private.host_classification_complete(entity text, specialties text[], purposes text[])
returns boolean language sql immutable set search_path = ''
as $$
 select coalesce(entity in ('independent','organization','association')
 and cardinality(specialties)>0
 and (not ('ski_school'=any(specialties)) or entity='organization')
 and (not ('mountaineering_club'=any(specialties)) or entity='association')
 and not exists (select 1 from unnest(specialties) s where
   case s
    when 'ski_instructor' then not ('service'=any(purposes))
    when 'ski_school' then not ('service'=any(purposes))
    when 'guide' then not ('service'=any(purposes) or 'adventures'=any(purposes))
    when 'mountaineering_club' then not ('adventures'=any(purposes) or 'service'=any(purposes))
    when 'adventure_operator' then not ('adventures'=any(purposes))
    when 'accommodation' then not ('accommodation'=any(purposes))
    when 'equipment_rental' then not ('rental'=any(purposes))
    when 'other_service' then not ('service'=any(purposes))
    else true end is not false
 ),false);
$$;
revoke all on function private.host_classification_complete(text,text[],text[]) from public,anon,authenticated;
-- Badge checklist runs under the existing privileged wrapper. Profile completion is server-side.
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
    'host_types', coalesce(cardinality(p.host_purposes)>0 AND (NOT ('adventures'=ANY(p.host_purposes)) OR cardinality(p.activities)>0) AND private.host_classification_complete(p.host_entity_type,p.host_specialties,p.host_purposes),false),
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
