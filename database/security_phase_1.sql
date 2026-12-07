-- MeetOutdoors phase 1: access-control hardening. Run as migration owner.
-- Preserve all existing private contact and marketplace data.
-- Verify with security_phase_1_rollback_test.sql.
-- Profiles' legacy public contact fields remain NULL for old clients selecting *.
DROP TRIGGER IF EXISTS sync_profile_private_contacts ON public.profiles;

INSERT INTO public.profile_private_contacts (profile_id, phone, instagram_url, website_url)
SELECT id, phone, instagram_url, website_url FROM public.profiles
ON CONFLICT (profile_id) DO NOTHING;

UPDATE public.profiles SET phone=NULL, instagram_url=NULL, website_url=NULL
WHERE phone IS NOT NULL OR instagram_url IS NOT NULL OR website_url IS NOT NULL;

ALTER TABLE public.profiles ADD CONSTRAINT profiles_private_contacts_not_public
CHECK (phone IS NULL AND instagram_url IS NULL AND website_url IS NULL);

CREATE OR REPLACE FUNCTION private.sync_profile_private_contacts()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO public.profile_private_contacts(profile_id) VALUES (NEW.id)
  ON CONFLICT (profile_id) DO NOTHING;
  RETURN NEW;
END;
$$;
CREATE TRIGGER sync_profile_private_contacts AFTER INSERT ON public.profiles
FOR EACH ROW EXECUTE FUNCTION private.sync_profile_private_contacts();

REVOKE ALL ON public.profile_private_contacts FROM anon, authenticated, PUBLIC;
ALTER TABLE public.profile_private_contacts ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.get_my_profile()
RETURNS SETOF public.profiles LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT (jsonb_populate_record(NULL::public.profiles, to_jsonb(p) ||
    jsonb_build_object('phone',c.phone,'instagram_url',c.instagram_url,'website_url',c.website_url))).*
  FROM public.profiles p LEFT JOIN public.profile_private_contacts c ON c.profile_id=p.id
  WHERE p.id=auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.update_my_private_contacts(p_phone text,p_instagram_url text,p_website_url text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_user_id uuid := auth.uid();
BEGIN
  IF v_user_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE id=v_user_id AND account_status='active') THEN
    RAISE EXCEPTION 'Aktivan profil nije pronadjen.' USING ERRCODE='42501';
  END IF;
  IF length(coalesce(p_phone,''))>50 OR length(coalesce(p_instagram_url,''))>500 OR length(coalesce(p_website_url,''))>500 THEN
    RAISE EXCEPTION 'Kontakt podatak je predugacak.';
  END IF;
  INSERT INTO public.profile_private_contacts(profile_id,phone,instagram_url,website_url,updated_at)
  VALUES(v_user_id,nullif(trim(p_phone),''),nullif(trim(p_instagram_url),''),nullif(trim(p_website_url),''),now())
  ON CONFLICT(profile_id) DO UPDATE SET phone=excluded.phone,instagram_url=excluded.instagram_url,
    website_url=excluded.website_url,updated_at=now();
END;
$$;
REVOKE EXECUTE ON FUNCTION public.get_my_profile(),public.update_my_private_contacts(text,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_my_profile(),public.update_my_private_contacts(text,text,text) TO authenticated;

-- Search discovery must never expose withheld contact data. The guest preview
-- still uses the same internal query; full results require a signed-in profile.
DO $$
DECLARE d text;
BEGIN
  SELECT pg_get_functiondef('public.search_agent_hosts(text,text,boolean,boolean,boolean,boolean,integer,integer)'::regprocedure) INTO d;
  -- Compatibility: preserve existing return keys, but leave them empty.
  d := replace(d,'p.phone,','NULL::text AS phone,');
  d := replace(d,'p.instagram_url,','NULL::text AS instagram_url,');
  d := replace(d,'p.website_url,','NULL::text AS website_url,');
  EXECUTE d;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.search_agent_hosts(text,text,boolean,boolean,boolean,boolean,integer,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.search_agent_hosts(text,text,boolean,boolean,boolean,boolean,integer,integer) TO authenticated;

-- IMPORTANT: the existing guard was SECURITY DEFINER, so current_user was
-- always the function owner. Make it invoker so it actually checks callers.
ALTER FUNCTION private.guard_profile_security_fields() SECURITY INVOKER;
-- Profiles are created by the auth.users trigger, never by browser clients.
DROP POLICY IF EXISTS profiles_insert_own ON public.profiles;
DROP POLICY IF EXISTS profiles_delete_own ON public.profiles;
REVOKE INSERT,DELETE ON public.profiles FROM anon,authenticated;

CREATE OR REPLACE FUNCTION private.phase1_active_admin()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles WHERE id=auth.uid() AND is_admin IS TRUE AND account_status='active');
$$;
REVOKE ALL ON FUNCTION private.phase1_active_admin() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION private.phase1_active_admin() TO authenticated;
CREATE OR REPLACE FUNCTION public.is_explore_admin()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$ SELECT private.phase1_active_admin() $$;
CREATE OR REPLACE FUNCTION public.is_current_user_admin()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$ SELECT private.phase1_active_admin() $$;

-- Restore only the caller's account (existing browser RPC name retained).
CREATE OR REPLACE FUNCTION public.restore_expired_suspensions()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE n integer;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
 UPDATE public.profiles SET account_status='active',ban_reason=NULL,suspended_until=NULL,updated_at=now()
 WHERE id=auth.uid() AND account_status='suspended' AND suspended_until <= now();
 GET DIAGNOSTICS n=ROW_COUNT;
 RETURN n;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.restore_expired_suspensions() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.restore_expired_suspensions() TO authenticated;

-- Storage: public reads remain available, only the actual owner may modify.
DROP POLICY IF EXISTS "storage_authenticated_upload_public_buckets" ON storage.objects;
DROP POLICY IF EXISTS "authenticated can delete event covers" ON storage.objects;
DROP POLICY IF EXISTS "authenticated can delete package covers" ON storage.objects;
DROP POLICY IF EXISTS "authenticated can update event covers" ON storage.objects;
DROP POLICY IF EXISTS "authenticated can update package covers" ON storage.objects;
DROP POLICY IF EXISTS "authenticated can upload event covers" ON storage.objects;
DROP POLICY IF EXISTS "authenticated can upload package covers" ON storage.objects;
CREATE POLICY phase1_event_package_upload ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id IN ('event-covers','package-covers') AND (storage.foldername(name))[1]=(SELECT auth.uid())::text);
CREATE POLICY phase1_media_insert_guard ON storage.objects AS RESTRICTIVE FOR INSERT TO authenticated
WITH CHECK (bucket_id NOT IN ('avatars','covers','profile-videos','event-covers','package-covers','package-gallery','listing-images','place-media','host-accommodations','host-offers') OR
  ((storage.foldername(name))[1]=(SELECT auth.uid())::text AND owner_id=(SELECT auth.uid())::text));
CREATE POLICY phase1_media_update_guard ON storage.objects AS RESTRICTIVE FOR UPDATE TO authenticated
USING (bucket_id NOT IN ('avatars','covers','profile-videos','event-covers','package-covers','package-gallery','listing-images','place-media','host-accommodations','host-offers') OR owner_id=(SELECT auth.uid())::text)
WITH CHECK (bucket_id NOT IN ('avatars','covers','profile-videos','event-covers','package-covers','package-gallery','listing-images','place-media','host-accommodations','host-offers') OR
  ((storage.foldername(name))[1]=(SELECT auth.uid())::text AND owner_id=(SELECT auth.uid())::text));
CREATE POLICY phase1_media_delete_guard ON storage.objects AS RESTRICTIVE FOR DELETE TO authenticated
USING (bucket_id NOT IN ('avatars','covers','profile-videos','event-covers','package-covers','package-gallery','listing-images','place-media','host-accommodations','host-offers') OR owner_id=(SELECT auth.uid())::text);
UPDATE storage.buckets SET file_size_limit=15728640, allowed_mime_types=ARRAY['image/jpeg','image/png','image/webp','image/gif']
WHERE id IN ('package-covers','listing-images');

-- Moderation: public sees only approved active, non-deleted locations.
DROP POLICY IF EXISTS places_public_read ON public.places;
DROP POLICY IF EXISTS "Public approved places" ON public.places;
CREATE POLICY phase1_public_places ON public.places FOR SELECT TO anon,authenticated
USING (moderation_status='approved' AND is_active AND deleted_at IS NULL);
-- Owners may update ordinary content only while their submission is pending.
DROP POLICY IF EXISTS "Creators update own places" ON public.places;
CREATE POLICY phase1_creator_update_place ON public.places FOR UPDATE TO authenticated
USING (created_by=(SELECT auth.uid()) AND moderation_status='pending' AND deleted_at IS NULL)
WITH CHECK (created_by=(SELECT auth.uid()) AND moderation_status='pending' AND deleted_at IS NULL);

CREATE OR REPLACE FUNCTION private.phase1_guard_place_update()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 IF current_user IN ('anon','authenticated') AND (
   (to_jsonb(NEW) - ARRAY['name','short_description','description','difficulty','estimated_visit_minutes','access_type','road_condition','parking_type','child_friendly','pet_friendly','wheelchair_accessible','drinking_water','food_nearby','toilet_available','mobile_signal','camping_allowed','best_seasons','recommended_gear','cover_url','updated_at'])
     IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['name','short_description','description','difficulty','estimated_visit_minutes','access_type','road_condition','parking_type','child_friendly','pet_friendly','wheelchair_accessible','drinking_water','food_nearby','toilet_available','mobile_signal','camping_allowed','best_seasons','recommended_gear','cover_url','updated_at'])
 ) THEN RAISE EXCEPTION 'Samo administrator moze menjati status i zasticene podatke lokacije.' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER phase1_guard_place_update BEFORE UPDATE ON public.places
FOR EACH ROW EXECUTE FUNCTION private.phase1_guard_place_update();

DROP POLICY IF EXISTS "Users insert own place photos" ON public.place_photos;
DROP POLICY IF EXISTS "Users insert own photos" ON public.place_photos;
ALTER TABLE public.place_photos ALTER COLUMN moderation_status SET DEFAULT 'pending';
CREATE POLICY phase1_insert_place_photo ON public.place_photos FOR INSERT TO authenticated
WITH CHECK (user_id=(SELECT auth.uid()) AND moderation_status='pending'
  AND split_part(storage_path,'/',1)=(SELECT auth.uid())::text
  AND split_part(storage_path,'/',2)=place_id::text
  AND (EXISTS (SELECT 1 FROM public.places p WHERE p.id=place_photos.place_id AND p.created_by=(SELECT auth.uid()) AND p.deleted_at IS NULL)
    OR EXISTS (SELECT 1 FROM public.place_checkins pc WHERE pc.place_id=place_photos.place_id AND pc.user_id=(SELECT auth.uid()) AND pc.is_gps_verified)));
DROP POLICY IF EXISTS "Public approved photos" ON public.place_photos;
DROP POLICY IF EXISTS "Users view place photos" ON public.place_photos;
CREATE POLICY phase1_public_place_photos ON public.place_photos FOR SELECT TO anon,authenticated
USING (moderation_status='approved' AND EXISTS(SELECT 1 FROM public.places p WHERE p.id=place_photos.place_id AND p.moderation_status='approved' AND p.is_active AND p.deleted_at IS NULL));

DROP POLICY IF EXISTS "Public comments" ON public.place_comments;
CREATE POLICY phase1_public_place_comments ON public.place_comments FOR SELECT TO anon,authenticated
USING (moderation_status='approved' AND EXISTS(SELECT 1 FROM public.places p WHERE p.id=place_comments.place_id AND p.moderation_status='approved' AND p.is_active AND p.deleted_at IS NULL));
CREATE POLICY phase1_own_place_comments_read ON public.place_comments FOR SELECT TO authenticated USING(user_id=(SELECT auth.uid()));
DROP POLICY IF EXISTS "Users add comments" ON public.place_comments;
CREATE POLICY phase1_add_place_comment ON public.place_comments FOR INSERT TO authenticated
WITH CHECK (user_id=(SELECT auth.uid()) AND moderation_status='approved' AND EXISTS(SELECT 1 FROM public.places p WHERE p.id=place_comments.place_id AND p.moderation_status='approved' AND p.is_active AND p.deleted_at IS NULL));
CREATE OR REPLACE FUNCTION private.phase1_guard_place_comment()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 IF current_user IN ('authenticated','anon') AND (to_jsonb(NEW)-ARRAY['body','updated_at']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['body','updated_at']) THEN
   RAISE EXCEPTION 'Nije dozvoljena promena statusa komentara.' USING ERRCODE='42501';
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER phase1_guard_place_comment BEFORE UPDATE ON public.place_comments FOR EACH ROW EXECUTE FUNCTION private.phase1_guard_place_comment();

DROP POLICY IF EXISTS "Public checkins" ON public.place_checkins;
CREATE POLICY phase1_public_checkins ON public.place_checkins FOR SELECT TO anon,authenticated
USING (visibility='public' AND is_gps_verified AND EXISTS(SELECT 1 FROM public.places p WHERE p.id=place_checkins.place_id AND p.moderation_status='approved' AND p.is_active AND p.deleted_at IS NULL));

-- Administrators may read all records required for moderation, but may not
-- issue generic writes; purpose-specific RPC below validates table and fields.
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['events','packages','places','place_photos','place_comments','event_comments','package_comments','place_reports','place_checkins','host_documents','notifications']
 LOOP
  EXECUTE format('CREATE POLICY phase1_admin_read ON public.%I FOR SELECT TO authenticated USING ((SELECT private.phase1_active_admin()))',t);
 END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_moderate_row(p_table text,p_id text,p_values jsonb DEFAULT '{}'::jsonb,p_delete boolean DEFAULT false)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE n integer; v_action text; v_log_id uuid; v_status public.place_moderation_status;
BEGIN
 IF NOT private.phase1_active_admin() THEN RAISE EXCEPTION 'Nemate administratorsku dozvolu.' USING ERRCODE='42501'; END IF;
 IF p_id IS NULL OR length(p_id)>50 OR p_values IS NULL OR jsonb_typeof(p_values)<>'object' THEN RAISE EXCEPTION 'Neispravna akcija.'; END IF;
 v_action:=CASE WHEN p_delete THEN 'delete' ELSE 'moderate' END;
 IF p_delete THEN
   IF p_values<>'{}'::jsonb THEN RAISE EXCEPTION 'Neispravna akcija.'; END IF;
   CASE p_table
   WHEN 'event_comments' THEN DELETE FROM public.event_comments WHERE id=p_id::bigint;
   WHEN 'package_comments' THEN DELETE FROM public.package_comments WHERE id=p_id::bigint;
   ELSE RAISE EXCEPTION 'Nedozvoljeno brisanje.';
   END CASE;
 ELSE
   IF p_table='profiles' AND p_values ? 'is_verified' AND jsonb_typeof(p_values->'is_verified')='boolean' AND p_values- 'is_verified'='{}'::jsonb THEN
     UPDATE public.profiles SET is_verified=(p_values->>'is_verified')::boolean WHERE id=p_id::uuid AND NOT is_admin;
   ELSIF p_table IN ('events','packages','places') AND p_values ? 'is_active' AND jsonb_typeof(p_values->'is_active')='boolean' AND p_values-'is_active'='{}'::jsonb THEN
     CASE p_table
     WHEN 'events' THEN UPDATE public.events SET is_active=(p_values->>'is_active')::boolean WHERE id=p_id::bigint;
     WHEN 'packages' THEN UPDATE public.packages SET is_active=(p_values->>'is_active')::boolean WHERE id=p_id::uuid;
     WHEN 'places' THEN UPDATE public.places SET is_active=(p_values->>'is_active')::boolean WHERE id=p_id::uuid AND (NOT (p_values->>'is_active')::boolean OR (moderation_status='approved' AND deleted_at IS NULL));
     END CASE;
   ELSIF p_table IN ('place_photos','place_comments') AND p_values ? 'moderation_status' AND p_values-'moderation_status'='{}'::jsonb AND p_values->>'moderation_status' IN ('approved','rejected','flagged','pending') THEN
     v_status:=(p_values->>'moderation_status')::public.place_moderation_status;
     IF p_table='place_photos' THEN
       UPDATE public.place_photos SET moderation_status=v_status WHERE id=p_id::uuid;
     ELSE
       UPDATE public.place_comments SET moderation_status=v_status WHERE id=p_id::uuid;
     END IF;
   ELSIF p_table='place_reports' AND p_values->>'status'='resolved' AND p_values-ARRAY['status','resolved_at']='{}'::jsonb THEN
     UPDATE public.place_reports SET status='resolved',resolved_at=now() WHERE id=p_id::uuid;
   ELSE RAISE EXCEPTION 'Nedozvoljena izmena.';
   END IF;
 END IF;
 GET DIAGNOSTICS n=ROW_COUNT;
 IF n<>1 THEN RAISE EXCEPTION 'Zapis nije pronadjen ili akcija nije dozvoljena.'; END IF;
 v_log_id:=CASE WHEN p_table IN ('events','event_comments','package_comments') THEN md5(p_table||':'||p_id)::uuid ELSE p_id::uuid END;
 INSERT INTO public.explore_admin_log(admin_id,action,entity_type,entity_id,metadata)
 VALUES(auth.uid(),v_action,p_table,v_log_id,jsonb_build_object('record_id',p_id,'values',p_values));
 RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.admin_moderate_row(text,text,jsonb,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_moderate_row(text,text,jsonb,boolean) TO authenticated;

-- Make it impossible to give direct notification rows a different target.
CREATE OR REPLACE FUNCTION private.guard_notification_update()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 IF current_user IN ('anon','authenticated') AND (to_jsonb(NEW)-'is_read') IS DISTINCT FROM (to_jsonb(OLD)-'is_read') THEN
   RAISE EXCEPTION 'Only notification read status can be changed.' USING ERRCODE='42501';
 END IF;
 RETURN NEW;
END;
$$;

-- Quota counters: atomic, private and bounded regardless of client behavior.
CREATE TABLE private.agent_request_budget (
  bucket text NOT NULL, period_start timestamptz NOT NULL, used integer NOT NULL CHECK(used>=0),
  PRIMARY KEY(bucket,period_start)
);
ALTER TABLE private.agent_request_budget ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.agent_request_budget FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.reserve_agent_request(p_user_id uuid,p_guest_key text DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_day timestamptz:=date_trunc('day',now(),'UTC'); v_min timestamptz:=date_trunc('minute',now()); n integer; v_key text;
BEGIN
 -- Only trusted Edge Function calls this RPC with the service credential.
 IF p_user_id IS NOT NULL THEN
   IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_user_id AND account_status='active') THEN RETURN false; END IF;
   v_key:='user:'||p_user_id::text;
 ELSE
   v_key:='guest:'||left(coalesce(p_guest_key,'unknown'),64);
 END IF;
 -- Serialize the small admission transaction so global caps cannot overshoot.
 PERFORM pg_advisory_xact_lock(147015,20261207);
 DELETE FROM private.agent_request_budget WHERE period_start < v_day - interval '2 days';
 IF coalesce((SELECT used FROM private.agent_request_budget WHERE bucket='global:day' AND period_start=v_day),0)>=300
 OR coalesce((SELECT used FROM private.agent_request_budget WHERE bucket='global:minute' AND period_start=v_min),0)>=20
 OR (p_user_id IS NULL AND coalesce((SELECT used FROM private.agent_request_budget WHERE bucket='guest:day' AND period_start=v_day),0)>=30)
 OR coalesce((SELECT used FROM private.agent_request_budget WHERE bucket=v_key||':day' AND period_start=v_day),0)>=(CASE WHEN p_user_id IS NULL THEN 2 ELSE 30 END)
 OR coalesce((SELECT used FROM private.agent_request_budget WHERE bucket=v_key||':minute' AND period_start=v_min),0)>=5 THEN
   RETURN false;
 END IF;
 INSERT INTO private.agent_request_budget(bucket,period_start,used) VALUES
 ('global:day',v_day,1),('global:minute',v_min,1),(v_key||':day',v_day,1),(v_key||':minute',v_min,1)
 ON CONFLICT(bucket,period_start) DO UPDATE SET used=agent_request_budget.used+1;
 IF p_user_id IS NULL THEN
   INSERT INTO private.agent_request_budget(bucket,period_start,used) VALUES('guest:day',v_day,1)
   ON CONFLICT(bucket,period_start) DO UPDATE SET used=agent_request_budget.used+1;
 END IF;
 RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.reserve_agent_request(uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_agent_request(uuid,text) TO service_role;
