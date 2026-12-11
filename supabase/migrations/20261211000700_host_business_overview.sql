
-- Business analytics: owner-scoped, read-only. Amounts are booking values, not cash receipts.
CREATE FUNCTION public.get_my_booking_business_overview(p_from date,p_to date)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE u uuid:=private.require_calendar_host(); s timestamptz; e timestamptz; n timestamptz:=now(); result jsonb;
BEGIN
 IF p_from IS NULL OR p_to IS NULL OR NOT isfinite(p_from) OR NOT isfinite(p_to) OR p_to<=p_from OR p_to-p_from>366 THEN RAISE EXCEPTION 'Izaberite period od 1 do 366 dana.'; END IF;
 s:=p_from::timestamp AT TIME ZONE 'Europe/Belgrade'; e:=p_to::timestamp AT TIME ZONE 'Europe/Belgrade';
 WITH period AS MATERIALIZED (
 SELECT b.* FROM public.bookings b WHERE b.host_id=u AND b.scheduled_start_at>=s AND b.scheduled_start_at<e
 ), per_offer AS (
 SELECT b.package_id,p.title,b.booking_category,b.currency,count(*) AS bookings,
 count(*) FILTER(WHERE b.status IN('approved','confirmed')) AS confirmed,
 count(*) FILTER(WHERE b.status='completed') AS completed,
 count(*) FILTER(WHERE b.status='cancelled') AS cancelled,
 coalesce(sum(b.total_amount) FILTER(WHERE b.status='completed'),0) AS completed_value,
 coalesce(sum(b.total_amount) FILTER(WHERE b.status IN('approved','confirmed')),0) AS confirmed_value
 FROM period b LEFT JOIN public.packages p ON p.id=b.package_id AND p.host_id=u
 GROUP BY b.package_id,p.title,b.booking_category,b.currency
 ), totals AS (
 SELECT currency,coalesce(sum(total_amount) FILTER(WHERE status='completed'),0) AS completed_value,
 coalesce(sum(total_amount) FILTER(WHERE status IN('approved','confirmed')),0) AS confirmed_value,
 coalesce(sum(total_amount) FILTER(WHERE status='pending'),0) AS pending_value,
 coalesce(sum(total_amount) FILTER(WHERE status='cancelled'),0) AS cancelled_value
 FROM period GROUP BY currency
 ), daily AS (
 SELECT d::date AS day, count(b.id) AS bookings,count(b.id) FILTER(WHERE b.status='completed') AS completed,
 count(b.id) FILTER(WHERE b.status='cancelled') AS cancelled
 FROM generate_series(p_from::timestamp,(p_to-1)::timestamp,interval '1 day') d
 LEFT JOIN period b ON (b.scheduled_start_at AT TIME ZONE 'Europe/Belgrade')::date=d::date GROUP BY d
 ), stay_inventory AS (
 SELECT p.id,p.title,p.accommodation_id,p.accommodation_unit_id,p.booking_timezone,
 coalesce(au.booking_capacity,ac.booking_capacity) AS capacity
 FROM public.packages p JOIN public.host_accommodations ac ON ac.id=p.accommodation_id AND ac.host_id=u AND ac.is_active
 LEFT JOIN public.accommodation_units au ON au.id=p.accommodation_unit_id AND au.host_id=u AND au.accommodation_id=ac.id
 WHERE p.host_id=u AND p.is_active AND p.booking_category='accommodation'
 AND (p.accommodation_unit_id IS NULL OR au.is_active)
 ), stay_stats AS (
 SELECT i.id,i.title,i.capacity,
 coalesce((SELECT sum(greatest(0,least((b.scheduled_end_at AT TIME ZONE i.booking_timezone)::date,p_to)-greatest((b.scheduled_start_at AT TIME ZONE i.booking_timezone)::date,p_from))*b.quantity::bigint)
 FROM public.bookings b WHERE b.host_id=u AND b.package_id=i.id AND b.status IN('approved','confirmed','completed') AND b.scheduled_start_at<e+interval '1 day' AND b.scheduled_end_at>s-interval '1 day'),0) AS booked_nights,
 EXISTS(SELECT 1 FROM stay_inventory j WHERE j.accommodation_id=i.accommodation_id AND j.id<>i.id AND (j.accommodation_unit_id IS NULL OR i.accommodation_unit_id IS NULL)) AS mixed_inventory
 FROM stay_inventory i
 )
 SELECT jsonb_build_object(
 'period',jsonb_build_object('from',p_from,'to_exclusive',p_to,'timezone','Europe/Belgrade'),
 'counts',(SELECT jsonb_build_object('total',count(*),'pending',count(*) FILTER(WHERE status='pending'),'confirmed',count(*) FILTER(WHERE status IN('approved','confirmed')),'completed',count(*) FILTER(WHERE status='completed'),'cancelled',count(*) FILTER(WHERE status='cancelled'),'rejected',count(*) FILTER(WHERE status='rejected'),'expired',count(*) FILTER(WHERE status='expired'),'not_completed',count(*) FILTER(WHERE status='not_completed'),'guests',coalesce(sum(guests) FILTER(WHERE status IN('approved','confirmed','completed')),0)) FROM period),
 'currencies',coalesce((SELECT jsonb_agg(to_jsonb(t) ORDER BY currency) FROM totals t),'[]'::jsonb),
 'offers',coalesce((SELECT jsonb_agg(to_jsonb(o) ORDER BY bookings DESC,package_id,currency) FROM per_offer o),'[]'::jsonb),
 'daily',coalesce((SELECT jsonb_agg(to_jsonb(d) ORDER BY day) FROM daily d),'[]'::jsonb),
 'occupancy',coalesce((SELECT jsonb_agg(jsonb_build_object('package_id',i.id,'title',i.title,'booked_nights',i.booked_nights,'capacity_nights',CASE WHEN i.mixed_inventory OR i.capacity<=0 THEN NULL ELSE i.capacity::bigint*(p_to-p_from) END,'estimated_percent',CASE WHEN i.mixed_inventory OR i.capacity<=0 THEN NULL ELSE round(100.0*i.booked_nights/(i.capacity::bigint*(p_to-p_from)),1) END) ORDER BY i.title,i.id) FROM stay_stats i),'[]'::jsonb),
 'upcoming',coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.starts_at,x.id) FROM (
 SELECT b.id,p.title,b.booking_category,b.status,b.scheduled_start_at AS starts_at,b.scheduled_end_at AS ends_at,b.guests,b.quantity,b.total_amount,b.currency
 FROM public.bookings b LEFT JOIN public.packages p ON p.id=b.package_id AND p.host_id=u
 WHERE b.host_id=u AND b.status IN('approved','confirmed','pending') AND b.scheduled_start_at>=n AND b.scheduled_start_at<n+interval '14 days' ORDER BY b.scheduled_start_at,b.id LIMIT 50
 ) x),'[]'::jsonb),
 'pending_now',(SELECT count(*) FROM public.bookings b WHERE b.host_id=u AND b.status='pending' AND coalesce(b.response_deadline_at,b.scheduled_start_at)>n),
 'late_cancellations',(SELECT count(*) FROM period WHERE cancellation_classification='late_notice'),
 'weather_cancellations',(SELECT count(*) FROM period WHERE cancellation_classification='weather_or_safety')
 ) INTO result;
 RETURN result;
END; $$;
REVOKE ALL ON FUNCTION public.get_my_booking_business_overview(date,date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_booking_business_overview(date,date) TO authenticated;

-- Stable keyset paging, no guest contact data or free-text cancellation notes.
CREATE FUNCTION public.export_my_booking_business_rows(p_from date,p_to date,p_after uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE u uuid:=private.require_calendar_host(); result jsonb;
BEGIN
 IF p_from IS NULL OR p_to IS NULL OR NOT isfinite(p_from) OR NOT isfinite(p_to) OR p_to<=p_from OR p_to-p_from>366 THEN RAISE EXCEPTION 'Izaberite period od 1 do 366 dana.'; END IF;
 WITH candidates AS MATERIALIZED (
 SELECT b.id,p.title,b.booking_category,b.status,b.created_at,b.scheduled_start_at,b.scheduled_end_at,b.guests,b.quantity,b.total_amount,b.currency,b.confirmation_mode,b.cancellation_classification,b.cancellation_actor,b.cancellation_reason_code
 FROM public.bookings b LEFT JOIN public.packages p ON p.id=b.package_id AND p.host_id=u
 WHERE b.host_id=u AND b.scheduled_start_at>=p_from::timestamp AT TIME ZONE 'Europe/Belgrade'
 AND b.scheduled_start_at<p_to::timestamp AT TIME ZONE 'Europe/Belgrade' AND (p_after IS NULL OR b.id>p_after) ORDER BY b.id LIMIT 501
 ), page AS (SELECT * FROM candidates ORDER BY id LIMIT 500)
 SELECT jsonb_build_object('items',coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY id) FROM page x),'[]'::jsonb),'next_cursor',CASE WHEN (SELECT count(*) FROM candidates)>500 THEN (SELECT id FROM page ORDER BY id DESC LIMIT 1) ELSE NULL END) INTO result;
 RETURN result;
END; $$;
REVOKE ALL ON FUNCTION public.export_my_booking_business_rows(date,date,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.export_my_booking_business_rows(date,date,uuid) TO authenticated;
