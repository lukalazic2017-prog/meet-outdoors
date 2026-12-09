REVOKE UPDATE ON TABLE public.notifications FROM authenticated,anon,PUBLIC;
GRANT UPDATE (is_read) ON TABLE public.notifications TO authenticated;
-- Retain trigger and recipient row policies as defense in depth.
