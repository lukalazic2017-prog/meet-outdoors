
-- Public date hints, never a reservation or disclosure of private bookings.
-- Arrival dates test the minimum permitted stay; departure dates test the full selected stay.
CREATE FUNCTION public.get_stay_calendar_availability(p_package_id uuid,p_month_start date,p_guests integer,p_quantity integer,p_arrival date DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $$
DECLARE p public.packages%rowtype; a public.host_accommodations%rowtype; u public.accommodation_units%rowtype;
 today date; d date; first_day date; last_day date; s date; e date; min_stay integer; max_stay integer; q jsonb; items jsonb:='[]'::jsonb; status text;
BEGIN
 IF p_month_start IS NULL OR NOT isfinite(p_month_start) OR p_guests IS NULL OR p_guests NOT BETWEEN 1 AND 100 OR p_quantity IS NULL OR p_quantity NOT BETWEEN 1 AND 100 OR (p_arrival IS NOT NULL AND NOT isfinite(p_arrival)) THEN
  RAISE EXCEPTION 'Neispravni kriterijumi kalendara.';
 END IF;
 SELECT * INTO p FROM public.packages WHERE id=p_package_id AND is_active AND booking_category='accommodation' AND booking_mode='flexible';
 IF NOT FOUND OR p.host_id=auth.uid() OR NOT private.host_ready_for_bookings(p.host_id) THEN RETURN NULL; END IF;
 SELECT * INTO a FROM public.host_accommodations WHERE id=p.accommodation_id AND host_id=p.host_id AND is_active;
 IF NOT FOUND THEN RETURN NULL; END IF;
 IF p.accommodation_unit_id IS NOT NULL THEN
  SELECT * INTO u FROM public.accommodation_units WHERE id=p.accommodation_unit_id AND accommodation_id=a.id AND host_id=p.host_id AND is_active;
  IF NOT FOUND THEN RETURN NULL; END IF;
 END IF;
 today:=(clock_timestamp() AT TIME ZONE a.booking_timezone)::date;
 first_day:=date_trunc('month',p_month_start::timestamp)::date;
 IF first_day<date_trunc('month',today::timestamp)::date OR first_day>today+730 OR (p_arrival IS NOT NULL AND (p_arrival<today OR p_arrival>today+730)) THEN RAISE EXCEPTION 'Izaberite datum u naredne dve godine.'; END IF;
 last_day:=(first_day+interval '1 month')::date-1;
 min_stay:=greatest(1,coalesce(u.min_nights,a.min_nights,1));
 max_stay:=least(366,coalesce(u.max_nights,a.max_nights,366));
 FOR d IN SELECT generate_series(first_day::timestamp,last_day::timestamp,interval '1 day')::date LOOP
  s:=coalesce(p_arrival,d); e:=CASE WHEN p_arrival IS NULL THEN d+min_stay ELSE d END;
  status:='unavailable';
  IF d>=today AND d<=today+730 AND s>=today AND e>s AND e-s BETWEEN min_stay AND max_stay THEN
   BEGIN
    q:=private.preview_search_resource_booking(p.id,p_guests,p_quantity,s::timestamp,e::timestamp);
    IF (q->>'can_book')::boolean THEN status:='available'; END IF;
   EXCEPTION WHEN raise_exception THEN
    -- Expected business-rule rejection; unexpected SQL errors remain visible to caller.
    status:='unavailable';
   END;
  END IF;
  items:=items||jsonb_build_array(jsonb_build_object('date',d,'status',status));
 END LOOP;
 RETURN jsonb_build_object('days',items,'min_nights',min_stay,'max_nights',max_stay,'timezone',a.booking_timezone,'mode',CASE WHEN p_arrival IS NULL THEN 'arrival' ELSE 'departure' END);
END;
$$;
REVOKE ALL ON FUNCTION public.get_stay_calendar_availability(uuid,date,integer,integer,date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_stay_calendar_availability(uuid,date,integer,integer,date) TO anon,authenticated;
