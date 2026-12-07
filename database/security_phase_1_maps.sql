-- The generated geography column is not materialized in BEFORE UPDATE.
-- Exclude it from comparison; latitude/longitude remain protected.
CREATE OR REPLACE FUNCTION private.phase1_guard_place_update()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 IF current_user IN ('anon','authenticated') AND (
   (to_jsonb(NEW) - ARRAY['name','short_description','description','difficulty','estimated_visit_minutes','access_type','road_condition','parking_type','child_friendly','pet_friendly','wheelchair_accessible','drinking_water','food_nearby','toilet_available','mobile_signal','camping_allowed','best_seasons','recommended_gear','cover_url','updated_at','public_location'])
     IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['name','short_description','description','difficulty','estimated_visit_minutes','access_type','road_condition','parking_type','child_friendly','pet_friendly','wheelchair_accessible','drinking_water','food_nearby','toilet_available','mobile_signal','camping_allowed','best_seasons','recommended_gear','cover_url','updated_at','public_location'])
 ) THEN RAISE EXCEPTION 'Samo administrator moze menjati status i zasticene podatke lokacije.' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END;
$$;

-- GPS RPCs bypass table RLS legitimately, so enforce the same moderation
-- rules there too. Block access to hidden place coordinates via check-ins.
DO $$
DECLARE d text; f regprocedure;
BEGIN
 f:='public.create_verified_checkin(uuid,double precision,double precision,double precision,text,public.checkin_visibility,timestamptz)'::regprocedure;
 SELECT pg_get_functiondef(f::oid) INTO d;
 IF strpos(d,'AND is_active = true;')=0 THEN RAISE EXCEPTION 'Unexpected checkin source'; END IF;
 d:=replace(d,'AND is_active = true;','AND is_active = true AND moderation_status = ''approved'' AND deleted_at IS NULL;');
 EXECUTE d;
END;
$$;
