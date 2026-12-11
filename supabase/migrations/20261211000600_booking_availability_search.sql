
-- Reuse the canonical pricing and capacity checks. Public search returns listing-only data.
CREATE OR REPLACE FUNCTION private.preview_search_resource_booking(p_package_id uuid, p_guests integer, p_quantity integer, p_start_local timestamp without time zone, p_end_local timestamp without time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p public.packages%rowtype; a public.host_accommodations%rowtype; u public.accommodation_units%rowtype; o public.host_offers%rowtype; v public.host_offer_variants%rowtype; tz text; s timestamptz; e timestamptz; units numeric; available integer; ci time; co time; nights integer; mins numeric; q jsonb;
begin

select * into p from public.packages where id=p_package_id and is_active and booking_category in ('accommodation','service','rental');
if not found or p.host_id=auth.uid() then raise exception 'Ponuda nije dostupna.'; end if;
if not exists(select 1 from public.profiles where id=p.host_id and role='host' and account_status='active' and onboarding_required is not true) then raise exception 'Domacin nije dostupan.'; end if;
if not private.host_ready_for_bookings(p.host_id) then raise exception 'Domacin mora kompletirati profil i prihvatiti komercijalne uslove.'; end if;
if p_guests is null or p_guests<1 or p_quantity is null or p_quantity<1 then raise exception 'Neispravan broj osoba ili kolicina.'; end if;
if p.booking_category='accommodation' then
select * into a from public.host_accommodations where id=p.accommodation_id and is_active and host_id=p.host_id;
if not found then raise exception 'Ponuda nije dostupna.'; end if;
if p.accommodation_unit_id is not null then select * into u from public.accommodation_units where id=p.accommodation_unit_id and is_active and accommodation_id=a.id and host_id=p.host_id; if not found then raise exception 'Ponuda nije dostupna.'; end if; end if;
tz:=a.booking_timezone; ci:=coalesce(u.check_in_time,a.check_in_time); co:=coalesce(u.check_out_time,a.check_out_time);
s:=(p_start_local::date+ci) at time zone tz; e:=(p_end_local::date+co) at time zone tz;
nights:=p_end_local::date-p_start_local::date;
if nights<coalesce(u.min_nights,a.min_nights) or nights>coalesce(u.max_nights,a.max_nights) or p_guests::bigint>coalesce(u.max_guests,a.max_guests)::bigint*p_quantity then raise exception 'Termin ili broj gostiju ne odgovara pravilima smestaja.'; end if;
else
select * into o from public.host_offers where id=p.offer_id and is_active and host_id=p.host_id; if not found then raise exception 'Ponuda nije dostupna.'; end if;
if p.offer_variant_id is not null then select * into v from public.host_offer_variants where id=p.offer_variant_id and is_active and offer_id=o.id and host_id=p.host_id; if not found then raise exception 'Ponuda nije dostupna.'; end if; end if;
tz:=o.booking_timezone;
s:=p_start_local at time zone tz; e:=p_end_local at time zone tz;
end if;
if p.booking_mode='fixed' then s:=p.start_date;e:=p.end_date; elsif p.booking_mode='on_request' then e:=s+make_interval(mins=>p.duration_minutes); elsif p.booking_mode is distinct from 'flexible' then raise exception 'Nepoznat rezim rezervisanja.'; end if;
if s is null or e is null or not isfinite(s) or not isfinite(e) or e<=s or s<=clock_timestamp() or s<p.start_date or e>p.end_date then raise exception 'Neispravan termin.'; end if;
if p.booking_category in ('service','rental') and o.category='Ski časovi' then
  if not private.ski_booking_allows(coalesce(v.ski_lesson,o.ski_lesson),s,e,tz,p_guests,p_quantity) then raise exception 'Termin ili broj učesnika ne odgovara pravilima ski časova.'; end if;
end if;
if p.booking_category in ('service','rental') then mins:=extract(epoch from e-s)/60;
if mins<coalesce(v.min_booking_minutes,o.min_booking_minutes) or mins>coalesce(v.max_booking_minutes,o.max_booking_minutes) or p_quantity>coalesce(v.max_quantity_per_booking,o.max_quantity_per_booking) or p_guests::bigint>v.max_people::bigint*p_quantity or s<clock_timestamp()+make_interval(mins=>coalesce(v.min_advance_minutes,o.min_advance_minutes,0)) then raise exception 'Termin ili kolicina ne odgovara pravilima ponude.'; end if; end if;
if (p.min_booking_minutes is not null and extract(epoch from e-s)/60<p.min_booking_minutes) or (p.max_booking_minutes is not null and extract(epoch from e-s)/60>p.max_booking_minutes) then raise exception 'Termin ne odgovara pravilima ponude.'; end if;
if p.price is null or p.price<0 or p.price::text in ('NaN','Infinity','-Infinity') or p.currency not in ('EUR','RSD') then raise exception 'Neispravna cena.'; end if;
available:=private.get_available_shared_capacity(p.id,s,e);
if p.booking_category='accommodation' and exists(
 select 1 from public.bookings b join public.packages bp on bp.id=b.package_id
 where bp.booking_category='accommodation' and bp.accommodation_id=p.accommodation_id
 and b.status in ('pending','approved','confirmed') and b.scheduled_start_at<e and b.scheduled_end_at>s
 and ((p.accommodation_unit_id is null and bp.accommodation_unit_id is not null) or (p.accommodation_unit_id is not null and bp.accommodation_unit_id is null))
) then available:=0; end if;
units:=private.calculate_booking_billable_units(p.pricing_unit,s,e,tz);
q:=private.calculate_booking_price_quote(p.id,p.pricing_unit,tz,s,e,p_guests,p_quantity,units);
return jsonb_build_object('available',available,'can_book',available>=p_quantity,'total',(q->>'total')::numeric,'price_breakdown',q,'currency',p.currency,'billable_units',units,'start_at',s,'end_at',e,'timezone',tz);
end; $function$;
REVOKE ALL ON FUNCTION private.preview_search_resource_booking(uuid,integer,integer,timestamp,timestamp) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.preview_resource_booking(p_package_id uuid,p_guests integer,p_quantity integer,p_start_local timestamp,p_end_local timestamp)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Morate biti prijavljeni.'; END IF;
 RETURN private.preview_search_resource_booking(p_package_id,p_guests,p_quantity,p_start_local,p_end_local);
END; $$;

-- Adventure quotes must also respect host calendar blocks, not just reservations.
CREATE OR REPLACE FUNCTION public.get_event_booking_availability(p_event_id bigint, p_start_at timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS TABLE(scheduled_start_at timestamp with time zone, scheduled_end_at timestamp with time zone, available_capacity integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_package record;
    v_start timestamptz;
    v_end timestamptz;
BEGIN

    SELECT d.*
    INTO v_package
    FROM public.get_event_booking_details(
        p_event_id
    ) d;

    IF NOT FOUND THEN
        RETURN;
    END IF;

    IF v_package.booking_enabled IS NOT TRUE THEN
        RETURN;
    END IF;

    IF v_package.booking_mode = 'fixed' THEN

        v_start := v_package.start_date;
        v_end := v_package.end_date;

    ELSIF v_package.booking_mode = 'on_request' THEN

        IF p_start_at IS NULL
           OR v_package.duration_minutes IS NULL
           OR v_package.duration_minutes <= 0
        THEN
            RETURN;
        END IF;

        v_start := p_start_at;

        v_end := v_start + make_interval(
            mins => v_package.duration_minutes
        );

        IF v_package.start_date IS NOT NULL
           AND v_start < v_package.start_date
        THEN
            RETURN;
        END IF;

        IF v_package.end_date IS NOT NULL
           AND v_end > v_package.end_date
        THEN
            RETURN;
        END IF;

    ELSE
        RETURN;
    END IF;

    IF v_start IS NULL
       OR v_end IS NULL
       OR v_start <= now()
       OR v_end <= v_start
    THEN
        RETURN;
    END IF;

    RETURN QUERY
    SELECT
        v_start,
        v_end,
        private.get_available_shared_capacity(
            v_package.package_id,
            v_start,
            v_end
        );

END;
$function$;

CREATE FUNCTION public.search_available_bookings(p_category text,p_destination text,p_start_local timestamp,p_end_local timestamp,p_guests integer,p_quantity integer,p_after uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE r record; a record; q jsonb; result jsonb:='[]'::jsonb; next_id uuid; seen integer:=0; more boolean:=false; s timestamptz; e timestamptz; dest text:=lower(btrim(coalesce(p_destination,'')));
BEGIN
 IF p_category IS NULL OR p_category NOT IN('accommodation','adventure','service','rental') OR p_guests IS NULL OR p_guests NOT BETWEEN 1 AND 100 OR p_quantity IS NULL OR p_quantity NOT BETWEEN 1 AND 100 OR char_length(dest)>120 THEN RAISE EXCEPTION 'Neispravni kriterijumi pretrage.'; END IF;
 IF p_start_local IS NULL OR NOT isfinite(p_start_local) OR p_start_local::date < (now() AT TIME ZONE 'Europe/Belgrade')::date-1 OR p_start_local::date > current_date+730 THEN RAISE EXCEPTION 'Izaberite budući datum u naredne dve godine.'; END IF;
 IF p_category<>'adventure' AND (p_end_local IS NULL OR NOT isfinite(p_end_local) OR p_end_local<=p_start_local OR p_end_local-p_start_local>interval '366 days') THEN RAISE EXCEPTION 'Izaberite validan period do 366 dana.'; END IF;
 IF p_category='accommodation' AND p_end_local::date<=p_start_local::date THEN RAISE EXCEPTION 'Odlazak mora biti nakon dolaska.'; END IF;
 FOR r IN
  SELECT p.*, coalesce(ev.id,ac.id,o.id) resource_id,
   coalesce(ev.title,ac.title,o.title,p.title) resource_title,
   coalesce(ev.location,ac.location,o.location,p.location_text,p.city,'') public_location,
   coalesce(ev.cover_url,ac.cover_url,o.cover_url,p.cover_url,p.image_url) public_image,
   coalesce(ev.country,h.country,'') public_country
  FROM public.packages p JOIN public.profiles h ON h.id=p.host_id AND h.role='host' AND h.account_status='active'
  LEFT JOIN public.events ev ON p.booking_category='adventure' AND ev.id=p.event_id AND ev.host_id=p.host_id
  LEFT JOIN public.host_accommodations ac ON p.booking_category='accommodation' AND ac.id=p.accommodation_id AND ac.host_id=p.host_id
  LEFT JOIN public.accommodation_units au ON au.id=p.accommodation_unit_id AND au.accommodation_id=ac.id AND au.host_id=p.host_id
  LEFT JOIN public.host_offers o ON p.booking_category IN('service','rental') AND o.id=p.offer_id AND o.host_id=p.host_id AND o.offer_type=p.booking_category
  LEFT JOIN public.host_offer_variants ov ON ov.id=p.offer_variant_id AND ov.offer_id=o.id AND ov.host_id=p.host_id
  WHERE p.is_active AND p.booking_category=p_category AND (p_after IS NULL OR p.id>p_after)
   AND p.host_id IS DISTINCT FROM auth.uid()
   AND ((p_category='adventure' AND ev.is_active AND ev.status='active')
    OR (p_category='accommodation' AND ac.is_active AND (p.accommodation_unit_id IS NULL OR au.is_active))
    OR (p_category IN('service','rental') AND o.is_active AND (p.offer_variant_id IS NULL OR ov.is_active)))
   AND (dest='' OR strpos(lower(concat_ws(' ',ev.location,ev.country,ac.location,o.location,p.city,p.country,p.location_text)),dest)>0)
   AND private.host_ready_for_bookings(p.host_id)
  ORDER BY p.id LIMIT 41
 LOOP
  seen:=seen+1;
  IF seen>40 THEN more:=true; EXIT; END IF;
  next_id:=r.id;
  BEGIN
   IF p_category='adventure' THEN
    IF r.booking_mode='fixed' AND (r.start_date AT TIME ZONE r.booking_timezone)::date<>p_start_local::date THEN CONTINUE; END IF;
    SELECT * INTO a FROM public.get_event_booking_availability(r.event_id,p_start_local AT TIME ZONE r.booking_timezone);
    IF NOT FOUND OR a.available_capacity<p_guests THEN CONTINUE; END IF;
    s:=a.scheduled_start_at; e:=a.scheduled_end_at;
    IF r.price IS NULL OR (r.min_booking_minutes IS NOT NULL AND extract(epoch from e-s)/60<r.min_booking_minutes) OR (r.max_booking_minutes IS NOT NULL AND extract(epoch from e-s)/60>r.max_booking_minutes) THEN CONTINUE; END IF;
    q:=jsonb_build_object('total',(private.calculate_booking_price_quote(r.id,'per_person',r.booking_timezone,s,e,p_guests,1,1)->>'total')::numeric,'currency',r.currency,'start_at',s,'end_at',e,'timezone',r.booking_timezone,'available',a.available_capacity,'can_book',true);
   ELSE
    q:=private.preview_search_resource_booking(r.id,p_guests,p_quantity,p_start_local,p_end_local);
    IF NOT coalesce((q->>'can_book')::boolean,false) THEN CONTINUE; END IF;
    s:=(q->>'start_at')::timestamptz; e:=(q->>'end_at')::timestamptz;
    -- Fixed resources must match the requested interval; on-request uses its actual duration.
    IF p_category='accommodation' AND ((s AT TIME ZONE (q->>'timezone'))::date<>p_start_local::date OR (e AT TIME ZONE (q->>'timezone'))::date<>p_end_local::date) THEN CONTINUE; END IF;
    IF p_category IN('service','rental') AND ((s AT TIME ZONE (q->>'timezone'))<>p_start_local OR (e AT TIME ZONE (q->>'timezone'))<>p_end_local) THEN CONTINUE; END IF;
   END IF;
   result:=result||jsonb_build_array(jsonb_build_object('package_id',r.id,'resource_id',r.resource_id,'title',r.resource_title,'package_title',r.title,'category',p_category,'location',r.public_location,'country',r.public_country,'image',r.public_image,'total',(q->>'total')::numeric,'currency',q->>'currency','start_at',s,'end_at',e,'timezone',q->>'timezone','available',(q->>'available')::integer,'guests',p_guests,'quantity',CASE WHEN p_category='adventure' THEN 1 ELSE p_quantity END,'confirmation_mode',coalesce((SELECT confirmation_mode FROM private.host_booking_confirmation_settings WHERE package_id=r.id),'request')));
  EXCEPTION WHEN raise_exception THEN
   -- Existing validation failures (minimum stay, booking window, capacity etc.) exclude a listing.
   CONTINUE;
  END;
 END LOOP;
 RETURN jsonb_build_object('items',result,'next_cursor',CASE WHEN more THEN next_id ELSE NULL END,'scanned',least(seen,40));
END; $$;
REVOKE ALL ON FUNCTION public.search_available_bookings(text,text,timestamp,timestamp,integer,integer,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.search_available_bookings(text,text,timestamp,timestamp,integer,integer,uuid) TO anon,authenticated;
