-- Marketplace workflow validation and atomic, in-app status notifications.
-- Existing signatures and grants preserved. No new scheduled jobs; no historical rows changed.
CREATE OR REPLACE FUNCTION public.create_adventure_offer(p_intent_id uuid, p_message text DEFAULT NULL::text, p_proposed_price numeric DEFAULT NULL::numeric, p_currency text DEFAULT 'RSD'::text, p_package_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_host_id uuid := auth.uid();
    v_intent public.adventure_intents%ROWTYPE;
    v_existing public.adventure_intent_responses%ROWTYPE;
    v_response_id uuid;
    v_host_name text;
    v_message text := NULLIF(TRIM(COALESCE(p_message, '')), '');
    v_currency text := UPPER(
        COALESCE(NULLIF(TRIM(p_currency), ''), 'RSD')
    );
BEGIN
    IF v_host_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.profiles p
        WHERE p.id = v_host_id
          AND p.role::text = 'host'
          AND COALESCE(p.account_status, 'active') = 'active'
    ) THEN
        RAISE EXCEPTION 'Only active hosts can send offers';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=v_host_id AND p.account_status='active' AND p.onboarding_required IS NOT TRUE) THEN
        RAISE EXCEPTION 'Active account required' USING ERRCODE='42501';
    END IF;
    IF upper(coalesce(nullif(btrim(p_currency),''),'RSD')) NOT IN ('RSD','EUR','USD') THEN RAISE EXCEPTION 'Unsupported currency'; END IF;
    IF p_proposed_price IS NOT NULL AND p_proposed_price::text IN ('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'Invalid price'; END IF;
    IF length(coalesce(v_message,''))>2000 THEN RAISE EXCEPTION 'Offer message is too long'; END IF;
    IF p_proposed_price IS NOT NULL
       AND p_proposed_price < 0 THEN
        RAISE EXCEPTION 'Price cannot be negative';
    END IF;

    IF v_message IS NULL
       AND p_proposed_price IS NULL
       AND p_package_id IS NULL THEN
        RAISE EXCEPTION 'Offer must contain a message, price or package';
    END IF;

    SELECT *
    INTO v_intent
    FROM public.adventure_intents
    WHERE id = p_intent_id
    FOR UPDATE;

    IF NOT FOUND OR v_intent.status <> 'open' THEN
        RAISE EXCEPTION 'Demand is not available';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=v_intent.user_id AND p.account_status='active') THEN RAISE EXCEPTION 'Demand owner is unavailable'; END IF;
    IF v_intent.user_id = v_host_id THEN
        RAISE EXCEPTION 'Cannot offer on your own demand';
    END IF;

    IF p_package_id IS NOT NULL AND NOT EXISTS (
        SELECT 1
        FROM public.packages p
        WHERE p.id = p_package_id
          AND p.host_id = v_host_id
          AND p.is_active = true
    ) THEN
        RAISE EXCEPTION 'Invalid package';
    END IF;

    SELECT *
    INTO v_existing
    FROM public.adventure_intent_responses
    WHERE intent_id = p_intent_id
      AND host_id = v_host_id
    FOR UPDATE;

    IF FOUND THEN
        IF v_existing.status NOT IN ('withdrawn', 'rejected') THEN
            RAISE EXCEPTION 'Active offer already exists';
        END IF;

        IF v_existing.status = 'rejected'
           AND v_existing.intent_revision >= v_intent.revision THEN
            RAISE EXCEPTION 'Rejected offer cannot be resent for the same demand revision';
        END IF;

        UPDATE public.adventure_intent_responses
        SET
            message = v_message,
            proposed_price = p_proposed_price,
            currency = v_currency,
            package_id = p_package_id,
            event_id = NULL,
            status = 'pending',
            intent_revision = v_intent.revision,
            accepted_contact_phone = NULL,
            accepted_at = NULL,
            updated_at = NOW()
        WHERE id = v_existing.id
        RETURNING id INTO v_response_id;

    ELSE
        INSERT INTO public.adventure_intent_responses (
            intent_id,
            host_id,
            message,
            proposed_price,
            currency,
            package_id,
            status,
            intent_revision
        )
        VALUES (
            p_intent_id,
            v_host_id,
            v_message,
            p_proposed_price,
            v_currency,
            p_package_id,
            'pending',
            v_intent.revision
        )
        RETURNING id INTO v_response_id;
    END IF;

    SELECT COALESCE(
        NULLIF(TRIM(p.full_name), ''),
        NULLIF(TRIM(p.username), ''),
        'Outdoor domaćin'
    )
    INTO v_host_name
    FROM public.profiles p
    WHERE p.id = v_host_id;

    INSERT INTO public.notifications (
        user_id,
        type,
        title,
        message,
        adventure_intent_id,
        from_user_id,
        is_read
    )
    VALUES (
        v_intent.user_id,
        'adventure_offer',
        'Nova ponuda',
        v_host_name || ' je poslao ponudu za tvoju potražnju.',
        p_intent_id,
        v_host_id,
        false
    );

    RETURN jsonb_build_object(
        'success', true,
        'response_id', v_response_id,
        'intent_id', p_intent_id,
        'status', 'pending',
        'intent_revision', v_intent.revision
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.manage_adventure_offer(p_response_id uuid, p_action text, p_message text DEFAULT NULL::text, p_proposed_price numeric DEFAULT NULL::numeric, p_currency text DEFAULT 'RSD'::text, p_package_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_host_id uuid := auth.uid();
    v_response public.adventure_intent_responses%ROWTYPE;
    v_intent public.adventure_intents%ROWTYPE;
    v_action text := lower(trim(coalesce(p_action, '')));
    v_message text := nullif(trim(coalesce(p_message, '')), '');
    v_currency text := upper(coalesce(nullif(trim(p_currency), ''), 'RSD'));
BEGIN
    IF v_host_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;
    IF v_action NOT IN ('edit', 'withdraw') THEN
        RAISE EXCEPTION 'Invalid action';
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = v_host_id
          AND p.role::text = 'host'
          AND coalesce(p.account_status, 'active') = 'active'
    ) THEN
        RAISE EXCEPTION 'Only active hosts can manage offers';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=v_host_id AND p.account_status='active' AND p.onboarding_required IS NOT TRUE) THEN
        RAISE EXCEPTION 'Active account required' USING ERRCODE='42501';
    END IF;
    -- Lock demand first: same order as create and accept RPCs.
    SELECT ai.* INTO v_intent
    FROM public.adventure_intents ai
    JOIN public.adventure_intent_responses r ON r.intent_id = ai.id
    WHERE r.id = p_response_id
    FOR UPDATE OF ai;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Demand not found';
    END IF;

    SELECT * INTO v_response
    FROM public.adventure_intent_responses
    WHERE id = p_response_id
    FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Offer not found';
    END IF;
    IF v_response.host_id <> v_host_id THEN
        RAISE EXCEPTION 'Not allowed';
    END IF;
    IF v_intent.user_id = v_host_id THEN
        RAISE EXCEPTION 'Cannot manage an offer on your own demand';
    END IF;
    IF v_intent.status <> 'open' THEN
        RAISE EXCEPTION 'Demand is no longer open';
    END IF;
    IF v_response.status <> 'pending' THEN
        RAISE EXCEPTION 'Only pending offers can be modified';
    END IF;
    IF v_response.intent_revision IS DISTINCT FROM v_intent.revision THEN
        RAISE EXCEPTION 'Offer belongs to an older demand revision';
    END IF;

    IF v_action = 'withdraw' THEN
        UPDATE public.adventure_intent_responses
        SET status = 'withdrawn', updated_at = now()
        WHERE id = p_response_id;

        INSERT INTO public.notifications
          (user_id, type, title, message, adventure_intent_id, from_user_id, is_read)
        VALUES
          (v_intent.user_id, 'adventure_offer', 'Ponuda je povučena',
           'Jedan domaćin je povukao svoju ponudu.', v_intent.id, v_host_id, false);

        RETURN jsonb_build_object('success', true, 'response_id', p_response_id,
                                  'status', 'withdrawn');
    END IF;

    IF upper(coalesce(nullif(btrim(p_currency),''),'RSD')) NOT IN ('RSD','EUR','USD') THEN RAISE EXCEPTION 'Unsupported currency'; END IF;
    IF p_proposed_price IS NOT NULL AND p_proposed_price::text IN ('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'Invalid price'; END IF;
    IF length(coalesce(v_message,''))>2000 THEN RAISE EXCEPTION 'Offer message is too long'; END IF;
    IF p_proposed_price IS NOT NULL AND p_proposed_price < 0 THEN
        RAISE EXCEPTION 'Price cannot be negative';
    END IF;
    IF p_package_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.packages p
        WHERE p.id = p_package_id
          AND p.host_id = v_host_id
          AND p.is_active = true
    ) THEN
        RAISE EXCEPTION 'Invalid package';
    END IF;
    IF v_message IS NULL AND p_proposed_price IS NULL AND p_package_id IS NULL THEN
        RAISE EXCEPTION 'Offer must contain a message, price or package';
    END IF;

    UPDATE public.adventure_intent_responses
    SET message = v_message,
        proposed_price = p_proposed_price,
        currency = v_currency,
        package_id = p_package_id,
        event_id = NULL,
        updated_at = now()
    WHERE id = p_response_id;

    INSERT INTO public.notifications
      (user_id, type, title, message, adventure_intent_id, from_user_id, is_read)
    VALUES
      (v_intent.user_id, 'adventure_offer', 'Ponuda je izmenjena',
       'Jedan domaćin je ažurirao svoju ponudu.', v_intent.id, v_host_id, false);

    RETURN jsonb_build_object('success', true, 'response_id', p_response_id,
                              'status', 'pending');
END;
$function$;

CREATE OR REPLACE FUNCTION public.respond_to_adventure_offer(p_response_id uuid, p_action text, p_contact_phone text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_user_id uuid := auth.uid();
    v_action text := LOWER(TRIM(COALESCE(p_action, '')));
    v_intent public.adventure_intents%ROWTYPE;
    v_offer public.adventure_intent_responses%ROWTYPE;
    v_phone text := NULLIF(TRIM(COALESCE(p_contact_phone, '')), '');
BEGIN
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=v_user_id AND p.account_status='active' AND p.onboarding_required IS NOT TRUE) THEN
        RAISE EXCEPTION 'Active account required' USING ERRCODE='42501';
    END IF;
    IF v_action NOT IN ('accept', 'reject') THEN
        RAISE EXCEPTION 'Invalid action';
    END IF;

    -- Prvo zaključavamo potražnju.
    -- Sve Marketplace funkcije treba da koriste isti redosled.
    SELECT ai.*
    INTO v_intent
    FROM public.adventure_intents ai
    JOIN public.adventure_intent_responses r
      ON r.intent_id = ai.id
    WHERE r.id = p_response_id
    FOR UPDATE OF ai;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Offer not found';
    END IF;

    IF v_intent.user_id <> v_user_id THEN
        RAISE EXCEPTION 'Not allowed';
    END IF;

    SELECT *
    INTO v_offer
    FROM public.adventure_intent_responses
    WHERE id = p_response_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Offer not found';
    END IF;

    IF v_intent.status <> 'open' THEN
        RAISE EXCEPTION 'Demand is no longer open';
    END IF;

    IF v_offer.status <> 'pending' THEN
        RAISE EXCEPTION 'Offer is no longer pending';
    END IF;

    IF v_offer.intent_revision <> v_intent.revision THEN
        RAISE EXCEPTION 'Offer belongs to an older demand revision';
    END IF;

    IF v_action = 'accept' THEN
        IF NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=v_offer.host_id AND p.role='host' AND p.account_status='active' AND p.onboarding_required IS NOT TRUE) THEN RAISE EXCEPTION 'Host is no longer available'; END IF;
        IF v_phone IS NULL
           OR LENGTH(v_phone) > 30
           OR v_phone !~ '^[+]?[0-9][0-9 ()-]+$'
           OR length(regexp_replace(v_phone,'[^0-9]','','g')) < 6 THEN
            RAISE EXCEPTION 'Valid contact phone is required';
        END IF;

        UPDATE public.adventure_intent_responses
        SET
            status = 'accepted',
            accepted_contact_phone = v_phone,
            accepted_at = NOW(),
            updated_at = NOW()
        WHERE id = p_response_id;

        WITH replaced AS (
            UPDATE public.adventure_intent_responses
            SET status='rejected',updated_at=now()
            WHERE intent_id=v_intent.id AND id<>p_response_id AND status='pending'
            RETURNING host_id
        )
        INSERT INTO public.notifications(user_id,type,title,message,adventure_intent_id,from_user_id,is_read)
        SELECT host_id,'adventure_offer_rejected','Ponuda nije izabrana','Korisnik je izabrao drugu ponudu. Potražnja je završena.',v_intent.id,NULL,false FROM replaced;

        UPDATE public.adventure_intents
        SET
            status = 'matched',
            updated_at = NOW()
        WHERE id = v_intent.id;

        INSERT INTO public.notifications (
            user_id,
            type,
            title,
            message,
            adventure_intent_id,
            from_user_id,
            is_read
        )
        VALUES (
            v_offer.host_id,
            'adventure_offer_accepted',
            'Tvoja ponuda je prihvaćena',
            'Korisnik je prihvatio tvoju ponudu. Kontakt je dostupan u detaljima.',
            v_intent.id,
            v_user_id,
            false
        );

        RETURN jsonb_build_object(
            'success', true,
            'response_id', p_response_id,
            'intent_id', v_intent.id,
            'host_id', v_offer.host_id,
            'status', 'accepted'
        );
    END IF;

    UPDATE public.adventure_intent_responses
    SET
        status = 'rejected',
        updated_at = NOW()
    WHERE id = p_response_id;

    INSERT INTO public.notifications (
        user_id,
        type,
        title,
        message,
        adventure_intent_id,
        from_user_id,
        is_read
    )
    VALUES (
        v_offer.host_id,
        'adventure_offer_rejected',
        'Ponuda nije prihvaćena',
        'Korisnik je odbio tvoju ponudu.',
        v_intent.id,
        NULL,
        false
    );

    RETURN jsonb_build_object(
        'success', true,
        'response_id', p_response_id,
        'intent_id', v_intent.id,
        'host_id', v_offer.host_id,
        'status', 'rejected'
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.manage_adventure_demand(p_intent_id uuid, p_action text, p_activity text DEFAULT NULL::text, p_location_text text DEFAULT NULL::text, p_start_date date DEFAULT NULL::date, p_end_date date DEFAULT NULL::date, p_people_count integer DEFAULT 1, p_budget_per_person numeric DEFAULT NULL::numeric, p_currency text DEFAULT 'RSD'::text, p_difficulty text DEFAULT NULL::text, p_has_car boolean DEFAULT NULL::boolean, p_notes text DEFAULT NULL::text, p_intent_type text DEFAULT 'adventure'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_user_id uuid := auth.uid();
    v_intent public.adventure_intents%ROWTYPE;
    v_action text := LOWER(TRIM(COALESCE(p_action, '')));
    v_type text := LOWER(TRIM(COALESCE(p_intent_type, 'adventure')));
    v_affected integer := 0;
BEGIN
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=v_user_id AND p.account_status='active' AND p.onboarding_required IS NOT TRUE) THEN
        RAISE EXCEPTION 'Active account required' USING ERRCODE='42501';
    END IF;
    IF v_action NOT IN ('edit', 'close', 'delete') THEN
        RAISE EXCEPTION 'Invalid action';
    END IF;

    SELECT *
    INTO v_intent
    FROM public.adventure_intents
    WHERE id = p_intent_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Demand not found';
    END IF;

    IF v_intent.user_id <> v_user_id THEN
        RAISE EXCEPTION 'Not allowed';
    END IF;

    IF v_intent.status = 'matched' OR EXISTS (
        SELECT 1
        FROM public.adventure_intent_responses r
        WHERE r.intent_id = p_intent_id
          AND r.status = 'accepted'
    ) THEN
        RAISE EXCEPTION 'Matched demand cannot be modified or deleted';
    END IF;

    IF v_action = 'edit' THEN

        IF v_intent.status <> 'open' THEN
            RAISE EXCEPTION 'Only open demands can be edited';
        END IF;

        IF v_type NOT IN ('adventure', 'accommodation', 'service', 'rental', 'mixed') THEN
            RAISE EXCEPTION 'Invalid demand type';
        END IF;

        IF v_type IN ('adventure', 'mixed', 'service', 'rental')
           AND NULLIF(TRIM(COALESCE(p_activity, '')), '') IS NULL THEN
            RAISE EXCEPTION 'Activity is required';
        END IF;

        IF upper(coalesce(nullif(btrim(p_currency),''),'RSD')) NOT IN ('RSD','EUR','USD') THEN RAISE EXCEPTION 'Unsupported currency'; END IF;
        IF p_budget_per_person IS NOT NULL AND p_budget_per_person::text IN ('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'Invalid budget'; END IF;
        IF length(coalesce(p_activity,''))>300 OR length(coalesce(p_location_text,''))>300 OR length(coalesce(p_notes,''))>5000 THEN RAISE EXCEPTION 'Text is too long'; END IF;
        IF p_people_count IS NULL OR p_people_count < 1 OR p_people_count > 1000 THEN
            RAISE EXCEPTION 'Invalid people count';
        END IF;

        IF p_budget_per_person < 0 THEN
            RAISE EXCEPTION 'Budget cannot be negative';
        END IF;

        IF p_start_date IS NOT NULL
           AND p_end_date IS NOT NULL
           AND p_end_date < p_start_date THEN
            RAISE EXCEPTION 'End date cannot precede start date';
        END IF;

        -- Odbijamo ponude koje čekaju odgovor,
        -- jer su kreirane za prethodne uslove.
        WITH changed AS (
            UPDATE public.adventure_intent_responses
            SET status = 'rejected',
                updated_at = NOW()
            WHERE intent_id = p_intent_id
              AND status = 'pending'
            RETURNING host_id
        )
        INSERT INTO public.notifications (
            user_id,
            type,
            title,
            message,
            adventure_intent_id,
            from_user_id,
            is_read
        )
        SELECT
            changed.host_id,
            'adventure_offer_rejected',
            'Potražnja je izmenjena',
            'Korisnik je izmenio uslove potražnje. Prethodna ponuda više nije aktivna.',
            p_intent_id,
            NULL,
            false
        FROM changed;

        GET DIAGNOSTICS v_affected = ROW_COUNT;

        UPDATE public.adventure_intents
        SET
            activity = NULLIF(TRIM(COALESCE(p_activity, '')), ''),
            location_text = NULLIF(TRIM(COALESCE(p_location_text, '')), ''),
            start_date = p_start_date,
            end_date = p_end_date,
            people_count = p_people_count,
            budget_per_person = p_budget_per_person,
            currency = UPPER(COALESCE(NULLIF(TRIM(p_currency), ''), 'RSD')),
            difficulty = NULLIF(TRIM(COALESCE(p_difficulty, '')), ''),
            has_car = p_has_car,
            notes = NULLIF(TRIM(COALESCE(p_notes, '')), ''),
            intent_type = v_type,
            updated_at = NOW()
        WHERE id = p_intent_id;

        RETURN jsonb_build_object(
            'success', true,
            'action', 'edit',
            'intent_id', p_intent_id,
            'offers_invalidated', v_affected
        );

    ELSIF v_action = 'close' THEN

        IF v_intent.status <> 'open' THEN
            RAISE EXCEPTION 'Only open demands can be closed';
        END IF;

        WITH closed AS (
          UPDATE public.adventure_intent_responses SET status='rejected',updated_at=now()
          WHERE intent_id=p_intent_id AND status='pending' RETURNING host_id
        )
        INSERT INTO public.notifications(user_id,type,title,message,adventure_intent_id,from_user_id,is_read)
        SELECT host_id,'adventure_offer_rejected','Potražnja je zatvorena','Korisnik je zatvorio potražnju. Tvoja ponuda više nije aktivna.',p_intent_id,NULL,false FROM closed;

        UPDATE public.adventure_intents
        SET status = 'closed',
            updated_at = NOW()
        WHERE id = p_intent_id;

        RETURN jsonb_build_object(
            'success', true,
            'action', 'close',
            'intent_id', p_intent_id
        );

    ELSE
        -- Brisanje je trajno i uklanja povezane ponude
        -- zbog ON DELETE CASCADE.
        DELETE FROM public.adventure_intents
        WHERE id = p_intent_id;

        RETURN jsonb_build_object(
            'success', true,
            'action', 'delete',
            'intent_id', p_intent_id
        );
    END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION public.create_manual_outdoor_demand(p_intent_type text, p_activity text DEFAULT NULL::text, p_location_text text DEFAULT NULL::text, p_start_date date DEFAULT NULL::date, p_end_date date DEFAULT NULL::date, p_people_count integer DEFAULT 1, p_budget_per_person numeric DEFAULT NULL::numeric, p_currency text DEFAULT 'RSD'::text, p_difficulty text DEFAULT NULL::text, p_has_car boolean DEFAULT NULL::boolean, p_notes text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_user uuid := auth.uid();
  v_type text := lower(btrim(coalesce(p_intent_type,'')));
  v_activity text := nullif(btrim(coalesce(p_activity,'')), '');
  v_location text := nullif(btrim(coalesce(p_location_text,'')), '');
  v_id uuid;
  v_count integer := 0;
  v_title text;
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=v_user AND p.account_status='active' AND p.onboarding_required IS NOT TRUE) THEN
        RAISE EXCEPTION 'Active account required' USING ERRCODE='42501';
    END IF;
  IF upper(coalesce(nullif(btrim(p_currency),''),'RSD')) NOT IN ('RSD','EUR','USD') THEN RAISE EXCEPTION 'Unsupported currency'; END IF;
  IF p_budget_per_person IS NOT NULL AND p_budget_per_person::text IN ('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'Invalid budget'; END IF;
  IF v_type NOT IN ('adventure','accommodation','service','rental','mixed') THEN
    RAISE EXCEPTION 'Invalid demand type';
  END IF;
  IF p_people_count IS NULL OR p_people_count < 1 OR p_people_count > 1000 THEN
    RAISE EXCEPTION 'People count must be between 1 and 1000';
  END IF;
  IF p_budget_per_person < 0 THEN RAISE EXCEPTION 'Budget cannot be negative'; END IF;
  IF p_start_date IS NOT NULL AND p_end_date IS NOT NULL AND p_end_date < p_start_date THEN
    RAISE EXCEPTION 'End date cannot be before start date';
  END IF;
  IF v_type IN ('adventure','mixed','service','rental') AND v_activity IS NULL THEN
    RAISE EXCEPTION 'Description/activity is required';
  END IF;
  IF length(coalesce(p_notes,'')) > 5000 OR length(coalesce(p_activity,'')) > 300
     OR length(coalesce(p_location_text,'')) > 300 THEN
    RAISE EXCEPTION 'Text is too long';
  END IF;

  -- Za postojece kategorije koristimo proverenu funkciju, sa istim obavestenjima.
  IF v_type IN ('adventure','accommodation','mixed') THEN
    RETURN public.create_adventure_intent_and_notify_hosts(
      p_activity, p_location_text, p_start_date, p_end_date,
      p_people_count, p_budget_per_person, p_currency,
      p_difficulty, p_has_car, p_notes, v_type
    );
  END IF;

  INSERT INTO public.adventure_intents
    (user_id,intent_type,activity,location_text,start_date,end_date,
     people_count,budget_per_person,currency,difficulty,has_car,notes,status)
  VALUES
    (v_user,v_type,v_activity,v_location,p_start_date,p_end_date,
     p_people_count,p_budget_per_person,
     upper(coalesce(nullif(btrim(p_currency),''),'RSD')),
     nullif(btrim(coalesce(p_difficulty,'')),''),p_has_car,
     nullif(btrim(coalesce(p_notes,'')),''),'open')
  RETURNING id INTO v_id;

  v_title := CASE v_type
    WHEN 'service' THEN 'Nova potražnja za uslugom'
    ELSE 'Nova potražnja za iznajmljivanjem opreme' END;

  -- Obavestavamo SAMO hostove sa aktivnom ponudom odgovarajuce vrste.
  -- Lokacija se ne koristi kao strogi filter da ne propustimo relevantne hostove.
  WITH eligible AS (
    SELECT DISTINCT p.id
    FROM public.profiles p
    JOIN public.host_offers ho ON ho.host_id = p.id
    WHERE p.role::text = 'host'
      AND coalesce(p.account_status,'active') = 'active'
      AND p.id <> v_user
      AND ho.is_active IS TRUE
      AND ho.offer_type = v_type
    ORDER BY p.id
    LIMIT 30
  ), inserted AS (
    INSERT INTO public.notifications
      (user_id,type,title,message,adventure_intent_id,from_user_id,is_read)
    SELECT e.id,
      CASE v_type WHEN 'service' THEN 'service_demand' ELSE 'rental_demand' END,
      v_title,
      'Traži se: ' || v_activity ||
        CASE WHEN v_location IS NULL THEN '' ELSE ' · ' || v_location END,
      v_id,NULL,FALSE
    FROM eligible e
    RETURNING id
  )
  SELECT count(*)::integer INTO v_count FROM inserted;

  RETURN jsonb_build_object('success',true,'intent_id',v_id,
    'intent_type',v_type,'hosts_notified',v_count);
END;
$function$;

CREATE OR REPLACE FUNCTION public.create_adventure_intent_and_notify_hosts(p_activity text DEFAULT NULL::text, p_location_text text DEFAULT NULL::text, p_start_date date DEFAULT NULL::date, p_end_date date DEFAULT NULL::date, p_people_count integer DEFAULT 1, p_budget_per_person numeric DEFAULT NULL::numeric, p_currency text DEFAULT 'RSD'::text, p_difficulty text DEFAULT NULL::text, p_has_car boolean DEFAULT NULL::boolean, p_notes text DEFAULT NULL::text, p_intent_type text DEFAULT 'adventure'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user_id uuid;
  v_intent_id uuid;

  v_host record;

  v_notified_count integer := 0;
  v_inserted integer := 0;

  v_intent_type text;
  v_location_search text;

  v_message text;
  v_title text;
begin

  /* =========================================================
     AUTH
     ========================================================= */

  v_user_id := auth.uid();

  if v_user_id is null then
    raise exception 'Authentication required';
  end if;


  IF NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=v_user_id AND p.account_status='active' AND p.onboarding_required IS NOT TRUE) THEN
        RAISE EXCEPTION 'Active account required' USING ERRCODE='42501';
    END IF;
  IF upper(coalesce(nullif(btrim(p_currency),''),'RSD')) NOT IN ('RSD','EUR','USD') THEN RAISE EXCEPTION 'Unsupported currency'; END IF;
  IF length(coalesce(p_activity,''))>300 OR length(coalesce(p_location_text,''))>300 OR length(coalesce(p_notes,''))>5000 THEN RAISE EXCEPTION 'Text is too long'; END IF;
  IF p_budget_per_person IS NOT NULL AND p_budget_per_person::text IN ('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'Invalid budget'; END IF;

  /* =========================================================
     NORMALIZACIJA TIPA POTRAŽNJE
     ========================================================= */

  v_intent_type :=
    lower(
      trim(
        coalesce(
          nullif(p_intent_type, ''),
          'adventure'
        )
      )
    );

  if v_intent_type not in (
    'adventure',
    'accommodation',
    'mixed'
  ) then
    raise exception 'Invalid intent type';
  end if;


  /* Avantura i mixed zahtevaju aktivnost */
  if v_intent_type in ('adventure', 'mixed')
     and nullif(trim(coalesce(p_activity, '')), '') is null then
    raise exception 'Activity is required for adventure demand';
  end if;


  /* =========================================================
     VALIDACIJA
     ========================================================= */

  if coalesce(p_people_count, 1) NOT BETWEEN 1 AND 1000 then
    raise exception 'People count must be at least 1';
  end if;


  if p_budget_per_person is not null
     and p_budget_per_person < 0 then
    raise exception 'Budget cannot be negative';
  end if;


  if p_start_date is not null
     and p_end_date is not null
     and p_end_date < p_start_date then
    raise exception 'End date cannot be before start date';
  end if;


  v_location_search :=
    nullif(
      trim(
        replace(
          lower(coalesce(p_location_text, '')),
          ' i okolina',
          ''
        )
      ),
      ''
    );


  /* =========================================================
     KREIRANJE POTRAŽNJE
     ========================================================= */

  insert into public.adventure_intents (
    user_id,
    intent_type,
    activity,
    location_text,
    start_date,
    end_date,
    people_count,
    budget_per_person,
    currency,
    difficulty,
    has_car,
    notes,
    status
  )
  values (
    v_user_id,

    v_intent_type,

    case
      when nullif(trim(coalesce(p_activity, '')), '') is null
        then null
      else trim(p_activity)
    end,

    nullif(
      trim(coalesce(p_location_text, '')),
      ''
    ),

    p_start_date,
    p_end_date,

    coalesce(p_people_count, 1),

    p_budget_per_person,

    upper(
      coalesce(
        nullif(trim(p_currency), ''),
        'RSD'
      )
    ),

    nullif(
      trim(coalesce(p_difficulty, '')),
      ''
    ),

    p_has_car,

    nullif(
      trim(coalesce(p_notes, '')),
      ''
    ),

    'open'
  )
  returning id into v_intent_id;


  /* =========================================================
     NASLOV NOTIFIKACIJE
     ========================================================= */

  v_title :=
    case v_intent_type

      when 'accommodation'
        then 'Nova potražnja za smeštajem'

      when 'mixed'
        then 'Nova outdoor potražnja + smeštaj'

      else
        'Nova outdoor potražnja'

    end;


  /* =========================================================
     TEKST NOTIFIKACIJE
     ========================================================= */

  if v_intent_type = 'accommodation' then

    v_message :=
      coalesce(p_people_count, 1) ||
      case
        when coalesce(p_people_count, 1) = 1
          then ' osoba traži smeštaj'
        else ' osobe traže smeštaj'
      end ||

      case
        when p_location_text is not null
             and trim(p_location_text) <> ''
          then ' · ' || trim(p_location_text)
        else ''
      end ||

      case
        when p_start_date is not null
          then ' · od ' || p_start_date::text
        else ''
      end ||

      case
        when p_end_date is not null
          then ' do ' || p_end_date::text
        else ''
      end ||

      '.';


  elsif v_intent_type = 'mixed' then

    v_message :=
      coalesce(p_people_count, 1) ||
      case
        when coalesce(p_people_count, 1) = 1
          then ' osoba traži '
        else ' osobe traže '
      end ||

      trim(p_activity) ||
      ' + smeštaj' ||

      case
        when p_location_text is not null
             and trim(p_location_text) <> ''
          then ' · ' || trim(p_location_text)
        else ''
      end ||

      case
        when p_budget_per_person is not null
          then
            ' · budžet do ' ||
            trim(
              to_char(
                p_budget_per_person,
                'FM999999990.##'
              )
            ) ||
            ' ' ||
            upper(
              coalesce(
                nullif(trim(p_currency), ''),
                'RSD'
              )
            ) ||
            ' po osobi'
        else ''
      end ||

      '.';


  else

    v_message :=
      coalesce(p_people_count, 1) ||
      case
        when coalesce(p_people_count, 1) = 1
          then ' osoba traži '
        else ' osobe traže '
      end ||

      trim(p_activity) ||

      case
        when p_location_text is not null
             and trim(p_location_text) <> ''
          then ' · ' || trim(p_location_text)
        else ''
      end ||

      case
        when p_budget_per_person is not null
          then
            ' · budžet do ' ||
            trim(
              to_char(
                p_budget_per_person,
                'FM999999990.##'
              )
            ) ||
            ' ' ||
            upper(
              coalesce(
                nullif(trim(p_currency), ''),
                'RSD'
              )
            ) ||
            ' po osobi'
        else ''
      end ||

      '.';

  end if;


  /* =========================================================
     PRONAĐI RELEVANTNE HOSTOVE

     host_purposes:
       adventures
       accommodation
     ========================================================= */

  /* SMART MATCHING: prvo relevantnost, zatim stabilan ID redosled.
     Aktivnost je i dalje obavezan uslov za adventure/mixed.
     Ne pretpostavljamo da je host dostupan za tražene datume. */
  /* SMART NOTIFICATIONS 4.0
     Match by normalized profile OR active event activities.
     Locations from active events and accommodations are signals.
     No guessed proximity, no assumption of date availability.
  */
  for v_host in
    with eligible as (
      select p.id,
        (
          v_intent_type in ('adventure', 'mixed')
          and ('adventures' = any(coalesce(p.host_purposes, '{}'::text[])) OR cardinality(coalesce(p.activities, '{}'::text[])) > 0)
          and (
            exists (
              select 1 from unnest(coalesce(p.activities, '{}'::text[])) a(activity)
              where public.normalize_outdoor_activity(a.activity)
                  = public.normalize_outdoor_activity(p_activity)
            )
            or exists (
              select 1 from public.events e
              where e.host_id = p.id and e.is_active is true
                and exists (
                  select 1 from unnest(coalesce(e.activities, '{}'::text[])) ea(activity)
                  where public.normalize_outdoor_activity(ea.activity::text)
                      = public.normalize_outdoor_activity(p_activity)
                )
            )
          )
        ) as adventure_ok,
        (
          v_intent_type in ('accommodation', 'mixed')
          and 'accommodation' = any(coalesce(p.host_purposes, '{}'::text[]))
          and (
            v_location_search is null
            or strpos(lower(coalesce(p.city, '')), v_location_search) > 0
            or strpos(lower(coalesce(p.country, '')), v_location_search) > 0
            or strpos(lower(coalesce(p.public_location, '')), v_location_search) > 0
            or exists (
              select 1 from public.host_accommodations ac
              where ac.host_id = p.id and ac.is_active is true
                and (
                  strpos(lower(coalesce(ac.location, '')), v_location_search) > 0
                  or strpos(lower(coalesce(ac.title, '')), v_location_search) > 0
                )
            )
          )
        ) as accommodation_ok,
        case when v_location_search is null then 0
          when lower(trim(coalesce(p.city, ''))) = v_location_search then 100
          when lower(trim(coalesce(p.public_location, ''))) = v_location_search then 100
          when exists (
            select 1 from public.events e
            where e.host_id = p.id and e.is_active is true
              and lower(trim(coalesce(e.location, ''))) = v_location_search
          ) then 100
          when exists (
            select 1 from public.host_accommodations ac
            where ac.host_id = p.id and ac.is_active is true
              and lower(trim(coalesce(ac.location, ''))) = v_location_search
          ) then 100
          when strpos(lower(coalesce(p.city, '')), v_location_search) > 0 then 80
          when strpos(lower(coalesce(p.public_location, '')), v_location_search) > 0 then 80
          when exists (
            select 1 from public.events e
            where e.host_id = p.id and e.is_active is true
              and strpos(lower(coalesce(e.location, '')), v_location_search) > 0
          ) then 80
          when exists (
            select 1 from public.host_accommodations ac
            where ac.host_id = p.id and ac.is_active is true
              and strpos(lower(coalesce(ac.location, '')), v_location_search) > 0
          ) then 80
          when exists (
            select 1 from public.host_offers ho
            where ho.host_id = p.id and ho.is_active is true
              and strpos(lower(coalesce(ho.location, '')), v_location_search) > 0
          ) then 60
          when strpos(lower(coalesce(p.country, '')), v_location_search) > 0 then 30
          else 0
        end as location_score
      from public.profiles p
      where p.role = 'host'
        and p.id <> v_user_id
        and coalesce(p.account_status, 'active') = 'active'
    )
    select id from eligible
    where adventure_ok or accommodation_ok
    order by location_score desc, id
    limit 30
  loop


    /* =======================================================
       NOTIFIKACIJA
       ======================================================= */

    insert into public.notifications (
      user_id,
      type,
      title,
      message,
      adventure_intent_id,
      from_user_id,
      is_read
    )
    select
      v_host.id,

      case v_intent_type
        when 'accommodation'
          then 'accommodation_demand'

        when 'mixed'
          then 'mixed_demand'

        else
          'adventure_demand'
      end,

      v_title,
      v_message,
      v_intent_id,
      null,
      false
    where not exists (
      select 1 from public.notifications existing
      where existing.user_id = v_host.id
        and existing.adventure_intent_id = v_intent_id
        and existing.type = case v_intent_type
          when 'accommodation' then 'accommodation_demand'
          when 'mixed' then 'mixed_demand'
          else 'adventure_demand'
        end
    );


    get diagnostics v_inserted = row_count;
    v_notified_count := v_notified_count + v_inserted;

  end loop;


  /* =========================================================
     RESPONSE
     ========================================================= */

  return jsonb_build_object(
    'success', true,
    'intent_id', v_intent_id,
    'intent_type', v_intent_type,
    'hosts_notified', v_notified_count
  );

end;
$function$;

CREATE OR REPLACE FUNCTION marketplace_preview_private.host_detail(p_intent_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_result jsonb; v_requester jsonb; v_notes text;
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=auth.uid() AND p.role='host' AND p.account_status='active' AND p.onboarding_required IS NOT TRUE) THEN
    RAISE EXCEPTION 'Only active hosts can view demand identities' USING ERRCODE='42501';
  END IF;
  v_result := public.get_host_adventure_demand(p_intent_id);
  SELECT jsonb_build_object('full_name',nullif(btrim(p.full_name),''),'avatar_url',p.avatar_url)
  INTO v_requester FROM public.adventure_intents i JOIN public.profiles p ON p.id=i.user_id
  WHERE i.id=p_intent_id AND p.account_status='active' AND p.onboarding_required IS NOT TRUE;
  SELECT CASE
    WHEN i.notes ~* '(@|https?://|www[.]|[0-9]([[:space:]()./+-]*[0-9]){5,})' THEN 'Napomena sadrži moguće privatne kontakt podatke i zato nije prikazana.'
    ELSE left(nullif(btrim(i.notes),''),5000)
  END INTO v_notes
  FROM public.adventure_intents i JOIN public.profiles p ON p.id=i.user_id
  WHERE i.id=p_intent_id AND p.account_status='active' AND p.onboarding_required IS NOT TRUE;
  RETURN v_result || jsonb_build_object('requester',v_requester,'request_notes',v_notes);
END;
$function$;
