CREATE OR REPLACE FUNCTION private.ceo_set_monetization(p_enabled boolean, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE old_state boolean;
BEGIN
 IF NOT private.phase1_active_admin() THEN RAISE EXCEPTION 'Nemate administratorsku dozvolu.' USING ERRCODE='42501'; END IF;
 IF p_enabled IS NULL OR length(btrim(coalesce(p_reason,''))) NOT BETWEEN 5 AND 300 THEN RAISE EXCEPTION 'Unesi razlog promene (5–300 znakova).'; END IF;
 SELECT commission_enabled INTO old_state FROM public.platform_monetization WHERE id FOR UPDATE;
 IF old_state IS DISTINCT FROM p_enabled THEN
 UPDATE public.platform_monetization SET commission_enabled=p_enabled,updated_at=now() WHERE id;
 INSERT INTO public.explore_admin_log(admin_id,action,entity_type,entity_id,metadata) VALUES(auth.uid(),'change_monetization','finance','00000000-0000-0000-0000-000000000001',jsonb_build_object('before',old_state,'after',p_enabled,'reason',btrim(p_reason)));
 END IF;
 RETURN private.ceo_monetization_status();
END $function$
;;
