-- MeetOutdoors: security, booking readiness and manual invoicing. No scheduled jobs are changed.
REVOKE SELECT ON TABLE public.bookings FROM PUBLIC, anon, authenticated;
REVOKE SELECT (email, phone) ON public.bookings FROM PUBLIC, anon, authenticated;
GRANT SELECT (id, package_id, user_id, guests, note, status, created_at, updated_at, host_id, approved_at, rejected_at, payment_status, paid_at, cancelled_at, completed_at, host_note, total_amount, currency, first_name, last_name, scheduled_start_at, scheduled_end_at, booking_category, quantity, pricing_unit, unit_price, billable_units) ON public.bookings TO authenticated;
CREATE OR REPLACE FUNCTION private.current_user_can_read_booking(target_user_id uuid,target_host_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=auth.uid() AND p.account_status='active' AND (p.id=target_user_id OR p.id=target_host_id OR p.is_admin IS TRUE))
$$;
-- Contacts stay available through the existing authorized contact RPCs only.
CREATE TABLE private.host_commercial_acceptances (
 host_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
 version text NOT NULL, accepted_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE private.host_billing_details (
 host_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE RESTRICT,
 details jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE private.invoice_issuer_settings (
 currency text PRIMARY KEY CHECK (currency IN ('EUR','RSD')),
 details jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE private.host_commercial_acceptances ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.host_billing_details ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.invoice_issuer_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.host_commercial_acceptances, private.host_billing_details, private.invoice_issuer_settings FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION private.host_ready_for_bookings(p_host uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT private.is_profile_complete(p_host) AND EXISTS (
 SELECT 1 FROM public.profiles p JOIN private.host_commercial_acceptances a ON a.host_id=p.id
 WHERE p.id=p_host AND p.role='host' AND p.account_status='active' AND a.version='2026-12-07-v1')
$$;
REVOKE ALL ON FUNCTION private.host_ready_for_bookings(uuid) FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.get_my_host_booking_setup()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=auth.uid() AND role='host' AND account_status='active') THEN RAISE EXCEPTION 'Nemate dozvolu.'; END IF;
 RETURN jsonb_build_object('profile_complete',private.is_profile_complete(auth.uid()),'commercial_accepted',EXISTS(SELECT 1 FROM private.host_commercial_acceptances WHERE host_id=auth.uid() AND version='2026-12-07-v1'),'can_receive_bookings',private.host_ready_for_bookings(auth.uid()),'billing_details',(SELECT details FROM private.host_billing_details WHERE host_id=auth.uid()),'commercial_version','2026-12-07-v1');
END; $$;
CREATE OR REPLACE FUNCTION public.accept_host_commercial_terms(p_version text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=auth.uid() AND role='host' AND account_status='active') THEN RAISE EXCEPTION 'Nemate dozvolu.'; END IF;
 IF p_version IS DISTINCT FROM '2026-12-07-v1' THEN RAISE EXCEPTION 'Uslovi su promenjeni. Osvezite stranicu.'; END IF;
 INSERT INTO private.host_commercial_acceptances(host_id,version) VALUES(auth.uid(),p_version)
 ON CONFLICT(host_id) DO UPDATE SET version=excluded.version,accepted_at=now() WHERE private.host_commercial_acceptances.version IS DISTINCT FROM excluded.version;
END; $$;
CREATE OR REPLACE FUNCTION private.sanitize_billing_details(p_details jsonb,p_issuer boolean)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE result jsonb; k text; v text;
BEGIN
 IF p_details IS NULL OR jsonb_typeof(p_details)<>'object' THEN RAISE EXCEPTION 'Neispravni podaci.'; END IF;
 result:='{}'::jsonb;
 FOREACH k IN ARRAY ARRAY['legal_name','address','country','tax_id','registration_number','email','bank_name','bank_account','payment_instructions'] LOOP
  v:=nullif(btrim(p_details->>k),'');
  IF char_length(v) > (CASE WHEN k='payment_instructions' THEN 1000 ELSE 300 END) THEN RAISE EXCEPTION 'Podatak je predugacak: %',k; END IF;
  IF v IS NOT NULL AND (p_issuer OR k NOT IN ('bank_name','bank_account','payment_instructions')) THEN result:=result||jsonb_build_object(k,v); END IF;
 END LOOP;
 IF result->>'legal_name' IS NULL OR result->>'address' IS NULL OR result->>'country' IS NULL THEN RAISE EXCEPTION 'Naziv, adresa i drzava su obavezni.'; END IF;
 IF p_issuer AND (result->>'tax_id' IS NULL OR result->>'bank_account' IS NULL OR result->>'bank_name' IS NULL) THEN RAISE EXCEPTION 'Unesite PIB, banku i racun izdavaoca.'; END IF;
 RETURN result;
END; $$;
REVOKE ALL ON FUNCTION private.sanitize_billing_details(jsonb,boolean) FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.save_my_host_billing(p_details jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=auth.uid() AND role='host' AND account_status='active') THEN RAISE EXCEPTION 'Nemate dozvolu.'; END IF;
 INSERT INTO private.host_billing_details(host_id,details) VALUES(auth.uid(),private.sanitize_billing_details(p_details,false))
 ON CONFLICT(host_id) DO UPDATE SET details=excluded.details,updated_at=now();
END; $$;
CREATE OR REPLACE FUNCTION public.admin_get_invoice_issuers()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=auth.uid() AND is_admin AND account_status='active') THEN RAISE EXCEPTION 'Nemate administratorsku dozvolu.'; END IF;
 RETURN coalesce((SELECT jsonb_object_agg(currency,details) FROM private.invoice_issuer_settings),'{}'::jsonb);
END; $$;
CREATE OR REPLACE FUNCTION public.admin_save_invoice_issuer(p_currency text,p_details jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=auth.uid() AND is_admin AND account_status='active') THEN RAISE EXCEPTION 'Nemate administratorsku dozvolu.'; END IF;
 IF p_currency IS NULL OR p_currency NOT IN ('EUR','RSD') THEN RAISE EXCEPTION 'Neispravna valuta.'; END IF;
 INSERT INTO private.invoice_issuer_settings(currency,details) VALUES(p_currency,private.sanitize_billing_details(p_details,true))
 ON CONFLICT(currency) DO UPDATE SET details=excluded.details,updated_at=now();
END; $$;
ALTER TABLE public.host_invoices ADD COLUMN issuer_snapshot jsonb, ADD COLUMN recipient_snapshot jsonb,
 ADD COLUMN void_reason text, ADD COLUMN voided_at timestamptz, ADD COLUMN voided_by uuid,
 ADD COLUMN issued_by uuid, ADD COLUMN item_snapshot jsonb,
 ADD COLUMN supersedes_invoice_id uuid REFERENCES public.host_invoices(id) ON DELETE RESTRICT;
-- Preserve every issued/cancelled invoice and its original items; only one active invoice
-- per host/month/currency and only one active allocation of each commission.
ALTER TABLE public.host_invoices DROP CONSTRAINT host_invoices_host_id_billing_month_currency_key;
CREATE UNIQUE INDEX host_invoices_active_month_key ON public.host_invoices(host_id,billing_month,currency) WHERE status<>'cancelled';
ALTER TABLE public.host_invoice_items ADD COLUMN is_active boolean NOT NULL DEFAULT true;
ALTER TABLE public.host_invoice_items DROP CONSTRAINT host_invoice_items_commission_id_key;
CREATE UNIQUE INDEX host_invoice_items_active_commission_key ON public.host_invoice_items(commission_id) WHERE is_active;
CREATE UNIQUE INDEX host_invoice_items_invoice_commission_key ON public.host_invoice_items(invoice_id,commission_id);
CREATE OR REPLACE FUNCTION private.create_booking(p_package_id uuid, p_first_name text, p_last_name text, p_email text, p_guests integer, p_quantity integer DEFAULT 1, p_start_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_end_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_note text DEFAULT NULL::text)
 RETURNS bookings
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_user_id uuid := auth.uid();
    v_package public.packages%ROWTYPE;
    v_booking public.bookings%ROWTYPE;

    v_first_name text;
    v_last_name text;
    v_email text;
    v_phone text;
    v_note text;

    v_start timestamptz;
    v_end timestamptz;

    v_quantity integer;
    v_required integer;
    v_available integer;

BEGIN

    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Morate biti prijavljeni.';
    END IF;

    IF NOT private.is_profile_complete(v_user_id) THEN
        RAISE EXCEPTION
            'Kompletirajte profil pre rezervacije.';
    END IF;

    v_first_name := btrim(coalesce(p_first_name, ''));
    v_last_name := btrim(coalesce(p_last_name, ''));
    v_email := lower(btrim(coalesce(p_email, '')));
    v_note := nullif(btrim(coalesce(p_note, '')), '');

    IF v_first_name = '' OR v_last_name = '' THEN
        RAISE EXCEPTION 'Unesite ime i prezime.';
    END IF;

    IF v_email = ''
       OR position('@' IN v_email) < 2
    THEN
        RAISE EXCEPTION 'Unesite ispravnu email adresu.';
    END IF;

    SELECT btrim(coalesce(c.phone, ''))
    INTO v_phone
    FROM public.profile_private_contacts c
    WHERE c.profile_id = v_user_id;

    IF coalesce(v_phone, '') = '' THEN
        RAISE EXCEPTION
            'Dodajte broj telefona u svoj profil.';
    END IF;

    IF length(v_first_name) > 100
       OR length(v_last_name) > 100
       OR length(v_email) > 254
       OR length(v_phone) > 50
       OR length(coalesce(v_note, '')) > 2000
    THEN
        RAISE EXCEPTION 'Uneti podaci su predugacki.';
    END IF;

    IF p_guests IS NULL OR p_guests < 1 THEN
        RAISE EXCEPTION 'Neispravan broj osoba.';
    END IF;

    IF p_quantity IS NULL OR p_quantity < 1 THEN
        RAISE EXCEPTION 'Neispravna kolicina.';
    END IF;

    SELECT *
    INTO v_package
    FROM public.packages
    WHERE id = p_package_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Ponuda nije pronadjena.';
    END IF;

    IF v_package.is_active IS NOT TRUE THEN
        RAISE EXCEPTION 'Ponuda nije aktivna.';
    END IF;

    IF v_package.host_id = v_user_id THEN
        RAISE EXCEPTION
            'Ne mozete rezervisati sopstvenu ponudu.';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.profiles p
        WHERE p.id = v_package.host_id
        AND p.role = 'host'
        AND p.account_status = 'active'
        AND p.onboarding_required IS NOT TRUE
    ) THEN
        RAISE EXCEPTION
            'Domacin trenutno nije dostupan.';
    END IF;

    IF NOT private.host_ready_for_bookings(v_package.host_id) THEN
        RAISE EXCEPTION 'Domacin mora kompletirati profil i prihvatiti komercijalne uslove.';
    END IF;
    IF v_package.booking_category='adventure' AND NOT EXISTS (
        SELECT 1 FROM public.events e WHERE e.id=v_package.event_id AND e.host_id=v_package.host_id AND e.is_active AND e.status='active'
    ) THEN RAISE EXCEPTION 'Avantura nije dostupna.'; END IF;
    PERFORM private.lock_booking_resource(p_package_id);

    CASE v_package.booking_mode

        WHEN 'fixed' THEN

            v_start := v_package.start_date;
            v_end := v_package.end_date;

        WHEN 'on_request' THEN

            IF p_start_at IS NULL THEN
                RAISE EXCEPTION
                    'Izaberite datum i vreme.';
            END IF;

            IF v_package.duration_minutes IS NULL
               OR v_package.duration_minutes <= 0
            THEN
                RAISE EXCEPTION
                    'Trajanje ponude nije definisano.';
            END IF;

            v_start := p_start_at;

            v_end := v_start + make_interval(
                mins => v_package.duration_minutes
            );

        WHEN 'flexible' THEN

            v_start := p_start_at;
            v_end := p_end_at;

        ELSE

            RAISE EXCEPTION
                'Nepoznat rezim rezervisanja.';

    END CASE;

    IF v_start IS NULL
       OR v_end IS NULL
       OR NOT isfinite(v_start)
       OR NOT isfinite(v_end)
       OR v_end <= v_start
       OR v_start <= clock_timestamp()
    THEN
        RAISE EXCEPTION
            'Izabrani termin nije validan.';
    END IF;

    IF v_package.start_date IS NOT NULL
       AND v_start < v_package.start_date
    THEN
        RAISE EXCEPTION
            'Termin je van perioda dostupnosti.';
    END IF;

    IF v_package.end_date IS NOT NULL
       AND v_end > v_package.end_date
    THEN
        RAISE EXCEPTION
            'Termin je van perioda dostupnosti.';
    END IF;

    IF v_package.booking_category = 'adventure' THEN

        IF p_quantity <> 1 THEN
            RAISE EXCEPTION
                'Za avanturu se bira broj ucesnika.';
        END IF;

        v_quantity := 1;
        v_required := p_guests;

    ELSIF v_package.booking_category IN (
        'accommodation', 'service', 'rental'
    ) THEN

        v_quantity := p_quantity;
        v_required := p_quantity;

    ELSE

        RAISE EXCEPTION
            'Nepoznata kategorija rezervacije.';

    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.bookings b
        WHERE b.package_id = p_package_id
        AND b.user_id = v_user_id
        AND b.status IN (
            'pending', 'approved', 'confirmed'
        )
        AND b.scheduled_start_at < v_end
        AND b.scheduled_end_at > v_start
    ) THEN
        RAISE EXCEPTION
            'Vec imate rezervaciju ove ponude u tom terminu.';
    END IF;

    v_available :=
        private.get_available_shared_capacity(
            p_package_id,
            v_start,
            v_end
        );

    IF v_required > v_available THEN
        RAISE EXCEPTION
            'Nema dovoljno slobodnog kapaciteta. Dostupno: %',
            v_available;
    END IF;

    INSERT INTO public.bookings (
        package_id,
        host_id,
        user_id,
        first_name,
        last_name,
        email,
        phone,
        guests,
        quantity,
        booking_category,
        note,
        status,
        payment_status,
        total_amount,
        currency,
        scheduled_start_at,
        scheduled_end_at
    )
    VALUES (
        v_package.id,
        v_package.host_id,
        v_user_id,
        v_first_name,
        v_last_name,
        v_email,
        v_phone,
        p_guests,
        v_quantity,
        v_package.booking_category,
        v_note,
        'pending',
        'unpaid',
        0,
        v_package.currency,
        v_start,
        v_end
    )
    RETURNING *
    INTO v_booking;

    RETURN v_booking;

END;
$function$;

CREATE OR REPLACE FUNCTION public.get_event_booking_details(p_event_id bigint)
 RETURNS TABLE(package_id uuid, price numeric, currency text, capacity integer, min_participants integer, booking_mode text, duration_minutes integer, start_date timestamp with time zone, end_date timestamp with time zone, booking_enabled boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$

    SELECT
        p.id,
        p.price::numeric,
        p.currency::text,
        p.capacity::integer,
        p.min_participants,
        p.booking_mode,
        p.duration_minutes,
        p.start_date::timestamptz,
        p.end_date::timestamptz,
        coalesce(
            p.is_active
            AND private.host_ready_for_bookings(p.host_id)
            AND (
                p.end_date IS NULL
                OR p.end_date > now()
            )
            AND (
                p.booking_mode <> 'fixed'
                OR p.start_date > now()
            ),
            false
        )

    FROM public.packages p

    JOIN public.events e
        ON e.id = p.event_id
        AND e.host_id = p.host_id

    JOIN public.profiles h
        ON h.id = p.host_id

    WHERE e.id = p_event_id
    AND e.is_active IS TRUE
    AND e.status = 'active'
    AND h.account_status = 'active'
    AND h.role = 'host';

$function$;

CREATE OR REPLACE FUNCTION public.preview_resource_booking(p_package_id uuid, p_guests integer, p_quantity integer, p_start_local timestamp without time zone, p_end_local timestamp without time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p public.packages%rowtype; a public.host_accommodations%rowtype; u public.accommodation_units%rowtype; o public.host_offers%rowtype; v public.host_offer_variants%rowtype; tz text; s timestamptz; e timestamptz; units numeric; available integer; ci time; co time; nights integer; mins numeric;
begin
if auth.uid() is null then raise exception 'Morate biti prijavljeni.'; end if;
select * into p from public.packages where id=p_package_id and is_active and booking_category in ('accommodation','service','rental');
if not found or p.host_id=auth.uid() then raise exception 'Ponuda nije dostupna.'; end if;
if not exists(select 1 from public.profiles where id=p.host_id and role='host' and account_status='active' and onboarding_required is not true) then raise exception 'Domacin nije dostupan.'; end if;
if not private.host_ready_for_bookings(p.host_id) then raise exception 'Domacin mora kompletirati profil i prihvatiti komercijalne uslove.'; end if;
if p_guests is null or p_guests<1 or p_quantity is null or p_quantity<1 then raise exception 'Neispravan broj osoba ili kolicina.'; end if;
if p.booking_category='accommodation' then
select * into strict a from public.host_accommodations where id=p.accommodation_id;
if p.accommodation_unit_id is not null then select * into strict u from public.accommodation_units where id=p.accommodation_unit_id; end if;
tz:=a.booking_timezone; ci:=coalesce(u.check_in_time,a.check_in_time); co:=coalesce(u.check_out_time,a.check_out_time);
s:=(p_start_local::date+ci) at time zone tz; e:=(p_end_local::date+co) at time zone tz;
nights:=p_end_local::date-p_start_local::date;
if nights<coalesce(u.min_nights,a.min_nights) or nights>coalesce(u.max_nights,a.max_nights) or p_guests::bigint>coalesce(u.max_guests,a.max_guests)::bigint*p_quantity then raise exception 'Termin ili broj gostiju ne odgovara pravilima smestaja.'; end if;
else
select * into strict o from public.host_offers where id=p.offer_id;
if p.offer_variant_id is not null then select * into strict v from public.host_offer_variants where id=p.offer_variant_id; end if;
tz:=o.booking_timezone;
s:=p_start_local at time zone tz; e:=p_end_local at time zone tz;
end if;
if p.booking_mode='fixed' then s:=p.start_date;e:=p.end_date; elsif p.booking_mode='on_request' then e:=s+make_interval(mins=>p.duration_minutes); elsif p.booking_mode is distinct from 'flexible' then raise exception 'Nepoznat rezim rezervisanja.'; end if;
if s is null or e is null or not isfinite(s) or not isfinite(e) or e<=s or s<=clock_timestamp() or s<p.start_date or e>p.end_date then raise exception 'Neispravan termin.'; end if;
if p.booking_category in ('service','rental') then mins:=extract(epoch from e-s)/60;
if mins<coalesce(v.min_booking_minutes,o.min_booking_minutes) or mins>coalesce(v.max_booking_minutes,o.max_booking_minutes) or p_quantity>coalesce(v.max_quantity_per_booking,o.max_quantity_per_booking) or p_guests::bigint>v.max_people::bigint*p_quantity or s<clock_timestamp()+make_interval(mins=>coalesce(v.min_advance_minutes,o.min_advance_minutes,0)) then raise exception 'Termin ili kolicina ne odgovara pravilima ponude.'; end if; end if;
if p.price is null or p.price<0 or p.price::text in ('NaN','Infinity','-Infinity') or p.currency not in ('EUR','RSD') then raise exception 'Neispravna cena.'; end if;
available:=private.get_available_shared_capacity(p.id,s,e);
if p.booking_category='accommodation' and exists(
 select 1 from public.bookings b join public.packages bp on bp.id=b.package_id
 where bp.booking_category='accommodation' and bp.accommodation_id=p.accommodation_id
 and b.status in ('pending','approved','confirmed') and b.scheduled_start_at<e and b.scheduled_end_at>s
 and ((p.accommodation_unit_id is null and bp.accommodation_unit_id is not null) or (p.accommodation_unit_id is not null and bp.accommodation_unit_id is null))
) then available:=0; end if;
units:=private.calculate_booking_billable_units(p.pricing_unit,s,e,tz);
return jsonb_build_object('available',available,'can_book',available>=p_quantity,'total',private.calculate_booking_total(p.pricing_unit,p.price,p_guests,p_quantity,units),'currency',p.currency,'billable_units',units,'start_at',s,'end_at',e,'timezone',tz);
end; $function$;

CREATE OR REPLACE FUNCTION public.generate_monthly_host_invoices(p_month date)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_month date;
    v_start timestamptz;
    v_end timestamptz;
    v_invoice_id uuid;
    v_count integer := 0;
    r record;
BEGIN
    IF p_month IS NULL THEN
        RAISE EXCEPTION 'Obracunski mesec je obavezan.';
    END IF;

    v_month := date_trunc('month', p_month)::date;

    IF v_month >= date_trunc(
        'month',
        now() AT TIME ZONE 'Europe/Belgrade'
    )::date THEN
        RAISE EXCEPTION
        'Obracun je moguc samo za zavrsene mesece.';
    END IF;

    v_start := v_month::timestamp
        AT TIME ZONE 'Europe/Belgrade';

    v_end := (v_month + interval '1 month')::timestamp
        AT TIME ZONE 'Europe/Belgrade';

    PERFORM pg_catalog.pg_advisory_xact_lock(
        pg_catalog.hashtextextended(
            'monthly_invoice:' || v_month::text, 0
        )
    );

    FOR r IN
        SELECT
            host_id,
            currency
        FROM public.booking_commissions
        WHERE completed_at >= v_start
        AND completed_at < v_end
        GROUP BY host_id, currency
        HAVING SUM(commission_amount)>0
        ORDER BY host_id, currency
    LOOP
        INSERT INTO public.host_invoices (
            host_id,
            billing_month,
            currency
        )
        VALUES (
            r.host_id,
            v_month,
            r.currency
        )
        ON CONFLICT (
            host_id, billing_month, currency
        ) WHERE status <> 'cancelled' DO NOTHING;

        SELECT id
        INTO v_invoice_id
        FROM public.host_invoices
        WHERE host_id = r.host_id
        AND billing_month = v_month
        AND currency = r.currency
        AND status = 'draft'
        FOR UPDATE;

        IF NOT FOUND THEN
            CONTINUE;
        END IF;

        INSERT INTO public.host_invoice_items (
            invoice_id,
            commission_id
        )
        SELECT
            v_invoice_id,
            c.id
        FROM public.booking_commissions c
        WHERE c.host_id = r.host_id
        AND c.currency = r.currency
        AND c.completed_at >= v_start
        AND c.completed_at < v_end
        ON CONFLICT (commission_id) WHERE is_active DO NOTHING;

        UPDATE public.host_invoices i
        SET
            total_booking_amount = s.turnover,
            total_commission = s.commission,
            completed_bookings = s.bookings,
            free_bookings = s.free_bookings
        FROM (
            SELECT
                COALESCE(SUM(c.booking_amount), 0)
                    AS turnover,
                COALESCE(SUM(c.commission_amount), 0)
                    AS commission,
                COUNT(*)::integer AS bookings,
                COUNT(*) FILTER (
                    WHERE c.is_free_booking
                )::integer AS free_bookings
            FROM public.host_invoice_items ii
            JOIN public.booking_commissions c
                ON c.id = ii.commission_id
            WHERE ii.invoice_id = v_invoice_id AND ii.is_active
        ) s
        WHERE i.id = v_invoice_id
        AND i.status = 'draft';

        v_count := v_count + 1;
    END LOOP;

    RETURN v_count;
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_issue_host_invoice(p_invoice_id uuid, p_invoice_number text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_invoice public.host_invoices%ROWTYPE;
    v_due_date date;
    v_issuer jsonb;
    v_recipient jsonb;
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM public.profiles
        WHERE id = auth.uid()
        AND is_admin = true
        AND account_status = 'active'
    ) THEN
        RAISE EXCEPTION
        'Nemate administratorsku dozvolu.';
    END IF;

    IF NULLIF(trim(p_invoice_number), '') IS NULL THEN
        RAISE EXCEPTION 'Broj racuna je obavezan.';
    END IF;

    SELECT *
    INTO v_invoice
    FROM public.host_invoices
    WHERE id = p_invoice_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Racun nije pronadjen.';
    END IF;

    IF v_invoice.status <> 'draft' THEN
        RAISE EXCEPTION 'Racun vise nije u nacrtu.';
    END IF;

    IF v_invoice.total_commission <= 0 THEN
        RAISE EXCEPTION 'Obracun nema iznos za naplatu.';
    END IF;

    SELECT details INTO v_issuer FROM private.invoice_issuer_settings WHERE currency=v_invoice.currency;
    SELECT details INTO v_recipient FROM private.host_billing_details WHERE host_id=v_invoice.host_id;
    IF v_issuer IS NULL THEN RAISE EXCEPTION 'Prvo unesite podatke izdavaoca za valutu racuna.'; END IF;
    IF v_recipient IS NULL THEN RAISE EXCEPTION 'Domacin mora uneti podatke za fakturisanje.'; END IF;
    v_due_date :=
        (now() AT TIME ZONE 'Europe/Belgrade')::date + 15;

    UPDATE public.host_invoices
    SET
        invoice_number = trim(p_invoice_number),
        status = 'issued',
        issued_at = now(),
        due_date = v_due_date,
        issuer_snapshot = v_issuer,
        recipient_snapshot = v_recipient,
        issued_by = auth.uid(),
        item_snapshot = (SELECT coalesce(jsonb_agg(jsonb_build_object('booking_number',c.booking_number,'completed_at',c.completed_at,'booking_amount',c.booking_amount,'commission_rate',c.commission_rate,'commission_amount',c.commission_amount,'booking_category',b.booking_category,'title',p.title) ORDER BY c.booking_number),'[]'::jsonb) FROM public.host_invoice_items x JOIN public.booking_commissions c ON c.id=x.commission_id LEFT JOIN public.bookings b ON b.id=c.booking_id LEFT JOIN public.packages p ON p.id=b.package_id WHERE x.invoice_id=v_invoice.id AND x.is_active)
    WHERE id = p_invoice_id;

    INSERT INTO public.notifications (
        user_id,
        type,
        title,
        message,
        is_read
    )
    VALUES (
        v_invoice.host_id,
        'invoice_issued',
        'Novi mesecni racun',
        format(
            'Vas racun %s iznosi %s %s. Rok za uplatu: %s.',
            trim(p_invoice_number),
            v_invoice.total_commission,
            v_invoice.currency,
            to_char(v_due_date, 'DD.MM.YYYY.')
        ),
        false
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_my_host_finances()
 RETURNS TABLE(currency text, completed_bookings bigint, free_bookings bigint, remaining_free_bookings bigint, total_booking_amount numeric, total_commission numeric, unbilled_commission numeric, total_paid numeric, outstanding_amount numeric, overdue_amount numeric)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_host_id uuid := auth.uid();
BEGIN
    IF v_host_id IS NULL OR NOT EXISTS (
        SELECT 1
        FROM public.profiles p
        WHERE p.id = v_host_id
        AND p.role = 'host'
        AND p.account_status = 'active'
    ) THEN
        RAISE EXCEPTION 'Nemate dozvolu za pristup.';
    END IF;

    RETURN QUERY
    WITH currencies AS (
        SELECT c.currency
        FROM public.booking_commissions c
        WHERE c.host_id = v_host_id

        UNION

        SELECT i.currency
        FROM public.host_invoices i
        WHERE i.host_id = v_host_id
    ),
    commissions AS (
        SELECT
            c.currency,
            COUNT(*) AS bookings,
            COUNT(*) FILTER (
                WHERE c.is_free_booking
            ) AS free_count,
            SUM(c.booking_amount) AS turnover,
            SUM(c.commission_amount) AS commission,
            SUM(c.commission_amount) FILTER (
                WHERE NOT EXISTS (
                    SELECT 1
                    FROM public.host_invoice_items ii
                    JOIN public.host_invoices i
                        ON i.id = ii.invoice_id
                    WHERE ii.commission_id = c.id AND ii.is_active
                    AND i.status IN (
                        'issued', 'overdue', 'paid'
                    )
                )
            ) AS unbilled
        FROM public.booking_commissions c
        WHERE c.host_id = v_host_id
        GROUP BY c.currency
    ),
    invoices AS (
        SELECT
            i.currency,
            SUM(COALESCE(pay.amount, 0)) AS paid,
            SUM(
                GREATEST(
                    i.total_commission
                    - COALESCE(pay.amount, 0), 0
                )
            ) FILTER (
                WHERE i.status IN ('issued', 'overdue')
            ) AS outstanding,
            SUM(
                GREATEST(
                    i.total_commission
                    - COALESCE(pay.amount, 0), 0
                )
            ) FILTER (
                WHERE i.status IN ('issued', 'overdue')
                AND i.due_date <
                    (now() AT TIME ZONE
                    'Europe/Belgrade')::date
            ) AS overdue
        FROM public.host_invoices i
        LEFT JOIN LATERAL (
            SELECT SUM(hp.amount) AS amount
            FROM public.host_invoice_payments hp
            WHERE hp.invoice_id = i.id
        ) pay ON true
        WHERE i.host_id = v_host_id
        AND i.status IN ('issued', 'overdue', 'paid')
        GROUP BY i.currency
    )
    SELECT
        cur.currency,
        COALESCE(c.bookings, 0),
        COALESCE(c.free_count, 0),
        GREATEST(
            3::bigint - (
                SELECT COUNT(*)
                FROM public.booking_commissions bc
                WHERE bc.host_id = v_host_id
                AND bc.is_free_booking
            ),
            0::bigint
        ),
        COALESCE(c.turnover, 0),
        COALESCE(c.commission, 0),
        COALESCE(c.unbilled, 0),
        COALESCE(i.paid, 0),
        COALESCE(i.outstanding, 0),
        COALESCE(i.overdue, 0)
    FROM currencies cur
    LEFT JOIN commissions c
        ON c.currency = cur.currency
    LEFT JOIN invoices i
        ON i.currency = cur.currency
    ORDER BY cur.currency;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_resource_booking_packages(p_category text,p_resource_id bigint)
RETURNS TABLE(id uuid,title text,price numeric,currency text,pricing_unit text,booking_mode text,capacity integer,start_date timestamptz,end_date timestamptz,booking_timezone text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
SELECT p.id,p.title,p.price,p.currency,p.pricing_unit,p.booking_mode,p.capacity,p.start_date,p.end_date,p.booking_timezone
FROM public.packages p WHERE p.is_active AND p.booking_category=p_category
 AND p_category IN ('accommodation','service','rental') AND private.host_ready_for_bookings(p.host_id)
 AND CASE WHEN p_category='accommodation' THEN p.accommodation_id=p_resource_id ELSE p.offer_id=p_resource_id END
 AND (p.end_date IS NULL OR p.end_date>now()) ORDER BY p.title,p.id
$$;
CREATE OR REPLACE FUNCTION public.get_invoice_document(p_invoice_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE i public.host_invoices%ROWTYPE; is_admin boolean; pay numeric;
BEGIN
 SELECT p.is_admin INTO is_admin FROM public.profiles p WHERE p.id=auth.uid() AND p.account_status='active';
 IF NOT FOUND THEN RAISE EXCEPTION 'Nemate dozvolu.'; END IF;
 SELECT * INTO i FROM public.host_invoices WHERE id=p_invoice_id;
 IF NOT FOUND OR (is_admin IS NOT TRUE AND (i.host_id<>auth.uid() OR i.status='draft')) THEN RAISE EXCEPTION 'Racun nije dostupan.'; END IF;
 SELECT coalesce(sum(amount),0) INTO pay FROM public.host_invoice_payments WHERE invoice_id=i.id;
 RETURN to_jsonb(i)||jsonb_build_object('paid_amount',pay,'remaining_amount',CASE WHEN i.status='cancelled' THEN 0 ELSE greatest(i.total_commission-pay,0) END,
 'items',coalesce(i.item_snapshot,(SELECT jsonb_agg(jsonb_build_object('booking_number',c.booking_number,'completed_at',c.completed_at,'booking_amount',c.booking_amount,'commission_rate',c.commission_rate,'commission_amount',c.commission_amount,'booking_category',b.booking_category,'title',p.title) ORDER BY c.booking_number) FROM public.host_invoice_items x JOIN public.booking_commissions c ON c.id=x.commission_id LEFT JOIN public.bookings b ON b.id=c.booking_id LEFT JOIN public.packages p ON p.id=b.package_id WHERE x.invoice_id=i.id),'[]'::jsonb),
 'payments',coalesce((SELECT jsonb_agg(jsonb_build_object('amount',x.amount,'paid_at',x.paid_at,'reference',x.payment_reference) ORDER BY x.paid_at) FROM public.host_invoice_payments x WHERE x.invoice_id=i.id),'[]'::jsonb));
END; $$;
CREATE OR REPLACE FUNCTION public.admin_void_host_invoice(p_invoice_id uuid,p_reason text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE i public.host_invoices%ROWTYPE; new_id uuid; reason text:=nullif(btrim(p_reason),'');
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=auth.uid() AND is_admin AND account_status='active') THEN RAISE EXCEPTION 'Nemate administratorsku dozvolu.'; END IF;
 IF reason IS NULL OR char_length(reason) NOT BETWEEN 10 AND 2000 THEN RAISE EXCEPTION 'Unesite obrazlozenje od 10 do 2000 znakova.'; END IF;
 SELECT * INTO i FROM public.host_invoices WHERE id=p_invoice_id FOR UPDATE;
 IF NOT FOUND OR i.status NOT IN ('issued','overdue') THEN RAISE EXCEPTION 'Samo izdat ili dospeo racun se moze stornirati.'; END IF;
 IF EXISTS(SELECT 1 FROM public.host_invoice_payments WHERE invoice_id=i.id) THEN RAISE EXCEPTION 'Racun sa uplatom zahteva racunovodstvenu korekciju.'; END IF;
 UPDATE public.host_invoices SET status='cancelled',void_reason=reason,voided_at=now(),voided_by=auth.uid() WHERE id=i.id;
 UPDATE public.host_invoice_items SET is_active=false WHERE invoice_id=i.id;
 INSERT INTO public.host_invoices(host_id,billing_month,currency,total_booking_amount,total_commission,completed_bookings,free_bookings,supersedes_invoice_id)
 VALUES(i.host_id,i.billing_month,i.currency,i.total_booking_amount,i.total_commission,i.completed_bookings,i.free_bookings,i.id) RETURNING id INTO new_id;
 INSERT INTO public.host_invoice_items(invoice_id,commission_id) SELECT new_id,commission_id FROM public.host_invoice_items WHERE invoice_id=i.id;
 INSERT INTO public.notifications(user_id,type,title,message,is_read) VALUES(i.host_id,'invoice_cancelled','Obracun je storniran',format('Obracun %s je storniran. Novi obracun ce biti izdat nakon provere.',i.invoice_number),false);
 RETURN new_id;
END; $$;
-- Limit new API functions to intended clients.
REVOKE ALL ON FUNCTION public.get_my_host_booking_setup(),public.accept_host_commercial_terms(text),public.save_my_host_billing(jsonb),public.admin_get_invoice_issuers(),public.admin_save_invoice_issuer(text,jsonb),public.get_invoice_document(uuid),public.admin_void_host_invoice(uuid,text),public.get_resource_booking_packages(text,bigint) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.get_my_host_booking_setup(),public.accept_host_commercial_terms(text),public.save_my_host_billing(jsonb),public.admin_get_invoice_issuers(),public.admin_save_invoice_issuer(text,jsonb),public.get_invoice_document(uuid),public.admin_void_host_invoice(uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_resource_booking_packages(text,bigint) TO anon,authenticated;

CREATE OR REPLACE FUNCTION public.admin_get_host_invoices()
 RETURNS TABLE(invoice_id uuid, host_id uuid, host_name text, username text, billing_month date, invoice_number text, currency text, total_booking_amount numeric, total_commission numeric, completed_bookings integer, free_bookings integer, paid_amount numeric, remaining_amount numeric, status text, issued_at timestamp with time zone, due_date date, paid_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM public.profiles p
        WHERE p.id = auth.uid()
        AND p.is_admin = true
        AND p.account_status = 'active'
    ) THEN
        RAISE EXCEPTION
        'Nemate administratorsku dozvolu.';
    END IF;

    RETURN QUERY
    SELECT
        i.id,
        i.host_id,
        p.full_name::text,
        p.username::text,
        i.billing_month,
        i.invoice_number,
        i.currency,
        i.total_booking_amount,
        i.total_commission,
        i.completed_bookings,
        i.free_bookings,
        COALESCE(pay.total_paid, 0),
        CASE WHEN i.status='cancelled' THEN 0 ELSE GREATEST(i.total_commission-COALESCE(pay.total_paid,0),0) END,
        i.status,
        i.issued_at,
        i.due_date,
        i.paid_at
    FROM public.host_invoices i
    LEFT JOIN public.profiles p
        ON p.id = i.host_id
    LEFT JOIN LATERAL (
        SELECT SUM(hp.amount) AS total_paid
        FROM public.host_invoice_payments hp
        WHERE hp.invoice_id = i.id
    ) pay ON true
    ORDER BY i.billing_month DESC, i.created_at DESC;
END;
$function$;

