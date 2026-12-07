-- Assisted host registration. Drafts remain private until their verified owner accepts.
CREATE TABLE IF NOT EXISTS private.host_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE CHECK (email=lower(btrim(email)) AND length(email)<=254),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  user_id uuid UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  profile_data jsonb NOT NULL,
  listings jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_attempt_at timestamptz,
  sent_at timestamptz,
  accepted_at timestamptz
);
ALTER TABLE private.host_invitations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.host_invitations FROM PUBLIC, anon, authenticated;

-- Draft validation is shared by admin save and activation.
CREATE OR REPLACE FUNCTION private.validate_host_invitation(p_profile jsonb,p_listings jsonb)
RETURNS void LANGUAGE plpgsql SET search_path='' AS $$
DECLARE l jsonb; kind text; price_text text; purposes text[];
BEGIN
 IF jsonb_typeof(p_profile) IS DISTINCT FROM 'object' OR jsonb_typeof(p_listings) IS DISTINCT FROM 'array'
 OR length(p_profile::text)>30000 OR length(p_listings::text)>100000 OR jsonb_array_length(p_listings)>20 THEN
   RAISE EXCEPTION 'Neispravan format pozivnice.';
 END IF;
 IF length(btrim(coalesce(p_profile->>'full_name',''))) NOT BETWEEN 2 AND 120 THEN RAISE EXCEPTION 'Unesi naziv domaćina.'; END IF;
 IF jsonb_typeof(p_profile->'host_purposes') IS DISTINCT FROM 'array' OR jsonb_typeof(p_profile->'activities') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Izaberi vrstu usluga.'; END IF;
 SELECT array_agg(value) INTO purposes FROM jsonb_array_elements_text(p_profile->'host_purposes');
 IF purposes IS NULL OR NOT purposes <@ ARRAY['adventures','accommodation','service','rental'] THEN RAISE EXCEPTION 'Izaberi vrstu usluga.'; END IF;
 IF p_profile->>'latitude' IS NOT NULL AND (p_profile->>'latitude')::numeric NOT BETWEEN -90 AND 90 THEN RAISE EXCEPTION 'Neispravna geografska širina.'; END IF;
 IF p_profile->>'longitude' IS NOT NULL AND (p_profile->>'longitude')::numeric NOT BETWEEN -180 AND 180 THEN RAISE EXCEPTION 'Neispravna geografska dužina.'; END IF;
 IF (p_profile->>'avatar_url' IS NOT NULL AND p_profile->>'avatar_url' NOT LIKE 'https://%') OR (p_profile->>'cover_url' IS NOT NULL AND p_profile->>'cover_url' NOT LIKE 'https://%') THEN RAISE EXCEPTION 'Fotografije moraju imati HTTPS adresu.'; END IF;
 FOR l IN SELECT value FROM jsonb_array_elements(p_listings) LOOP
   kind:=l->>'kind'; price_text:=l->>'price';
   IF kind IS NULL OR kind NOT IN ('adventure','accommodation','service','rental') OR NOT ((CASE WHEN kind='adventure' THEN 'adventures' ELSE kind END)=ANY(purposes))
      OR length(btrim(coalesce(l->>'title',''))) NOT BETWEEN 2 AND 90
      OR length(btrim(coalesce(l->>'description',''))) NOT BETWEEN 1 AND 5000
      OR length(btrim(coalesce(l->>'location',''))) NOT BETWEEN 1 AND 200
      OR length(btrim(coalesce(l->>'category',''))) NOT BETWEEN 1 AND 100
      OR coalesce(l->>'cover_url','') NOT LIKE 'https://%'
      OR coalesce(l->>'currency','') NOT IN ('EUR','RSD')
      OR coalesce(l->>'capacity','') !~ '^[0-9]{1,5}$' OR (l->>'capacity')::integer<1 THEN RAISE EXCEPTION 'Popuni sve obavezne podatke ponude.'; END IF;
   IF price_text IS NULL THEN
     IF kind='adventure' THEN RAISE EXCEPTION 'Unesi cenu avanture po osobi.'; END IF;
   ELSIF price_text !~ '^[0-9]{1,9}(\.[0-9]{1,2})?$' THEN RAISE EXCEPTION 'Neispravna cena.'; END IF;
   IF kind='adventure' AND (coalesce(l->>'duration_minutes','') !~ '^[0-9]{1,5}$' OR (l->>'duration_minutes')::integer<1 OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements_text(p_profile->'activities') a(value) WHERE lower(a.value)=l->>'category')) THEN RAISE EXCEPTION 'Unesi trajanje i aktivnost avanture.'; END IF;
   IF kind IN ('service','rental') AND coalesce(l->>'pricing_unit','') NOT IN ('per_person','per_hour','per_day','per_item','fixed') THEN RAISE EXCEPTION 'Izaberi jedinicu cene.'; END IF;
   IF jsonb_typeof(l->'gallery_urls') IS DISTINCT FROM 'array' OR jsonb_array_length(l->'gallery_urls')>10 OR EXISTS(SELECT 1 FROM jsonb_array_elements_text(l->'gallery_urls') AS x(url) WHERE url NOT LIKE 'https://%') THEN RAISE EXCEPTION 'Neispravne fotografije.'; END IF;
 END LOOP;
END $$;

CREATE OR REPLACE FUNCTION private.admin_save_host_invitation(p_email text,p_profile jsonb,p_listings jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_id uuid; v_email text:=lower(btrim(p_email));
BEGIN
 IF auth.uid() IS NULL OR NOT private.phase1_active_admin() THEN RAISE EXCEPTION 'Admin access required'; END IF;
 IF v_email IS NULL OR length(v_email)>254 OR v_email !~ '^[^[:space:]<>@]+@[^[:space:]<>@]+\.[^[:space:]<>@]+$' THEN RAISE EXCEPTION 'Neispravna email adresa.'; END IF;
 PERFORM private.validate_host_invitation(p_profile,p_listings);
 IF EXISTS(SELECT 1 FROM auth.users WHERE lower(email)=v_email) THEN RAISE EXCEPTION 'Nalog sa ovom email adresom već postoji.'; END IF;
 INSERT INTO private.host_invitations(email,created_by,profile_data,listings) VALUES(v_email,auth.uid(),p_profile,p_listings)
 ON CONFLICT(email) DO UPDATE SET profile_data=excluded.profile_data,listings=excluded.listings
 WHERE host_invitations.user_id IS NULL AND host_invitations.last_attempt_at IS NULL
 RETURNING id INTO v_id;
 IF v_id IS NULL THEN RAISE EXCEPTION 'Pozivnica već postoji. Koristi listu pozivnica.'; END IF;
 RETURN v_id;
END $$;
REVOKE EXECUTE ON FUNCTION private.admin_save_host_invitation(text,jsonb,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.admin_save_host_invitation(text,jsonb,jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_save_host_invitation(p_email text,p_profile jsonb,p_listings jsonb)
RETURNS uuid LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
 SELECT private.admin_save_host_invitation(p_email,p_profile,p_listings);
$$;

CREATE OR REPLACE FUNCTION private.admin_list_host_invitations()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT private.phase1_active_admin() THEN RAISE EXCEPTION 'Admin access required'; END IF;
 RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('id',i.id,'email',i.email,'name',i.profile_data->>'full_name','listings',jsonb_array_length(i.listings),'created_at',i.created_at,'sent_at',i.sent_at,'accepted_at',i.accepted_at,'last_attempt_at',i.last_attempt_at) ORDER BY i.created_at DESC) FROM private.host_invitations i),'[]'::jsonb);
END $$;
REVOKE EXECUTE ON FUNCTION private.admin_list_host_invitations() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.admin_list_host_invitations() TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_list_host_invitations()
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT private.admin_list_host_invitations();
$$;

-- Only the server (service_role) may attach an Auth user or claim a send.
CREATE OR REPLACE FUNCTION public.claim_host_invitation(p_id uuid,p_actor uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE i private.host_invitations%ROWTYPE;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_actor AND is_admin AND account_status='active') THEN RAISE EXCEPTION 'Admin access required'; END IF;
 SELECT * INTO i FROM private.host_invitations WHERE id=p_id FOR UPDATE;
 IF NOT FOUND OR i.accepted_at IS NOT NULL THEN RAISE EXCEPTION 'Pozivnica nije dostupna.'; END IF;
 IF i.last_attempt_at>now()-interval '60 seconds' THEN RAISE EXCEPTION 'Sačekaj minut pre ponovnog slanja.'; END IF;
 IF i.user_id IS NULL AND EXISTS(SELECT 1 FROM auth.users u WHERE lower(u.email)=i.email) THEN
   -- Recover only an unused account previously created by the privileged invite API.
   SELECT u.id INTO i.user_id FROM auth.users u WHERE lower(u.email)=i.email AND u.invited_at IS NOT NULL
     AND u.email_confirmed_at IS NULL AND u.raw_user_meta_data->>'meetoutdoors_invitation_id'=i.id::text;
   IF i.user_id IS NULL THEN RAISE EXCEPTION 'Nalog sa ovom email adresom već postoji.'; END IF;
   UPDATE public.profiles SET onboarding_required=true,username='host_'||replace(i.user_id::text,'-','') WHERE id=i.user_id AND role='user' AND is_admin=false AND account_status='active' AND legal_consent_at IS NULL;
   IF NOT FOUND THEN RAISE EXCEPTION 'Nalog nije dostupan za pozivnicu.'; END IF;
 END IF;
 IF i.user_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM auth.users u JOIN public.profiles p ON p.id=u.id WHERE u.id=i.user_id AND lower(u.email)=i.email AND p.account_status='active' AND p.onboarding_required AND NOT p.is_admin) THEN
   RAISE EXCEPTION 'Pozvani nalog više nije dostupan.';
 END IF;
 UPDATE private.host_invitations SET user_id=i.user_id,last_attempt_at=now() WHERE id=p_id;
 RETURN jsonb_build_object('id',i.id,'email',i.email,'user_id',i.user_id,'name',i.profile_data->>'full_name');
END $$;

CREATE OR REPLACE FUNCTION public.attach_host_invitation(p_id uuid,p_user uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE i private.host_invitations%ROWTYPE;
BEGIN
 SELECT * INTO i FROM private.host_invitations WHERE id=p_id AND accepted_at IS NULL FOR UPDATE;
 IF NOT FOUND OR (i.user_id IS NOT NULL AND i.user_id<>p_user) OR NOT EXISTS(
   SELECT 1 FROM auth.users u WHERE u.id=p_user AND lower(u.email)=i.email AND u.invited_at IS NOT NULL AND u.email_confirmed_at IS NULL AND u.raw_user_meta_data->>'meetoutdoors_invitation_id'=p_id::text
 ) THEN RAISE EXCEPTION 'Neispravan pozvani nalog.'; END IF;
 UPDATE public.profiles SET onboarding_required=true,username='host_'||replace(p_user::text,'-','') WHERE id=p_user AND role='user' AND is_admin=false AND account_status='active' AND legal_consent_at IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'Nalog nije dostupan za pozivnicu.'; END IF;
 UPDATE private.host_invitations SET user_id=p_user WHERE id=p_id;
END $$;

CREATE OR REPLACE FUNCTION public.mark_host_invitation_sent(p_id uuid)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 UPDATE private.host_invitations SET sent_at=now() WHERE id=p_id AND user_id IS NOT NULL AND accepted_at IS NULL;
$$;

CREATE OR REPLACE FUNCTION private.get_my_host_invitation()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT jsonb_build_object('id',i.id,'email',i.email,'profile',i.profile_data,'listings',i.listings)
 FROM private.host_invitations i JOIN public.profiles p ON p.id=i.user_id
 WHERE i.user_id=auth.uid() AND i.accepted_at IS NULL AND p.onboarding_required AND p.account_status='active';
$$;
REVOKE EXECUTE ON FUNCTION private.get_my_host_invitation() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.get_my_host_invitation() TO authenticated;

CREATE OR REPLACE FUNCTION public.get_my_host_invitation()
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT private.get_my_host_invitation();
$$;

CREATE OR REPLACE FUNCTION private.activate_my_host_invitation(p_terms boolean,p_privacy boolean,p_host_terms boolean,p_safety boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE i private.host_invitations%ROWTYPE; d jsonb; l jsonb; purposes text[]; v_activities text[]; photos text[]; price numeric; kind text; v_actor uuid:=auth.uid();
BEGIN
 IF v_actor IS NULL OR p_terms IS NOT TRUE OR p_privacy IS NOT TRUE OR p_host_terms IS NOT TRUE OR p_safety IS NOT TRUE THEN RAISE EXCEPTION 'Prihvati sve uslove korišćenja.'; END IF;
 SELECT * INTO i FROM private.host_invitations WHERE user_id=v_actor AND accepted_at IS NULL FOR UPDATE;
 IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM auth.users u WHERE u.id=v_actor AND lower(u.email)=i.email AND u.email_confirmed_at IS NOT NULL AND coalesce(u.encrypted_password,'')<>'') THEN RAISE EXCEPTION 'Potvrdi email i postavi lozinku.'; END IF;
 d:=i.profile_data;
 PERFORM private.validate_host_invitation(d,i.listings);
 SELECT array_agg(value) INTO purposes FROM jsonb_array_elements_text(d->'host_purposes');
 SELECT coalesce(array_agg(value),'{}'::text[]) INTO v_activities FROM jsonb_array_elements_text(d->'activities');
 UPDATE public.profiles SET role='host',full_name=btrim(d->>'full_name'),username=coalesce(nullif(left(regexp_replace(lower(d->>'full_name'),'[^a-z0-9_]','','g'),24),''),'host')||'_'||left(replace(v_actor::text,'-',''),12),city=d->>'city',country=d->>'country',
 bio=d->>'bio',avatar_url=d->>'avatar_url',cover_url=d->>'cover_url',public_location=d->>'public_location',
 latitude=(d->>'latitude')::double precision,longitude=(d->>'longitude')::double precision,
 host_purposes=purposes,activities=v_activities,onboarding_required=false,
 terms_accepted=true,privacy_accepted=true,host_terms_accepted=true,safety_rules_accepted=true,
 legal_consent_at=now(),legal_consent_version='2026-12-07'
 WHERE id=v_actor AND account_status='active' AND onboarding_required AND NOT is_admin;
 IF NOT FOUND THEN RAISE EXCEPTION 'Nalog nije dostupan.'; END IF;
 INSERT INTO public.profile_private_contacts(profile_id,phone,instagram_url,website_url)
 VALUES(v_actor,d->>'phone',d->>'instagram_url',d->>'website_url')
 ON CONFLICT(profile_id) DO UPDATE SET phone=excluded.phone,instagram_url=excluded.instagram_url,website_url=excluded.website_url;
 INSERT INTO public.host_agent_capabilities(host_id,capabilities,activities,service_areas,accepts_custom_requests)
 VALUES(v_actor,ARRAY(SELECT CASE WHEN x='adventures' THEN 'adventure' ELSE x END FROM unnest(purposes) x),v_activities,
 ARRAY(SELECT DISTINCT x FROM unnest(ARRAY[d->>'city',d->>'country',d->>'public_location']) x WHERE x IS NOT NULL AND x<>''),true)
 ON CONFLICT(host_id) DO UPDATE SET capabilities=excluded.capabilities,activities=excluded.activities,service_areas=excluded.service_areas;
 FOR l IN SELECT value FROM jsonb_array_elements(i.listings) LOOP
   kind:=l->>'kind';price:=(l->>'price')::numeric;
   SELECT coalesce(array_agg(value),'{}'::text[]) INTO photos FROM jsonb_array_elements_text(l->'gallery_urls');
   IF kind='adventure' THEN
     INSERT INTO public.events(host_id,title,description,location,country,cover_url,gallery_urls,activities,price,currency,capacity,booking_mode,duration_minutes,is_active)
     VALUES(v_actor,l->>'title',l->>'description',l->>'location',d->>'country',l->>'cover_url',photos,ARRAY[l->>'category'],price,l->>'currency',(l->>'capacity')::integer,'on_request',(l->>'duration_minutes')::integer,true);
   ELSIF kind='accommodation' THEN
     INSERT INTO public.host_accommodations(host_id,title,type,location,description,max_guests,price_per_night,price_on_request,cover_url,gallery_urls,currency,booking_capacity,is_active)
     VALUES(v_actor,l->>'title',l->>'category',l->>'location',l->>'description',(l->>'capacity')::integer,price,price IS NULL,l->>'cover_url',photos,l->>'currency',1,true);
   ELSE
     INSERT INTO public.host_offers(host_id,title,category,description,location,price_from,price_on_request,cover_url,gallery_urls,offer_type,currency,pricing_unit,booking_capacity,is_active)
     VALUES(v_actor,l->>'title',l->>'category',l->>'description',l->>'location',price,price IS NULL,l->>'cover_url',photos,kind,l->>'currency',l->>'pricing_unit',(l->>'capacity')::integer,true);
   END IF;
 END LOOP;
 UPDATE private.host_invitations SET accepted_at=now(),profile_data=jsonb_build_object('full_name',d->>'full_name'),listings='[]'::jsonb WHERE id=i.id;
END $$;
REVOKE EXECUTE ON FUNCTION private.activate_my_host_invitation(boolean,boolean,boolean,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.activate_my_host_invitation(boolean,boolean,boolean,boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.activate_my_host_invitation(p_terms boolean,p_privacy boolean,p_host_terms boolean,p_safety boolean)
RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
 SELECT private.activate_my_host_invitation(p_terms,p_privacy,p_host_terms,p_safety);
$$;

-- A current verified account must explicitly accept the documents.
CREATE OR REPLACE FUNCTION private.accept_my_legal_terms(accepted_terms boolean,accepted_privacy boolean,accepted_host_terms boolean,accepted_safety_rules boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF auth.uid() IS NULL OR accepted_terms IS NOT TRUE OR accepted_privacy IS NOT TRUE THEN RAISE EXCEPTION 'Legal consent required'; END IF;
 UPDATE public.profiles p SET terms_accepted=true,privacy_accepted=true,host_terms_accepted=(p.role='host'),safety_rules_accepted=(p.role='host'),legal_consent_at=now(),legal_consent_version='2026-12-07'
 WHERE p.id=auth.uid() AND p.account_status='active' AND p.onboarding_required IS NOT TRUE
 AND EXISTS(SELECT 1 FROM auth.users u WHERE u.id=auth.uid() AND u.email_confirmed_at IS NOT NULL)
 AND (p.role<>'host' OR (accepted_host_terms IS TRUE AND accepted_safety_rules IS TRUE));
 IF NOT FOUND THEN RAISE EXCEPTION 'Potvrdi e-mail i prihvati obavezne dokumente.'; END IF;
END $$;
REVOKE EXECUTE ON FUNCTION private.accept_my_legal_terms(boolean,boolean,boolean,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.accept_my_legal_terms(boolean,boolean,boolean,boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.accept_my_legal_terms(accepted_terms boolean,accepted_privacy boolean,accepted_host_terms boolean,accepted_safety_rules boolean)
RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
 SELECT private.accept_my_legal_terms(accepted_terms,accepted_privacy,accepted_host_terms,accepted_safety_rules);
$$;

-- Use the same legal version for registration and existing accounts.
CREATE OR REPLACE FUNCTION private.complete_google_signup(selected_role text,accepted_terms boolean,accepted_privacy boolean,accepted_host_terms boolean,accepted_safety_rules boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF auth.uid() IS NULL OR selected_role IS NULL OR selected_role NOT IN ('user','host')
 OR accepted_terms IS NOT TRUE OR accepted_privacy IS NOT TRUE OR
 (selected_role='host' AND (accepted_host_terms IS NOT TRUE OR accepted_safety_rules IS NOT TRUE)) THEN RAISE EXCEPTION 'Legal consent required'; END IF;
 UPDATE public.profiles SET role=selected_role::public.profile_role,terms_accepted=true,privacy_accepted=true,
 host_terms_accepted=selected_role='host',safety_rules_accepted=selected_role='host',
 legal_consent_at=now(),legal_consent_version='2026-12-07',onboarding_required=false
 WHERE id=auth.uid() AND onboarding_required AND account_status='active' AND NOT is_admin
 AND EXISTS(SELECT 1 FROM auth.users WHERE id=auth.uid() AND raw_app_meta_data->>'provider'='google' AND email_confirmed_at IS NOT NULL)
 AND NOT EXISTS(SELECT 1 FROM private.host_invitations WHERE user_id=auth.uid() AND accepted_at IS NULL);
 IF NOT FOUND THEN RAISE EXCEPTION 'Onboarding unavailable'; END IF;
END $$;
REVOKE EXECUTE ON FUNCTION private.complete_google_signup(text,boolean,boolean,boolean,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.complete_google_signup(text,boolean,boolean,boolean,boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.complete_google_signup(selected_role text,accepted_terms boolean,accepted_privacy boolean,accepted_host_terms boolean,accepted_safety_rules boolean)
RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
 SELECT private.complete_google_signup(selected_role,accepted_terms,accepted_privacy,accepted_host_terms,accepted_safety_rules);
$$;

REVOKE EXECUTE ON FUNCTION private.validate_host_invitation(jsonb,jsonb) FROM PUBLIC,anon,authenticated;
REVOKE EXECUTE ON FUNCTION public.admin_save_host_invitation(text,jsonb,jsonb),public.admin_list_host_invitations(),public.get_my_host_invitation(),public.activate_my_host_invitation(boolean,boolean,boolean,boolean),public.complete_google_signup(text,boolean,boolean,boolean,boolean),public.accept_my_legal_terms(boolean,boolean,boolean,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_save_host_invitation(text,jsonb,jsonb),public.admin_list_host_invitations(),public.get_my_host_invitation(),public.activate_my_host_invitation(boolean,boolean,boolean,boolean),public.complete_google_signup(text,boolean,boolean,boolean,boolean),public.accept_my_legal_terms(boolean,boolean,boolean,boolean) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.claim_host_invitation(uuid,uuid),public.attach_host_invitation(uuid,uuid),public.mark_host_invitation_sent(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_host_invitation(uuid,uuid),public.attach_host_invitation(uuid,uuid),public.mark_host_invitation_sent(uuid) TO service_role;

-- Public marketing images, uploaded only by active administrators.
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES('host-invitation-media','host-invitation-media',true,8388608,ARRAY['image/jpeg','image/png','image/webp','image/avif'])
ON CONFLICT(id) DO NOTHING;
CREATE POLICY "host_invitation_media_admin_insert" ON storage.objects FOR INSERT TO authenticated
WITH CHECK(bucket_id='host-invitation-media' AND public.is_current_user_admin());
