ALTER TYPE public.activity_type ADD VALUE IF NOT EXISTS 'archery';
CREATE OR REPLACE FUNCTION public.normalize_outdoor_activity(p_activity text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select case when lower(coalesce(p_activity,'')) ~ '(strelič|strelic|стрелич|archery|bogenschie(ss|ß)en|lukom i strel|luk i strel|lukovi i strel)' then 'archery'
    when lower(coalesce(p_activity,'')) ~ '(snowboard|snoubord|сноуборд)' then 'snowboarding'
    when lower(coalesce(p_activity,'')) ~ '(skij|skiing|скија|(^|[^[:alnum:]])ski([^[:alnum:]]|$)|(^|[^[:alnum:]])sk[ií]s([^[:alnum:]]|$))' then 'skiing'
    else case lower(trim(coalesce(p_activity, '')))

    -- Hiking / planinarenje
    when 'planinarenje' then 'hiking'
    when 'hiking' then 'hiking'
    when 'trekking' then 'hiking'

    -- Camping
    when 'kampovanje' then 'camping'
    when 'camping' then 'camping'

    -- Cycling
    when 'biciklizam' then 'cycling'
    when 'cycling' then 'cycling'
    when 'biking' then 'cycling'
    when 'mtb' then 'cycling'
    when 'mountain biking' then 'cycling'

    -- Climbing
    when 'penjanje' then 'climbing'
    when 'climbing' then 'climbing'
    when 'rock climbing' then 'climbing'

    -- Via ferrata
    when 'via ferrata' then 'via ferrata'
    when 'via-ferrata' then 'via ferrata'

    -- Rafting
    when 'rafting' then 'rafting'

    -- Kayak
    when 'kajak' then 'kayaking'
    when 'kayak' then 'kayaking'
    when 'kayaking' then 'kayaking'

    -- Paragliding
    when 'paraglajding' then 'paragliding'
    when 'paragliding' then 'paragliding'

    -- Skydiving / padobranstvo
    when 'padobranstvo' then 'skydiving'
    when 'skydiving' then 'skydiving'
    when 'sky diving' then 'skydiving'

    -- Skiing
    when 'skijanje' then 'skiing'
    when 'skiing' then 'skiing'

    -- Snowboarding
    when 'snowboarding' then 'snowboarding'
    when 'snoubording' then 'snowboarding'

    -- Horse riding
    when 'jahanje' then 'horse riding'
    when 'horse riding' then 'horse riding'
    when 'horseback riding' then 'horse riding'

    -- Fishing
    when 'ribolov' then 'fishing'
    when 'pecanje' then 'fishing'
    when 'fishing' then 'fishing'

    -- Nature trip
    when 'izlet u prirodi' then 'nature trip'
    when 'nature trip' then 'nature trip'
    when 'outdoor trip' then 'nature trip'

    -- Trail running
    when 'trail running' then 'trail running'
    when 'trail trčanje' then 'trail running'
    when 'trail trcanje' then 'trail running'

    -- Canyoning
    when 'kanjoning' then 'canyoning'
    when 'canyoning' then 'canyoning'

    -- Surfing
    when 'surfing' then 'surfing'
    when 'surfovanje' then 'surfing'

    -- Sailing
    when 'jedrenje' then 'sailing'
    when 'sailing' then 'sailing'

    -- Diving
    when 'ronjenje' then 'diving'
    when 'diving' then 'diving'
    when 'scuba diving' then 'diving'

    -- Other
    when 'ostalo' then 'other'
    when 'other' then 'other'

    else lower(trim(coalesce(p_activity, '')))
  end end;
$function$
;
CREATE OR REPLACE FUNCTION public.marketplace_category_key(kind text, phrase text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
 SELECT CASE WHEN kind='service' THEN CASE
  WHEN public.normalize_outdoor_activity(phrase)='archery' THEN 'archery'
  WHEN public.normalize_outdoor_activity(phrase) IN ('skiing','snowboarding') THEN 'winter'
  WHEN public.marketplace_fold(phrase) ~ '(vodic|guide)' THEN 'guide'
  WHEN public.marketplace_fold(phrase) ~ '(instruktor|instructor|obuka|casov)' THEN 'instruction'
  WHEN public.marketplace_fold(phrase) ~ '(prevoz|transfer|transport)' THEN 'transport'
  WHEN public.marketplace_fold(phrase) ~ '(fotograf|video)' THEN 'photo'
  WHEN public.marketplace_fold(phrase) ~ '(organizacij|team.?building)' THEN 'organization'
  WHEN public.marketplace_fold(phrase) ~ '(servis|podrsk)' THEN 'support'
  ELSE NULL END
 WHEN kind='rental' THEN CASE
  WHEN public.normalize_outdoor_activity(phrase)='archery' THEN 'archery'
  WHEN public.normalize_outdoor_activity(phrase) IN ('skiing','snowboarding') THEN 'winter'
  WHEN public.marketplace_fold(phrase) ~ '(bicikl|e-bike|ebike|mtb|cycling|biking)' THEN 'bike'
  WHEN public.marketplace_fold(phrase) ~ '(kajak|kayak|(^|[^[:alnum:]])sup([^[:alnum:]]|$))' THEN 'kayak'
  WHEN public.marketplace_fold(phrase) ~ '(camac|camc|boat)' THEN 'boat'
  WHEN public.marketplace_fold(phrase) ~ '(quad|kvad|atv)' THEN 'quad'
  WHEN public.marketplace_fold(phrase) ~ '(penjac|penjan|ferrata|climbing)' THEN 'climb'
  WHEN public.marketplace_fold(phrase) ~ '(kamp|sator|camp)' THEN 'camp'
  WHEN public.marketplace_fold(phrase) ~ '(planinar|hiking|trekking)' THEN 'hike'
  ELSE NULL END
 ELSE NULL END;
$function$
;;
