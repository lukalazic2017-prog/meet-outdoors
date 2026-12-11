-- Client roles require row-level CRUD, never table administration.
-- Preserve existing RLS and CRUD grants on all non-profile tables.
REVOKE TRUNCATE, TRIGGER, REFERENCES, MAINTAIN ON ALL TABLES IN SCHEMA public, private, marketplace_monitor_private FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE TRUNCATE, TRIGGER, REFERENCES, MAINTAIN ON TABLES FROM PUBLIC, anon, authenticated;

-- Profiles are edited via a limited set of presentation fields. Security fields
-- and legal/onboarding changes remain controlled by the existing privileged RPCs.
-- Contact details already use update_my_private_contacts, not public profiles.
REVOKE UPDATE ON public.profiles FROM PUBLIC, anon, authenticated;
GRANT UPDATE(full_name, username, city, country, avatar_url, cover_url, promo_video_url, bio, activities, host_purposes, public_location, latitude, longitude) ON public.profiles TO authenticated;
-- Existing profile guard remains in place as defense in depth.
