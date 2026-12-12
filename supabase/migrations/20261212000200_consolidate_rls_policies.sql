-- Consolidate equivalent permissive policies without changing the OR semantics.
-- Preserve restrictive policies, all write checks, and PUBLIC grants.
SET LOCAL lock_timeout = '2s';
SET LOCAL search_path = public, extensions;
DROP POLICY "Hosts can view own adventure responses" ON public."adventure_intent_responses";
DROP POLICY "Users can view responses to own intents" ON public."adventure_intent_responses";
CREATE POLICY "mo_select_auth" ON public."adventure_intent_responses" AS PERMISSIVE FOR SELECT TO authenticated USING (((( SELECT auth.uid() AS uid) = host_id)) OR ((EXISTS ( SELECT 1
   FROM adventure_intents ai
  WHERE ((ai.id = adventure_intent_responses.intent_id) AND (ai.user_id = ( SELECT auth.uid() AS uid)))))));
DROP POLICY "event_comments_public_read" ON public."event_comments";
DROP POLICY "phase1_admin_read" ON public."event_comments";
CREATE POLICY "mo_select_anon" ON public."event_comments" AS PERMISSIVE FOR SELECT TO anon USING (true);
CREATE POLICY "mo_select_auth" ON public."event_comments" AS PERMISSIVE FOR SELECT TO authenticated USING (true);
DROP POLICY "events_public_read" ON public."events";
DROP POLICY "phase1_admin_read" ON public."events";
CREATE POLICY "mo_select_anon" ON public."events" AS PERMISSIVE FOR SELECT TO anon USING ((((COALESCE(is_active, true) = true) OR (host_id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "mo_select_auth" ON public."events" AS PERMISSIVE FOR SELECT TO authenticated USING ((((COALESCE(is_active, true) = true) OR (host_id = ( SELECT auth.uid() AS uid)))) OR (( SELECT private.phase1_active_admin() AS phase1_active_admin)));
DROP POLICY "notifications_recipient_read" ON public."notifications";
DROP POLICY "phase1_admin_read" ON public."notifications";
CREATE POLICY "mo_select_auth" ON public."notifications" AS PERMISSIVE FOR SELECT TO authenticated USING (((user_id = ( SELECT auth.uid() AS uid))) OR (( SELECT private.phase1_active_admin() AS phase1_active_admin)));
DROP POLICY "package_comments_public_read" ON public."package_comments";
DROP POLICY "phase1_admin_read" ON public."package_comments";
CREATE POLICY "mo_select_anon" ON public."package_comments" AS PERMISSIVE FOR SELECT TO anon USING (true);
CREATE POLICY "mo_select_auth" ON public."package_comments" AS PERMISSIVE FOR SELECT TO authenticated USING (true);
DROP POLICY "Public can view package images" ON public."package_images";
DROP POLICY "package_images_public_read" ON public."package_images";
CREATE POLICY "mo_select_public" ON public."package_images" AS PERMISSIVE FOR SELECT TO PUBLIC USING (true);
DROP POLICY "Hosts can insert package images" ON public."package_images";
DROP POLICY "package_images_host_insert" ON public."package_images";
CREATE POLICY "mo_insert_auth" ON public."package_images" AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((EXISTS ( SELECT 1
   FROM packages
  WHERE ((packages.id = package_images.package_id) AND (packages.host_id = ( SELECT auth.uid() AS uid)))))) OR (( SELECT private.current_user_owns_package(package_images.package_id) AS current_user_owns_package)));
DROP POLICY "Hosts can update package images" ON public."package_images";
DROP POLICY "package_images_host_update" ON public."package_images";
CREATE POLICY "mo_update_auth" ON public."package_images" AS PERMISSIVE FOR UPDATE TO authenticated USING (((EXISTS ( SELECT 1
   FROM packages
  WHERE ((packages.id = package_images.package_id) AND (packages.host_id = ( SELECT auth.uid() AS uid)))))) OR (( SELECT private.current_user_owns_package(package_images.package_id) AS current_user_owns_package))) WITH CHECK (((EXISTS ( SELECT 1
   FROM packages
  WHERE ((packages.id = package_images.package_id) AND (packages.host_id = ( SELECT auth.uid() AS uid)))))) OR (( SELECT private.current_user_owns_package(package_images.package_id) AS current_user_owns_package)));
DROP POLICY "Hosts can delete package images" ON public."package_images";
DROP POLICY "package_images_host_delete" ON public."package_images";
CREATE POLICY "mo_delete_auth" ON public."package_images" AS PERMISSIVE FOR DELETE TO authenticated USING (((EXISTS ( SELECT 1
   FROM packages
  WHERE ((packages.id = package_images.package_id) AND (packages.host_id = ( SELECT auth.uid() AS uid)))))) OR (( SELECT private.current_user_owns_package(package_images.package_id) AS current_user_owns_package)));
DROP POLICY "packages_public_read" ON public."packages";
DROP POLICY "phase1_admin_read" ON public."packages";
CREATE POLICY "mo_select_anon" ON public."packages" AS PERMISSIVE FOR SELECT TO anon USING ((((COALESCE(is_active, true) = true) OR (host_id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "mo_select_auth" ON public."packages" AS PERMISSIVE FOR SELECT TO authenticated USING ((((COALESCE(is_active, true) = true) OR (host_id = ( SELECT auth.uid() AS uid)))) OR (( SELECT private.phase1_active_admin() AS phase1_active_admin)));
DROP POLICY "checkins_select" ON public."place_checkin_verifications";
DROP POLICY "phase2_admin_verification_read" ON public."place_checkin_verifications";
CREATE POLICY "mo_select_auth" ON public."place_checkin_verifications" AS PERMISSIVE FOR SELECT TO authenticated USING (((( SELECT auth.uid() AS uid) = user_id)) OR (( SELECT private.phase1_active_admin() AS phase1_active_admin)));
DROP POLICY "Users view own checkins" ON public."place_checkins";
DROP POLICY "phase1_admin_read" ON public."place_checkins";
DROP POLICY "phase1_public_checkins" ON public."place_checkins";
CREATE POLICY "mo_select_anon" ON public."place_checkins" AS PERMISSIVE FOR SELECT TO anon USING ((((visibility = 'public'::checkin_visibility) AND (is_gps_verified IS TRUE) AND (review_status = 'approved'::text) AND (EXISTS ( SELECT 1
   FROM places p
  WHERE ((p.id = place_checkins.place_id) AND (p.moderation_status = 'approved'::place_moderation_status) AND p.is_active AND (p.deleted_at IS NULL)))))));
CREATE POLICY "mo_select_auth" ON public."place_checkins" AS PERMISSIVE FOR SELECT TO authenticated USING (((user_id = ( SELECT auth.uid() AS uid))) OR (( SELECT private.phase1_active_admin() AS phase1_active_admin)) OR (((visibility = 'public'::checkin_visibility) AND (is_gps_verified IS TRUE) AND (review_status = 'approved'::text) AND (EXISTS ( SELECT 1
   FROM places p
  WHERE ((p.id = place_checkins.place_id) AND (p.moderation_status = 'approved'::place_moderation_status) AND p.is_active AND (p.deleted_at IS NULL)))))));
DROP POLICY "phase1_admin_read" ON public."place_comments";
DROP POLICY "phase1_own_place_comments_read" ON public."place_comments";
DROP POLICY "phase1_public_place_comments" ON public."place_comments";
CREATE POLICY "mo_select_anon" ON public."place_comments" AS PERMISSIVE FOR SELECT TO anon USING ((((moderation_status = 'approved'::place_moderation_status) AND (EXISTS ( SELECT 1
   FROM places p
  WHERE ((p.id = place_comments.place_id) AND (p.moderation_status = 'approved'::place_moderation_status) AND p.is_active AND (p.deleted_at IS NULL)))))));
CREATE POLICY "mo_select_auth" ON public."place_comments" AS PERMISSIVE FOR SELECT TO authenticated USING ((( SELECT private.phase1_active_admin() AS phase1_active_admin)) OR ((user_id = ( SELECT auth.uid() AS uid))) OR (((moderation_status = 'approved'::place_moderation_status) AND (EXISTS ( SELECT 1
   FROM places p
  WHERE ((p.id = place_comments.place_id) AND (p.moderation_status = 'approved'::place_moderation_status) AND p.is_active AND (p.deleted_at IS NULL)))))));
DROP POLICY "Public host tags" ON public."place_host_tags";
DROP POLICY "Users view own host tags" ON public."place_host_tags";
DROP POLICY "place_host_tags_select" ON public."place_host_tags";
CREATE POLICY "mo_select_anon" ON public."place_host_tags" AS PERMISSIVE FOR SELECT TO anon USING ((((status = 'accepted'::text) AND (EXISTS ( SELECT 1
   FROM places p
  WHERE ((p.id = place_host_tags.place_id) AND p.is_active AND (p.moderation_status = 'approved'::place_moderation_status) AND (p.deleted_at IS NULL)))) AND ((checkin_id IS NULL) OR (EXISTS ( SELECT 1
   FROM place_checkins c
  WHERE ((c.id = place_host_tags.checkin_id) AND (c.place_id = place_host_tags.place_id) AND (c.visibility = 'public'::checkin_visibility) AND c.is_gps_verified AND (c.review_status = 'approved'::text))))))));
CREATE POLICY "mo_select_auth" ON public."place_host_tags" AS PERMISSIVE FOR SELECT TO authenticated USING ((((status = 'accepted'::text) AND (EXISTS ( SELECT 1
   FROM places p
  WHERE ((p.id = place_host_tags.place_id) AND p.is_active AND (p.moderation_status = 'approved'::place_moderation_status) AND (p.deleted_at IS NULL)))) AND ((checkin_id IS NULL) OR (EXISTS ( SELECT 1
   FROM place_checkins c
  WHERE ((c.id = place_host_tags.checkin_id) AND (c.place_id = place_host_tags.place_id) AND (c.visibility = 'public'::checkin_visibility) AND c.is_gps_verified AND (c.review_status = 'approved'::text))))))) OR (((user_id = ( SELECT auth.uid() AS uid)) OR (host_id = ( SELECT auth.uid() AS uid)))));
DROP POLICY "Users add host tags" ON public."place_host_tags";
DROP POLICY "Users create own host tags" ON public."place_host_tags";
DROP POLICY "place_host_tags_insert" ON public."place_host_tags";
CREATE POLICY "mo_insert_auth" ON public."place_host_tags" AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((((user_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM place_checkins pc
  WHERE ((pc.id = place_host_tags.checkin_id) AND (pc.place_id = place_host_tags.place_id) AND (pc.user_id = ( SELECT auth.uid() AS uid)) AND (pc.is_gps_verified = true)))) AND (EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = place_host_tags.host_id) AND (p.role = 'host'::profile_role)))))) OR ((user_id = ( SELECT auth.uid() AS uid))) OR ((( SELECT auth.uid() AS uid) = user_id)));
DROP POLICY "place_host_tags_update_host" ON public."place_host_tags";
DROP POLICY "place_host_tags_update_owner" ON public."place_host_tags";
CREATE POLICY "mo_update_auth" ON public."place_host_tags" AS PERMISSIVE FOR UPDATE TO authenticated USING (((( SELECT auth.uid() AS uid) = host_id)) OR ((( SELECT auth.uid() AS uid) = user_id))) WITH CHECK (((( SELECT auth.uid() AS uid) = host_id)) OR ((( SELECT auth.uid() AS uid) = user_id)));
DROP POLICY "Users delete own host tags" ON public."place_host_tags";
DROP POLICY "place_host_tags_delete" ON public."place_host_tags";
CREATE POLICY "mo_delete_auth" ON public."place_host_tags" AS PERMISSIVE FOR DELETE TO authenticated USING (((user_id = ( SELECT auth.uid() AS uid))) OR ((( SELECT auth.uid() AS uid) = user_id)));
DROP POLICY "Users view own photos" ON public."place_photos";
DROP POLICY "phase1_admin_read" ON public."place_photos";
DROP POLICY "phase1_public_place_photos" ON public."place_photos";
CREATE POLICY "mo_select_anon" ON public."place_photos" AS PERMISSIVE FOR SELECT TO anon USING ((((moderation_status = 'approved'::place_moderation_status) AND (EXISTS ( SELECT 1
   FROM places p
  WHERE ((p.id = place_photos.place_id) AND (p.moderation_status = 'approved'::place_moderation_status) AND p.is_active AND (p.deleted_at IS NULL)))))));
CREATE POLICY "mo_select_auth" ON public."place_photos" AS PERMISSIVE FOR SELECT TO authenticated USING (((user_id = ( SELECT auth.uid() AS uid))) OR (( SELECT private.phase1_active_admin() AS phase1_active_admin)) OR (((moderation_status = 'approved'::place_moderation_status) AND (EXISTS ( SELECT 1
   FROM places p
  WHERE ((p.id = place_photos.place_id) AND (p.moderation_status = 'approved'::place_moderation_status) AND p.is_active AND (p.deleted_at IS NULL)))))));
DROP POLICY "Users view own reports" ON public."place_reports";
DROP POLICY "phase1_admin_read" ON public."place_reports";
CREATE POLICY "mo_select_auth" ON public."place_reports" AS PERMISSIVE FOR SELECT TO authenticated USING (((reporter_id = ( SELECT auth.uid() AS uid))) OR (( SELECT private.phase1_active_admin() AS phase1_active_admin)));
DROP POLICY "Creators view own places" ON public."places";
DROP POLICY "phase1_admin_read" ON public."places";
DROP POLICY "phase1_public_places" ON public."places";
CREATE POLICY "mo_select_anon" ON public."places" AS PERMISSIVE FOR SELECT TO anon USING ((((moderation_status = 'approved'::place_moderation_status) AND is_active AND (deleted_at IS NULL))));
CREATE POLICY "mo_select_auth" ON public."places" AS PERMISSIVE FOR SELECT TO authenticated USING (((created_by = ( SELECT auth.uid() AS uid))) OR (( SELECT private.phase1_active_admin() AS phase1_active_admin)) OR (((moderation_status = 'approved'::place_moderation_status) AND is_active AND (deleted_at IS NULL))));
