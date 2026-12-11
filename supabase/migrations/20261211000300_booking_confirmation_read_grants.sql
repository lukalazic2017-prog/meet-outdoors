-- Expose only non-sensitive booking confirmation fields; existing booking RLS still applies.
GRANT SELECT (confirmation_mode,response_deadline_at) ON public.bookings TO authenticated;
