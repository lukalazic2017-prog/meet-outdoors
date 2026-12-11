-- All current checkouts use the policy-aware public endpoint, or the
-- marketplace wrapper. Nested SECURITY DEFINER calls remain available to
-- the owner, but legacy entrypoints are no longer callable by clients.
REVOKE EXECUTE ON FUNCTION public.create_package_booking(uuid,text,text,text,text,integer,text,timestamptz) FROM PUBLIC,anon,authenticated;
REVOKE EXECUTE ON FUNCTION public.create_resource_booking(uuid,text,text,text,integer,integer,timestamptz,timestamptz,text) FROM PUBLIC,anon,authenticated;
REVOKE EXECUTE ON FUNCTION public.create_confirmed_booking(uuid,text,text,text,integer,integer,timestamptz,timestamptz,numeric,text,text) FROM PUBLIC,anon,authenticated;
REVOKE EXECUTE ON FUNCTION public.create_booking_with_confirmation(uuid,text,text,text,integer,integer,timestamptz,timestamptz,numeric,text,text,integer,text) FROM PUBLIC,anon,authenticated;

-- Cancellation must go through cancel_my_booking (ownership, expected
-- status, reason and deadline); host decisions remain direct status updates.
DROP POLICY bookings_user_cancel ON public.bookings;
ALTER POLICY bookings_host_update ON public.bookings
 USING (host_id=(SELECT auth.uid()) AND EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=(SELECT auth.uid()) AND p.role='host' AND p.account_status='active' AND p.onboarding_required IS NOT TRUE))
 WITH CHECK (host_id=(SELECT auth.uid()) AND status IN('approved','confirmed','rejected') AND EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=(SELECT auth.uid()) AND p.role='host' AND p.account_status='active' AND p.onboarding_required IS NOT TRUE));
-- Completion still uses the existing outcome and administrative RPCs.
