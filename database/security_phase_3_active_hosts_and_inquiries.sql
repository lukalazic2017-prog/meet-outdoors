-- Security phase 3: enforce catalogue visibility and active host privileges at the database boundary.
-- No booking, commission, invoicing or user-data mutations.
-- Retain owner archive access and current admin access; public offerings require an active, onboarded host.

CREATE OR REPLACE FUNCTION private.current_user_is_host()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $$ SELECT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = (SELECT auth.uid()) AND p.role = 'host' AND p.account_status = 'active' AND p.onboarding_required IS NOT TRUE) $$;

CREATE OR REPLACE FUNCTION public.current_user_is_host()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $$ SELECT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = (SELECT auth.uid()) AND p.role = 'host' AND p.account_status = 'active' AND p.onboarding_required IS NOT TRUE) $$;

ALTER POLICY "mo_select_anon" ON public.events
  USING ((COALESCE(is_active, true) AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = events.host_id AND p.role = 'host' AND p.account_status = 'active' AND p.onboarding_required IS NOT TRUE)) OR host_id = (SELECT auth.uid()));

ALTER POLICY "mo_select_auth" ON public.events
  USING ((COALESCE(is_active, true) AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = events.host_id AND p.role = 'host' AND p.account_status = 'active' AND p.onboarding_required IS NOT TRUE)) OR host_id = (SELECT auth.uid()) OR (SELECT private.phase1_active_admin()));

ALTER POLICY "events_host_update" ON public.events
  USING ((host_id = (SELECT auth.uid()) AND (SELECT private.current_user_is_host()))) WITH CHECK ((host_id = (SELECT auth.uid()) AND (SELECT private.current_user_is_host())));

ALTER POLICY "events_host_delete" ON public.events
  USING ((host_id = (SELECT auth.uid()) AND (SELECT private.current_user_is_host())));

ALTER POLICY "mo_select_anon" ON public.packages
  USING ((COALESCE(is_active, true) AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = packages.host_id AND p.role = 'host' AND p.account_status = 'active' AND p.onboarding_required IS NOT TRUE)) OR host_id = (SELECT auth.uid()));

ALTER POLICY "mo_select_auth" ON public.packages
  USING ((COALESCE(is_active, true) AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = packages.host_id AND p.role = 'host' AND p.account_status = 'active' AND p.onboarding_required IS NOT TRUE)) OR host_id = (SELECT auth.uid()) OR (SELECT private.phase1_active_admin()));

ALTER POLICY "packages_host_update" ON public.packages
  USING ((host_id = (SELECT auth.uid()) AND (SELECT private.current_user_is_host()))) WITH CHECK ((host_id = (SELECT auth.uid()) AND (SELECT private.current_user_is_host())));

ALTER POLICY "packages_host_delete" ON public.packages
  USING ((host_id = (SELECT auth.uid()) AND (SELECT private.current_user_is_host())));

ALTER POLICY "Public can view active host accommodations" ON public.host_accommodations
  USING ((is_active IS TRUE AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = host_accommodations.host_id AND p.role = 'host' AND p.account_status = 'active' AND p.onboarding_required IS NOT TRUE)) OR host_id = (SELECT auth.uid()));

ALTER POLICY "Public can view active host offers" ON public.host_offers
  USING (is_active IS TRUE AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = host_offers.host_id AND p.role = 'host' AND p.account_status = 'active' AND p.onboarding_required IS NOT TRUE));

ALTER POLICY "Hosts can delete own accommodations" ON public.host_accommodations
  USING ((host_id = (SELECT auth.uid()) AND (SELECT private.current_user_is_host())));

ALTER POLICY "Hosts can delete own offers" ON public.host_offers
  USING ((host_id = (SELECT auth.uid()) AND (SELECT private.current_user_is_host())));

ALTER POLICY "accommodation_units_public_read" ON public.accommodation_units
  USING (host_id = (SELECT auth.uid()) OR (is_active IS TRUE AND EXISTS (SELECT 1 FROM public.host_accommodations a WHERE a.id = accommodation_units.accommodation_id AND a.host_id = accommodation_units.host_id AND a.is_active IS TRUE AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = a.host_id AND p.role = 'host' AND p.account_status = 'active' AND p.onboarding_required IS NOT TRUE))));

ALTER POLICY "accommodation_units_owner_insert" ON public.accommodation_units
  WITH CHECK ((host_id = (SELECT auth.uid()) AND (SELECT private.current_user_is_host())) AND EXISTS (SELECT 1 FROM public.host_accommodations a WHERE a.id = accommodation_units.accommodation_id AND a.host_id = accommodation_units.host_id));

ALTER POLICY "accommodation_units_owner_update" ON public.accommodation_units
  USING ((host_id = (SELECT auth.uid()) AND (SELECT private.current_user_is_host()))) WITH CHECK ((host_id = (SELECT auth.uid()) AND (SELECT private.current_user_is_host())) AND EXISTS (SELECT 1 FROM public.host_accommodations a WHERE a.id = accommodation_units.accommodation_id AND a.host_id = accommodation_units.host_id));

ALTER POLICY "accommodation_units_owner_delete" ON public.accommodation_units
  USING ((host_id = (SELECT auth.uid()) AND (SELECT private.current_user_is_host())));

ALTER POLICY "host_offer_variants_public_read" ON public.host_offer_variants
  USING (host_id = (SELECT auth.uid()) OR (is_active IS TRUE AND EXISTS (SELECT 1 FROM public.host_offers a WHERE a.id = host_offer_variants.offer_id AND a.host_id = host_offer_variants.host_id AND a.is_active IS TRUE AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = a.host_id AND p.role = 'host' AND p.account_status = 'active' AND p.onboarding_required IS NOT TRUE))));

ALTER POLICY "host_offer_variants_owner_insert" ON public.host_offer_variants
  WITH CHECK ((host_id = (SELECT auth.uid()) AND (SELECT private.current_user_is_host())) AND EXISTS (SELECT 1 FROM public.host_offers a WHERE a.id = host_offer_variants.offer_id AND a.host_id = host_offer_variants.host_id));

ALTER POLICY "host_offer_variants_owner_update" ON public.host_offer_variants
  USING ((host_id = (SELECT auth.uid()) AND (SELECT private.current_user_is_host()))) WITH CHECK ((host_id = (SELECT auth.uid()) AND (SELECT private.current_user_is_host())) AND EXISTS (SELECT 1 FROM public.host_offers a WHERE a.id = host_offer_variants.offer_id AND a.host_id = host_offer_variants.host_id));

ALTER POLICY "host_offer_variants_owner_delete" ON public.host_offer_variants
  USING ((host_id = (SELECT auth.uid()) AND (SELECT private.current_user_is_host())));

ALTER POLICY "Hosts can insert own agent capabilities" ON public.host_agent_capabilities
  TO authenticated WITH CHECK ((host_id = (SELECT auth.uid()) AND (SELECT private.current_user_is_host())));

ALTER POLICY "Hosts can update own agent capabilities" ON public.host_agent_capabilities
  TO authenticated USING ((host_id = (SELECT auth.uid()) AND (SELECT private.current_user_is_host()))) WITH CHECK ((host_id = (SELECT auth.uid()) AND (SELECT private.current_user_is_host())));

ALTER POLICY "Anyone can send active accommodation inquiry" ON public.host_accommodation_inquiries
  WITH CHECK (status = 'new' AND (((SELECT auth.uid()) IS NULL AND user_id IS NULL) OR (user_id = (SELECT auth.uid()) AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = (SELECT auth.uid()) AND p.account_status = 'active' AND p.onboarding_required IS NOT TRUE))) AND EXISTS (SELECT 1 FROM public.host_accommodations a WHERE a.id = host_accommodation_inquiries.accommodation_id AND a.host_id = host_accommodation_inquiries.host_id AND a.is_active IS TRUE AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = a.host_id AND p.role = 'host' AND p.account_status = 'active' AND p.onboarding_required IS NOT TRUE)));

ALTER POLICY "Anyone can create offer inquiry" ON public.host_offer_inquiries
  WITH CHECK (status = 'new' AND (((SELECT auth.uid()) IS NULL AND user_id IS NULL) OR (user_id = (SELECT auth.uid()) AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = (SELECT auth.uid()) AND p.account_status = 'active' AND p.onboarding_required IS NOT TRUE))) AND EXISTS (SELECT 1 FROM public.host_offers a WHERE a.id = host_offer_inquiries.offer_id AND a.host_id = host_offer_inquiries.host_id AND a.is_active IS TRUE AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = a.host_id AND p.role = 'host' AND p.account_status = 'active' AND p.onboarding_required IS NOT TRUE)));
