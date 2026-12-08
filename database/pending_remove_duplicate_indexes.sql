-- PENDING: not applied. Requires explicit approval; check for schema changes before execution.
-- Verified equivalent indexes; preserve constraint-backed and replica/cluster/primary indexes.
SET LOCAL lock_timeout = '2s';
DO $check$
DECLARE r record;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('public."idx_bookings_host_id"'::regclass,'public."bookings_host_id_idx"'::regclass),
    ('public."bookings_package_id_idx"'::regclass,'public."idx_bookings_package_id"'::regclass),
    ('public."idx_bookings_status"'::regclass,'public."bookings_status_idx"'::regclass),
    ('public."idx_bookings_user_id"'::regclass,'public."bookings_user_id_idx"'::regclass),
    ('public."event_interested_event_id_user_id_key"'::regclass,'public."event_interested_event_user_unique"'::regclass),
    ('public."idx_events_host_id"'::regclass,'public."events_host_id_idx"'::regclass),
    ('public."idx_notifications_user_id"'::regclass,'public."notifications_user_id_idx"'::regclass),
    ('public."package_comments_package_id_idx"'::regclass,'public."idx_package_comments_package_id"'::regclass),
    ('public."idx_package_comments_user_id"'::regclass,'public."package_comments_user_id_idx"'::regclass),
    ('public."idx_package_images_package_id"'::regclass,'public."package_images_package_id_idx"'::regclass),
    ('public."package_interested_package_id_idx"'::regclass,'public."idx_package_interested_package_id"'::regclass),
    ('public."idx_package_interested_user_id"'::regclass,'public."package_interested_user_id_idx"'::regclass),
    ('public."package_interested_package_id_user_id_key"'::regclass,'public."package_interested_package_user_unique"'::regclass),
    ('public."idx_package_reviews_package_id"'::regclass,'public."package_reviews_package_id_idx"'::regclass),
    ('public."idx_package_reviews_user_id"'::regclass,'public."package_reviews_user_id_idx"'::regclass),
    ('public."idx_packages_host_id"'::regclass,'public."packages_host_id_idx"'::regclass),
    ('public."idx_place_host_tags_host_id"'::regclass,'public."place_host_tags_host_idx"'::regclass),
    ('public."idx_place_host_tags_place_id"'::regclass,'public."place_host_tags_place_idx"'::regclass),
    ('public."profiles_username_lower_unique"'::regclass,'public."profiles_username_unique_idx"'::regclass)
  ) AS pairs(keep_idx,drop_idx) LOOP
    IF NOT EXISTS(
      SELECT 1 FROM pg_index a JOIN pg_index b ON a.indrelid=b.indrelid
      JOIN pg_class ca ON ca.oid=a.indexrelid JOIN pg_class cb ON cb.oid=b.indexrelid
      WHERE a.indexrelid=r.keep_idx AND b.indexrelid=r.drop_idx
      AND a.indisvalid AND b.indisvalid AND a.indisready AND b.indisready
      AND NOT b.indisprimary AND NOT b.indisreplident AND NOT b.indisclustered
      AND a.indisunique=b.indisunique AND a.indnullsnotdistinct=b.indnullsnotdistinct
      AND a.indnkeyatts=b.indnkeyatts AND a.indnatts=b.indnatts AND a.indkey=b.indkey
      AND a.indcollation=b.indcollation AND a.indclass=b.indclass AND a.indoption=b.indoption AND ca.relam=cb.relam
      AND pg_get_expr(a.indexprs,a.indrelid) IS NOT DISTINCT FROM pg_get_expr(b.indexprs,b.indrelid)
      AND pg_get_expr(a.indpred,a.indrelid) IS NOT DISTINCT FROM pg_get_expr(b.indpred,b.indrelid)
      AND NOT EXISTS(SELECT 1 FROM pg_constraint c WHERE c.conindid=b.indexrelid)
      AND NOT EXISTS(SELECT 1 FROM pg_depend d WHERE d.refobjid=b.indexrelid AND d.refclassid='pg_class'::regclass)
    ) THEN RAISE EXCEPTION 'Index equivalence check failed: %',r.drop_idx; END IF;
  END LOOP;
END $check$;
DROP INDEX public."bookings_host_id_idx";
DROP INDEX public."idx_bookings_package_id";
DROP INDEX public."bookings_status_idx";
DROP INDEX public."bookings_user_id_idx";
DROP INDEX public."event_interested_event_user_unique";
DROP INDEX public."events_host_id_idx";
DROP INDEX public."notifications_user_id_idx";
DROP INDEX public."idx_package_comments_package_id";
DROP INDEX public."package_comments_user_id_idx";
DROP INDEX public."package_images_package_id_idx";
DROP INDEX public."idx_package_interested_package_id";
DROP INDEX public."package_interested_user_id_idx";
DROP INDEX public."package_interested_package_user_unique";
DROP INDEX public."package_reviews_package_id_idx";
DROP INDEX public."package_reviews_user_id_idx";
DROP INDEX public."packages_host_id_idx";
DROP INDEX public."place_host_tags_host_idx";
DROP INDEX public."place_host_tags_place_idx";
DROP INDEX public."profiles_username_unique_idx";

-- Recovery SQL (execute only to restore the redundant indexes):
-- CREATE INDEX bookings_host_id_idx ON public.bookings USING btree (host_id);
-- CREATE INDEX idx_bookings_package_id ON public.bookings USING btree (package_id);
-- CREATE INDEX bookings_status_idx ON public.bookings USING btree (status);
-- CREATE INDEX bookings_user_id_idx ON public.bookings USING btree (user_id);
-- CREATE UNIQUE INDEX event_interested_event_user_unique ON public.event_interested USING btree (event_id, user_id);
-- CREATE INDEX events_host_id_idx ON public.events USING btree (host_id);
-- CREATE INDEX notifications_user_id_idx ON public.notifications USING btree (user_id);
-- CREATE INDEX idx_package_comments_package_id ON public.package_comments USING btree (package_id);
-- CREATE INDEX package_comments_user_id_idx ON public.package_comments USING btree (user_id);
-- CREATE INDEX package_images_package_id_idx ON public.package_images USING btree (package_id);
-- CREATE INDEX idx_package_interested_package_id ON public.package_interested USING btree (package_id);
-- CREATE INDEX package_interested_user_id_idx ON public.package_interested USING btree (user_id);
-- CREATE UNIQUE INDEX package_interested_package_user_unique ON public.package_interested USING btree (package_id, user_id);
-- CREATE INDEX package_reviews_package_id_idx ON public.package_reviews USING btree (package_id);
-- CREATE INDEX package_reviews_user_id_idx ON public.package_reviews USING btree (user_id);
-- CREATE INDEX packages_host_id_idx ON public.packages USING btree (host_id);
-- CREATE INDEX place_host_tags_host_idx ON public.place_host_tags USING btree (host_id);
-- CREATE INDEX place_host_tags_place_idx ON public.place_host_tags USING btree (place_id);
-- CREATE UNIQUE INDEX profiles_username_unique_idx ON public.profiles USING btree (lower(username)) WHERE (username IS NOT NULL);
