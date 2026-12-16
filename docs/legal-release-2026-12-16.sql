-- Staged release SQL. Apply only together with publication of the finalized 2026-12-16 legal documents.
begin;
CREATE OR REPLACE FUNCTION private.accept_my_legal_terms_version(p_version text, accepted_terms boolean, accepted_privacy boolean, accepted_host_terms boolean, accepted_safety_rules boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if (p_version is null or p_version not in ('2026-12-14','2026-12-16')) or auth.uid() is null or accepted_terms is not true or accepted_privacy is not true then raise exception 'Osveži stranicu i prihvati aktuelne dokumente.'; end if;
 update public.profiles p set terms_accepted=true,privacy_accepted=true,host_terms_accepted=(p.role='host'),safety_rules_accepted=(p.role='host'),legal_consent_at=now(),legal_consent_version=p_version
 where p.id=auth.uid() and p.account_status='active' and p.onboarding_required is not true
 and exists(select 1 from auth.users u where u.id=auth.uid() and u.email_confirmed_at is not null and u.is_anonymous is not true)
 and (p.role<>'host' or (accepted_host_terms is true and accepted_safety_rules is true));
 if not found then raise exception 'Potvrdi e-mail i prihvati obavezne dokumente.'; end if;
end $function$;
CREATE OR REPLACE FUNCTION private.activate_my_host_invitation_v2(p_version text, p_adult boolean, p_terms boolean, p_privacy boolean, p_host_terms boolean, p_safety boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE i private.host_invitations%ROWTYPE; d jsonb; l jsonb; purposes text[]; v_activities text[]; photos text[]; price numeric; kind text; v_actor uuid:=auth.uid();
BEGIN
 IF p_version IS DISTINCT FROM '2026-12-16' OR p_adult IS NOT TRUE THEN RAISE EXCEPTION 'Potvrdi punoletstvo i aktuelne dokumente.'; END IF;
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
 legal_consent_at=now(),legal_consent_version=p_version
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
     INSERT INTO public.host_offers(host_id,title,category,description,location,price_from,price_on_request,cover_url,gallery_urls,offer_type,currency,pricing_unit,booking_capacity,is_active,ski_lesson)
     VALUES(v_actor,l->>'title',l->>'category',l->>'description',l->>'location',price,price IS NULL,l->>'cover_url',photos,kind,l->>'currency',l->>'pricing_unit',(l->>'capacity')::integer,true,CASE WHEN kind='service' AND l->>'category'='Ski časovi' THEN l->'ski_lesson' ELSE NULL END);
   END IF;
 END LOOP;
 UPDATE private.host_invitations SET accepted_at=now(),profile_data=jsonb_build_object('full_name',d->>'full_name'),listings='[]'::jsonb WHERE id=i.id;
END $function$
;
revoke all on function private.activate_my_host_invitation_v2(text,boolean,boolean,boolean,boolean,boolean) from public,anon,authenticated;
grant execute on function private.activate_my_host_invitation_v2(text,boolean,boolean,boolean,boolean,boolean) to authenticated;
create or replace function public.activate_my_host_invitation_v2(p_version text,p_adult boolean,p_terms boolean,p_privacy boolean,p_host_terms boolean,p_safety boolean) returns void language sql set search_path='' as $$select private.activate_my_host_invitation_v2(p_version,p_adult,p_terms,p_privacy,p_host_terms,p_safety)$$;
revoke all on function public.activate_my_host_invitation_v2(text,boolean,boolean,boolean,boolean,boolean) from public,anon,authenticated;
grant execute on function public.activate_my_host_invitation_v2(text,boolean,boolean,boolean,boolean,boolean) to authenticated;
CREATE OR REPLACE FUNCTION private.complete_google_signup_v2(p_version text, p_adult boolean, selected_role text, accepted_terms boolean, accepted_privacy boolean, accepted_host_terms boolean, accepted_safety_rules boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
 IF p_version IS DISTINCT FROM '2026-12-16' OR p_adult IS NOT TRUE THEN RAISE EXCEPTION 'Potvrdi punoletstvo i aktuelne dokumente.'; END IF;
 IF auth.uid() IS NULL OR selected_role IS NULL OR selected_role NOT IN ('user','host')
 OR accepted_terms IS NOT TRUE OR accepted_privacy IS NOT TRUE OR
 (selected_role='host' AND (accepted_host_terms IS NOT TRUE OR accepted_safety_rules IS NOT TRUE)) THEN RAISE EXCEPTION 'Legal consent required'; END IF;
 UPDATE public.profiles SET role=selected_role::public.profile_role,terms_accepted=true,privacy_accepted=true,
 host_terms_accepted=selected_role='host',safety_rules_accepted=selected_role='host',
 legal_consent_at=now(),legal_consent_version=p_version,onboarding_required=false
 WHERE id=auth.uid() AND onboarding_required AND account_status='active' AND NOT is_admin
 AND EXISTS(SELECT 1 FROM auth.users WHERE id=auth.uid() AND raw_app_meta_data->>'provider'='google' AND email_confirmed_at IS NOT NULL)
 AND NOT EXISTS(SELECT 1 FROM private.host_invitations WHERE user_id=auth.uid() AND accepted_at IS NULL);
 IF NOT FOUND THEN RAISE EXCEPTION 'Onboarding unavailable'; END IF;
END $function$
;
revoke all on function private.complete_google_signup_v2(text,boolean,text,boolean,boolean,boolean,boolean) from public,anon,authenticated;
grant execute on function private.complete_google_signup_v2(text,boolean,text,boolean,boolean,boolean,boolean) to authenticated;
create or replace function public.complete_google_signup_v2(p_version text,p_adult boolean,selected_role text,accepted_terms boolean,accepted_privacy boolean,accepted_host_terms boolean,accepted_safety_rules boolean) returns void language sql set search_path='' as $$select private.complete_google_signup_v2(p_version,p_adult,selected_role,accepted_terms,accepted_privacy,accepted_host_terms,accepted_safety_rules)$$;
revoke all on function public.complete_google_signup_v2(text,boolean,text,boolean,boolean,boolean,boolean) from public,anon,authenticated;
grant execute on function public.complete_google_signup_v2(text,boolean,text,boolean,boolean,boolean,boolean) to authenticated;
commit;
