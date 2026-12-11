
-- Suggested starts on a 30-minute grid. Arbitrary valid times remain possible
-- through the existing booking form. This function does not reserve capacity.
CREATE FUNCTION public.get_booking_time_slots(p_package_id uuid,p_day date,p_guests integer,p_quantity integer,p_duration_minutes integer DEFAULT 60)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE p public.packages%rowtype; tz text; today date; local_start timestamp; local_end timestamp; s timestamptz; e timestamptz; a record; q jsonb; i integer; minutes integer; items jsonb:='[]'::jsonb;
BEGIN
 IF p_day IS NULL OR NOT isfinite(p_day) OR p_guests IS NULL OR p_guests NOT BETWEEN 1 AND 100 OR p_quantity IS NULL OR p_quantity NOT BETWEEN 1 AND 100 OR p_duration_minutes IS NULL OR p_duration_minutes NOT BETWEEN 1 AND 10080 THEN RAISE EXCEPTION 'Neispravni kriterijumi termina.'; END IF;
 SELECT * INTO p FROM public.packages WHERE id=p_package_id AND is_active AND booking_category IN('adventure','service','rental') AND booking_mode IN('on_request','flexible');
 IF NOT FOUND OR p.host_id=auth.uid() OR NOT private.host_ready_for_bookings(p.host_id) THEN RETURN NULL; END IF;
 tz:=p.booking_timezone;
 IF p.booking_category='adventure' THEN
  IF p.booking_mode<>'on_request' OR p_quantity<>1 OR NOT EXISTS(SELECT 1 FROM public.get_event_booking_details(p.event_id) d WHERE d.package_id=p.id AND d.booking_enabled) THEN RETURN NULL; END IF;
 ELSE
  SELECT o.booking_timezone INTO tz FROM public.host_offers o WHERE o.id=p.offer_id AND o.host_id=p.host_id AND o.is_active AND o.offer_type=p.booking_category;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF p.offer_variant_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.host_offer_variants v WHERE v.id=p.offer_variant_id AND v.offer_id=p.offer_id AND v.host_id=p.host_id AND v.is_active) THEN RETURN NULL; END IF;
 END IF;
 today:=(clock_timestamp() AT TIME ZONE tz)::date;
 IF p_day<today OR p_day>today+730 THEN RAISE EXCEPTION 'Izaberite budući datum u naredne dve godine.'; END IF;
 minutes:=CASE WHEN p.booking_mode='on_request' THEN p.duration_minutes ELSE p_duration_minutes END;
 IF minutes IS NULL OR minutes<=0 THEN RETURN NULL; END IF;
 FOR i IN 0..47 LOOP
  local_start:=p_day::timestamp+make_interval(mins=>i*30);
  s:=local_start AT TIME ZONE tz;
  IF s<=clock_timestamp() OR (s AT TIME ZONE tz)<>local_start THEN CONTINUE; END IF;
  IF p.booking_category='adventure' THEN
   SELECT * INTO a FROM public.get_event_booking_availability(p.event_id,s);
   IF NOT FOUND OR a.available_capacity<p_guests THEN CONTINUE; END IF;
   e:=a.scheduled_end_at;
   IF (p.min_booking_minutes IS NOT NULL AND extract(epoch from e-s)/60<p.min_booking_minutes) OR (p.max_booking_minutes IS NOT NULL AND extract(epoch from e-s)/60>p.max_booking_minutes) THEN CONTINUE; END IF;
   q:=jsonb_build_object('total',(private.calculate_booking_price_quote(p.id,'per_person',tz,s,e,p_guests,1,1)->>'total')::numeric,'currency',p.currency);
  ELSE
   local_end:=(s+make_interval(mins=>minutes)) AT TIME ZONE tz;
   IF ((local_end AT TIME ZONE tz)-s)<>make_interval(mins=>minutes) AND p.booking_mode='flexible' THEN CONTINUE; END IF;
   BEGIN
    q:=private.preview_search_resource_booking(p.id,p_guests,p_quantity,local_start,local_end);
    IF NOT coalesce((q->>'can_book')::boolean,false) THEN CONTINUE; END IF;
    s:=(q->>'start_at')::timestamptz;e:=(q->>'end_at')::timestamptz;
   EXCEPTION WHEN raise_exception THEN CONTINUE; END;
  END IF;
  items:=items||jsonb_build_array(jsonb_build_object('start_at',s,'end_at',e,'start_local',to_char(s AT TIME ZONE tz,'YYYY-MM-DD"T"HH24:MI'),'end_local',to_char(e AT TIME ZONE tz,'YYYY-MM-DD"T"HH24:MI'),'total',(q->>'total')::numeric,'currency',q->>'currency'));
 END LOOP;
 RETURN jsonb_build_object('timezone',tz,'day',p_day,'duration_minutes',minutes,'step_minutes',30,'items',items);
END; $$;
REVOKE ALL ON FUNCTION public.get_booking_time_slots(uuid,date,integer,integer,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_booking_time_slots(uuid,date,integer,integer,integer) TO anon,authenticated;
