-- Keep all existing policy roles, commands and predicates; only cache stable auth.uid() per statement.
SET LOCAL lock_timeout = '2s';
SET LOCAL search_path = public, pg_catalog;
ALTER POLICY "accommodation_units_owner_delete" ON "public"."accommodation_units" USING (((SELECT auth.uid()) = host_id));
ALTER POLICY "accommodation_units_owner_insert" ON "public"."accommodation_units" WITH CHECK ((((SELECT auth.uid()) = host_id) AND (EXISTS ( SELECT 1
   FROM host_accommodations a
  WHERE ((a.id = accommodation_units.accommodation_id) AND (a.host_id = (SELECT auth.uid())))))));
ALTER POLICY "accommodation_units_owner_update" ON "public"."accommodation_units" USING (((SELECT auth.uid()) = host_id)) WITH CHECK ((((SELECT auth.uid()) = host_id) AND (EXISTS ( SELECT 1
   FROM host_accommodations a
  WHERE ((a.id = accommodation_units.accommodation_id) AND (a.host_id = (SELECT auth.uid())))))));
ALTER POLICY "accommodation_units_public_read" ON "public"."accommodation_units" USING (((is_active = true) OR ((SELECT auth.uid()) = host_id)));
ALTER POLICY "Hosts can view own adventure responses" ON "public"."adventure_intent_responses" USING (((SELECT auth.uid()) = host_id));
ALTER POLICY "Users can view responses to own intents" ON "public"."adventure_intent_responses" USING ((EXISTS ( SELECT 1
   FROM adventure_intents ai
  WHERE ((ai.id = adventure_intent_responses.intent_id) AND (ai.user_id = (SELECT auth.uid()))))));
ALTER POLICY "Users can view own adventure intents" ON "public"."adventure_intents" USING (((SELECT auth.uid()) = user_id));
ALTER POLICY "booking_checkins_read" ON "public"."booking_checkins" USING ((EXISTS ( SELECT 1
   FROM bookings b
  WHERE ((b.id = booking_checkins.booking_id) AND (b.host_id = booking_checkins.host_id) AND (b.user_id = booking_checkins.user_id) AND ((b.host_id = (SELECT auth.uid())) OR (b.user_id = (SELECT auth.uid())))))));
ALTER POLICY "event_chat_insert_members" ON "public"."event_chat_messages" WITH CHECK (((user_id = (SELECT auth.uid())) AND ((EXISTS ( SELECT 1
   FROM events e
  WHERE ((e.id = event_chat_messages.event_id) AND (e.host_id = (SELECT auth.uid()))))) OR (EXISTS ( SELECT 1
   FROM event_interested ei
  WHERE ((ei.event_id = event_chat_messages.event_id) AND (ei.user_id = (SELECT auth.uid())) AND (ei.status = ANY (ARRAY['pending'::text, 'confirmed'::text]))))))));
ALTER POLICY "event_chat_select_members" ON "public"."event_chat_messages" USING (((EXISTS ( SELECT 1
   FROM events e
  WHERE ((e.id = event_chat_messages.event_id) AND (e.host_id = (SELECT auth.uid()))))) OR (EXISTS ( SELECT 1
   FROM event_interested ei
  WHERE ((ei.event_id = event_chat_messages.event_id) AND (ei.user_id = (SELECT auth.uid())) AND (ei.status = ANY (ARRAY['pending'::text, 'confirmed'::text])))))));
ALTER POLICY "event_host_can_update_applications" ON "public"."event_interested" USING ((EXISTS ( SELECT 1
   FROM events e
  WHERE ((e.id = event_interested.event_id) AND (e.host_id = (SELECT auth.uid())))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM events e
  WHERE ((e.id = event_interested.event_id) AND (e.host_id = (SELECT auth.uid()))))));
ALTER POLICY "Hosts can update own accommodation inquiries" ON "public"."host_accommodation_inquiries" USING (((SELECT auth.uid()) = host_id)) WITH CHECK (((SELECT auth.uid()) = host_id));
ALTER POLICY "Hosts can view own accommodation inquiries" ON "public"."host_accommodation_inquiries" USING (((SELECT auth.uid()) = host_id));
ALTER POLICY "Hosts can delete own accommodations" ON "public"."host_accommodations" USING (((SELECT auth.uid()) = host_id));
ALTER POLICY "Hosts can insert own accommodations" ON "public"."host_accommodations" WITH CHECK (((SELECT auth.uid()) = host_id));
ALTER POLICY "Hosts can update own accommodations" ON "public"."host_accommodations" USING (((SELECT auth.uid()) = host_id)) WITH CHECK (((SELECT auth.uid()) = host_id));
ALTER POLICY "Public can view active host accommodations" ON "public"."host_accommodations" USING (((is_active = true) OR ((SELECT auth.uid()) = host_id)));
ALTER POLICY "Hosts can insert own agent capabilities" ON "public"."host_agent_capabilities" WITH CHECK (((host_id = (SELECT auth.uid())) AND (EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = (SELECT auth.uid())) AND ((p.role)::text = 'host'::text) AND (COALESCE(p.account_status, 'active'::text) = 'active'::text))))));
ALTER POLICY "Hosts can update own agent capabilities" ON "public"."host_agent_capabilities" USING ((host_id = (SELECT auth.uid()))) WITH CHECK ((host_id = (SELECT auth.uid())));
ALTER POLICY "Hosts can update own offer inquiries" ON "public"."host_offer_inquiries" USING (((SELECT auth.uid()) = host_id)) WITH CHECK (((SELECT auth.uid()) = host_id));
ALTER POLICY "Hosts can view own offer inquiries" ON "public"."host_offer_inquiries" USING (((SELECT auth.uid()) = host_id));
ALTER POLICY "host_offer_variants_owner_delete" ON "public"."host_offer_variants" USING (((SELECT auth.uid()) = host_id));
ALTER POLICY "host_offer_variants_owner_insert" ON "public"."host_offer_variants" WITH CHECK ((((SELECT auth.uid()) = host_id) AND (EXISTS ( SELECT 1
   FROM host_offers o
  WHERE ((o.id = host_offer_variants.offer_id) AND (o.host_id = (SELECT auth.uid())))))));
ALTER POLICY "host_offer_variants_owner_update" ON "public"."host_offer_variants" USING (((SELECT auth.uid()) = host_id)) WITH CHECK ((((SELECT auth.uid()) = host_id) AND (EXISTS ( SELECT 1
   FROM host_offers o
  WHERE ((o.id = host_offer_variants.offer_id) AND (o.host_id = (SELECT auth.uid())))))));
ALTER POLICY "host_offer_variants_public_read" ON "public"."host_offer_variants" USING (((is_active = true) OR ((SELECT auth.uid()) = host_id)));
ALTER POLICY "Hosts can create own offers" ON "public"."host_offers" WITH CHECK (((SELECT auth.uid()) = host_id));
ALTER POLICY "Hosts can delete own offers" ON "public"."host_offers" USING (((SELECT auth.uid()) = host_id));
ALTER POLICY "Hosts can update own offers" ON "public"."host_offers" USING (((SELECT auth.uid()) = host_id)) WITH CHECK (((SELECT auth.uid()) = host_id));
ALTER POLICY "Users can create own outdoor preferences" ON "public"."outdoor_preferences" WITH CHECK (((SELECT auth.uid()) = user_id));
ALTER POLICY "Users can update own outdoor preferences" ON "public"."outdoor_preferences" USING (((SELECT auth.uid()) = user_id)) WITH CHECK (((SELECT auth.uid()) = user_id));
ALTER POLICY "Users can view own outdoor preferences" ON "public"."outdoor_preferences" USING (((SELECT auth.uid()) = user_id));
ALTER POLICY "Hosts can delete package images" ON "public"."package_images" USING ((EXISTS ( SELECT 1
   FROM packages
  WHERE ((packages.id = package_images.package_id) AND (packages.host_id = (SELECT auth.uid()))))));
ALTER POLICY "Hosts can insert package images" ON "public"."package_images" WITH CHECK ((EXISTS ( SELECT 1
   FROM packages
  WHERE ((packages.id = package_images.package_id) AND (packages.host_id = (SELECT auth.uid()))))));
ALTER POLICY "Hosts can update package images" ON "public"."package_images" USING ((EXISTS ( SELECT 1
   FROM packages
  WHERE ((packages.id = package_images.package_id) AND (packages.host_id = (SELECT auth.uid())))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM packages
  WHERE ((packages.id = package_images.package_id) AND (packages.host_id = (SELECT auth.uid()))))));
ALTER POLICY "checkins_delete" ON "public"."place_checkin_verifications" USING (((SELECT auth.uid()) = user_id));
ALTER POLICY "checkins_insert" ON "public"."place_checkin_verifications" WITH CHECK (((SELECT auth.uid()) = user_id));
ALTER POLICY "checkins_select" ON "public"."place_checkin_verifications" USING (((SELECT auth.uid()) = user_id));
ALTER POLICY "checkins_update" ON "public"."place_checkin_verifications" USING (((SELECT auth.uid()) = user_id)) WITH CHECK (((SELECT auth.uid()) = user_id));
ALTER POLICY "Users create own host tags" ON "public"."place_host_tags" WITH CHECK ((user_id = (SELECT auth.uid())));
ALTER POLICY "Users view own host tags" ON "public"."place_host_tags" USING (((user_id = (SELECT auth.uid())) OR (host_id = (SELECT auth.uid()))));
ALTER POLICY "place_host_tags_delete" ON "public"."place_host_tags" USING (((SELECT auth.uid()) = user_id));
ALTER POLICY "place_host_tags_insert" ON "public"."place_host_tags" WITH CHECK (((SELECT auth.uid()) = user_id));
ALTER POLICY "place_host_tags_select" ON "public"."place_host_tags" USING ((((SELECT auth.uid()) = user_id) OR ((SELECT auth.uid()) = host_id) OR (status = 'accepted'::text)));
ALTER POLICY "place_host_tags_update_host" ON "public"."place_host_tags" USING (((SELECT auth.uid()) = host_id)) WITH CHECK (((SELECT auth.uid()) = host_id));
ALTER POLICY "place_host_tags_update_owner" ON "public"."place_host_tags" USING (((SELECT auth.uid()) = user_id)) WITH CHECK (((SELECT auth.uid()) = user_id));
