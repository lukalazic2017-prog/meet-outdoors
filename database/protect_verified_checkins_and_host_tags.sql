-- Keep GPS verification writes inside the server-side verified check-in workflow.
-- Public map reads show approved check-ins only; owners and moderators retain their separate read policies.
ALTER POLICY phase1_public_checkins ON public.place_checkins
  USING (visibility='public'::public.checkin_visibility AND is_gps_verified IS TRUE
    AND review_status='approved'
    AND EXISTS(SELECT 1 FROM public.places p WHERE p.id=place_checkins.place_id
        AND p.moderation_status='approved' AND p.is_active AND p.deleted_at IS NULL));
REVOKE INSERT, UPDATE ON public.place_checkins FROM PUBLIC, anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.place_checkin_verifications FROM PUBLIC, anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.user_achievements,public.reward_claims FROM PUBLIC, anon, authenticated;
-- The existing moderation panel reads verification evidence; restrict this read to active administrators.
CREATE POLICY phase2_admin_verification_read ON public.place_checkin_verifications
 FOR SELECT TO authenticated USING ((SELECT private.phase1_active_admin()));

-- Protect host consent: guests cannot see pending, rejected or removed tags.
-- For linked check-ins only public approved evidence may be published.
ALTER POLICY "Public host tags" ON public.place_host_tags
 USING (status='accepted' AND EXISTS(SELECT 1 FROM public.places p
          WHERE p.id=place_host_tags.place_id AND p.is_active AND p.moderation_status='approved' AND p.deleted_at IS NULL)
   AND (checkin_id IS NULL OR EXISTS(SELECT 1 FROM public.place_checkins c WHERE c.id=place_host_tags.checkin_id
         AND c.place_id=place_host_tags.place_id AND c.visibility='public' AND c.is_gps_verified AND c.review_status='approved')));
ALTER POLICY place_host_tags_select ON public.place_host_tags
 USING (user_id=(SELECT auth.uid()) OR host_id=(SELECT auth.uid()));
-- A restrictive INSERT policy is ANDed with every existing permissive rule.
-- Keep the legitimate AddPlace workflow (creator can propose a pending tag without a check-in).
CREATE POLICY phase2_host_tag_insert_guard ON public.place_host_tags
 AS RESTRICTIVE FOR INSERT TO authenticated
 WITH CHECK (user_id=(SELECT auth.uid()) AND status='pending' AND accepted_at IS NULL AND removed_at IS NULL AND removed_by IS NULL
    AND EXISTS(SELECT 1 FROM public.profiles h WHERE h.id=place_host_tags.host_id AND h.role='host' AND h.account_status='active')
    AND ((checkin_id IS NULL AND EXISTS(SELECT 1 FROM public.places p WHERE p.id=place_host_tags.place_id
       AND p.created_by=(SELECT auth.uid()) AND p.deleted_at IS NULL))
      OR (checkin_id IS NOT NULL AND EXISTS(SELECT 1 FROM public.place_checkins c WHERE c.id=place_host_tags.checkin_id
          AND c.place_id=place_host_tags.place_id AND c.user_id=(SELECT auth.uid()) AND c.is_gps_verified AND c.review_status='approved'))));
-- Tag acceptance/rejection/removal remain in the existing role-scoped SECURITY DEFINER RPCs.
REVOKE UPDATE ON public.place_host_tags FROM PUBLIC, anon, authenticated;
REVOKE INSERT, DELETE ON public.place_host_tags FROM PUBLIC, anon;

DO $checks$
BEGIN
 IF has_table_privilege('authenticated','public.place_checkin_verifications','INSERT')
 OR has_table_privilege('authenticated','public.place_checkin_verifications','UPDATE')
 OR has_table_privilege('authenticated','public.place_checkin_verifications','DELETE')
 OR has_table_privilege('authenticated','public.place_host_tags','UPDATE')
 OR NOT has_table_privilege('authenticated','public.place_host_tags','INSERT')
 OR NOT has_function_privilege('authenticated','public.accept_place_host_tag(uuid)','EXECUTE')
 THEN RAISE EXCEPTION 'Verification or tag access grants inconsistent'; END IF;
END $checks$;
