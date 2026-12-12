-- Remove only catalog-verified duplicate indexes, retaining all constraint-backed indexes.
SET LOCAL lock_timeout = '2s';
DROP INDEX public."bookings_host_id_idx"; -- retained: idx_bookings_host_id
DROP INDEX public."idx_bookings_package_id"; -- retained: bookings_package_id_idx
DROP INDEX public."bookings_status_idx"; -- retained: idx_bookings_status
DROP INDEX public."bookings_user_id_idx"; -- retained: idx_bookings_user_id
DROP INDEX public."event_interested_event_user_unique"; -- retained: event_interested_event_id_user_id_key
DROP INDEX public."events_host_id_idx"; -- retained: idx_events_host_id
DROP INDEX public."notifications_user_id_idx"; -- retained: idx_notifications_user_id
DROP INDEX public."idx_package_comments_package_id"; -- retained: package_comments_package_id_idx
DROP INDEX public."package_comments_user_id_idx"; -- retained: idx_package_comments_user_id
DROP INDEX public."package_images_package_id_idx"; -- retained: idx_package_images_package_id
DROP INDEX public."idx_package_interested_package_id"; -- retained: package_interested_package_id_idx
DROP INDEX public."package_interested_user_id_idx"; -- retained: idx_package_interested_user_id
DROP INDEX public."package_interested_package_user_unique"; -- retained: package_interested_package_id_user_id_key
DROP INDEX public."package_reviews_package_id_idx"; -- retained: idx_package_reviews_package_id
DROP INDEX public."package_reviews_user_id_idx"; -- retained: idx_package_reviews_user_id
DROP INDEX public."packages_host_id_idx"; -- retained: idx_packages_host_id
DROP INDEX public."place_host_tags_host_idx"; -- retained: idx_place_host_tags_host_id
DROP INDEX public."place_host_tags_place_idx"; -- retained: idx_place_host_tags_place_id
DROP INDEX public."profiles_username_unique_idx"; -- retained: profiles_username_lower_unique

-- Cover previously unindexed foreign keys. These small tables allow normal transactional index creation.
CREATE INDEX "mo_fk_20261212_01" ON "private"."booking_schedule_reminders" ("recipient_id"); -- booking_schedule_reminders_recipient_id_fkey
CREATE INDEX "mo_fk_20261212_02" ON "private"."host_crm_notes" ("author_id"); -- host_crm_notes_author_id_fkey
CREATE INDEX "mo_fk_20261212_03" ON "private"."host_invitations" ("created_by"); -- host_invitations_created_by_fkey
CREATE INDEX "mo_fk_20261212_04" ON "private"."host_monetization" ("updated_by"); -- host_monetization_updated_by_fkey
CREATE INDEX "mo_fk_20261212_05" ON "public"."achievements" ("category_id"); -- achievements_category_id_fkey
CREATE INDEX "mo_fk_20261212_06" ON "public"."booking_checkins" ("user_id"); -- booking_checkins_user_id_fkey
CREATE INDEX "mo_fk_20261212_07" ON "public"."explorer_rewards" ("achievement_id"); -- explorer_rewards_achievement_id_fkey
CREATE INDEX "mo_fk_20261212_08" ON "public"."explorer_rewards" ("sponsor_host_id"); -- explorer_rewards_sponsor_host_id_fkey
CREATE INDEX "mo_fk_20261212_09" ON "public"."host_analytics_events" ("event_id"); -- host_analytics_events_event_id_fkey
CREATE INDEX "mo_fk_20261212_10" ON "public"."host_analytics_events" ("package_id"); -- host_analytics_events_package_id_fkey
CREATE INDEX "mo_fk_20261212_11" ON "public"."host_analytics_events" ("visitor_id"); -- host_analytics_events_visitor_id_fkey
CREATE INDEX "mo_fk_20261212_12" ON "public"."host_customer_notes" ("customer_id"); -- host_customer_notes_customer_id_fkey
CREATE INDEX "mo_fk_20261212_13" ON "public"."host_documents" ("host_id"); -- host_documents_host_id_fkey
CREATE INDEX "mo_fk_20261212_14" ON "public"."host_expenses" ("event_id"); -- host_expenses_event_id_fkey
CREATE INDEX "mo_fk_20261212_15" ON "public"."host_expenses" ("package_id"); -- host_expenses_package_id_fkey
CREATE INDEX "mo_fk_20261212_16" ON "public"."host_invoices" ("supersedes_invoice_id"); -- host_invoices_supersedes_invoice_id_fkey
CREATE INDEX "mo_fk_20261212_17" ON "public"."host_offer_inquiries" ("user_id"); -- host_offer_inquiries_user_id_fkey
CREATE INDEX "mo_fk_20261212_18" ON "public"."host_team_members" ("host_id"); -- host_team_members_host_id_fkey
CREATE INDEX "mo_fk_20261212_19" ON "public"."notifications" ("place_id"); -- notifications_place_id_fkey
CREATE INDEX "mo_fk_20261212_20" ON "public"."packages" ("accommodation_id", "host_id"); -- packages_accommodation_owner_fk
CREATE INDEX "mo_fk_20261212_21" ON "public"."packages" ("accommodation_unit_id", "accommodation_id", "host_id"); -- packages_accommodation_unit_owner_fk
CREATE INDEX "mo_fk_20261212_22" ON "public"."packages" ("offer_id", "host_id", "booking_category"); -- packages_offer_owner_type_fk
CREATE INDEX "mo_fk_20261212_23" ON "public"."packages" ("offer_variant_id", "offer_id", "host_id"); -- packages_offer_variant_owner_fk
CREATE INDEX "mo_fk_20261212_24" ON "public"."packages" ("place_id"); -- packages_place_id_fkey
CREATE INDEX "mo_fk_20261212_25" ON "public"."place_checkin_verifications" ("place_id"); -- place_checkin_verifications_place_id_fkey
CREATE INDEX "mo_fk_20261212_26" ON "public"."place_comments" ("parent_id"); -- place_comments_parent_id_fkey
CREATE INDEX "mo_fk_20261212_27" ON "public"."place_host_tags" ("removed_by"); -- place_host_tags_removed_by_fkey
CREATE INDEX "mo_fk_20261212_28" ON "public"."place_protection_log" ("protected_area_id"); -- place_protection_log_protected_area_id_fkey
CREATE INDEX "mo_fk_20261212_29" ON "public"."place_reports" ("reporter_id"); -- place_reports_reporter_id_fkey
CREATE INDEX "mo_fk_20261212_30" ON "public"."place_updates" ("user_id"); -- place_updates_user_id_fkey
CREATE INDEX "mo_fk_20261212_31" ON "public"."places" ("deleted_by"); -- places_deleted_by_fkey
CREATE INDEX "mo_fk_20261212_32" ON "public"."user_achievements" ("achievement_id"); -- user_achievements_achievement_id_fkey
