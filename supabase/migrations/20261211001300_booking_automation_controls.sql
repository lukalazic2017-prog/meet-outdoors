
CREATE TABLE private.booking_schedule_reminders (
 booking_id uuid NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
 recipient_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 kind text NOT NULL CHECK(kind IN('booking_response_due','booking_start_host','booking_start_guest')),
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(booking_id,recipient_id,kind)
);
ALTER TABLE private.booking_schedule_reminders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.booking_schedule_reminders FROM PUBLIC,anon,authenticated;
CREATE TABLE private.booking_automation_audit (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 admin_id uuid NOT NULL, job_name text NOT NULL, old_active boolean NOT NULL, new_active boolean NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE private.booking_automation_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.booking_automation_audit FROM PUBLIC,anon,authenticated;

CREATE FUNCTION private.send_booking_schedule_reminders()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE n timestamptz:=clock_timestamp(); sent integer;
BEGIN
 WITH eligible AS MATERIALIZED (
 SELECT b.id,b.host_id AS recipient,'booking_response_due'::text kind
 FROM public.bookings b JOIN public.profiles p ON p.id=b.host_id AND p.account_status='active'
 WHERE b.status='pending' AND b.created_at<=n-interval '30 minutes'
 AND least(b.scheduled_start_at,coalesce(b.response_deadline_at,b.scheduled_start_at))>n
 AND least(b.scheduled_start_at,coalesce(b.response_deadline_at,b.scheduled_start_at))<=n+interval '2 hours'
 UNION ALL
 SELECT b.id,v.recipient,v.kind
 FROM public.bookings b CROSS JOIN LATERAL (VALUES (b.host_id,'booking_start_host'::text),(b.user_id,'booking_start_guest'::text)) v(recipient,kind)
 JOIN public.profiles p ON p.id=v.recipient AND p.account_status='active'
 WHERE b.status IN('approved','confirmed') AND b.scheduled_start_at>n AND b.scheduled_start_at<=n+interval '24 hours'
 ), candidates AS (
 SELECT e.* FROM eligible e WHERE NOT EXISTS(SELECT 1 FROM private.booking_schedule_reminders r WHERE r.booking_id=e.id AND r.recipient_id=e.recipient AND r.kind=e.kind)
 ORDER BY e.id,e.kind LIMIT 200
 ), locked AS MATERIALIZED (
 SELECT b.id FROM public.bookings b WHERE b.id IN(SELECT id FROM candidates) FOR UPDATE OF b SKIP LOCKED
 ), inserted AS (
 INSERT INTO private.booking_schedule_reminders(booking_id,recipient_id,kind)
 SELECT c.id,c.recipient,c.kind FROM candidates c JOIN locked l ON l.id=c.id JOIN public.bookings b ON b.id=c.id
 WHERE (c.kind='booking_response_due' AND b.status='pending' AND least(b.scheduled_start_at,coalesce(b.response_deadline_at,b.scheduled_start_at))>n)
 OR (c.kind<>'booking_response_due' AND b.status IN('approved','confirmed') AND b.scheduled_start_at>n)
 ON CONFLICT DO NOTHING RETURNING booking_id,recipient_id,kind
 ), notifications AS (
 INSERT INTO public.notifications(user_id,type,title,message,booking_id,is_read)
 SELECT recipient_id,kind,
 CASE WHEN kind='booking_response_due' THEN 'Rok za odgovor uskoro ističe' ELSE 'Predstojeća rezervacija' END,
 CASE WHEN kind='booking_response_due' THEN 'Otvorite zahtev za rezervaciju i odgovorite pre isteka roka.'
 ELSE 'Rezervacija počinje u naredna 24 sata. Proverite termin i detalje u rezervacijama.' END,
 booking_id,false FROM inserted RETURNING id
 ) SELECT count(*) INTO sent FROM notifications;
 RETURN sent;
END; $$;
REVOKE ALL ON FUNCTION private.send_booking_schedule_reminders() FROM PUBLIC,anon,authenticated;

-- Register new cron job disabled in the same transaction.
DO $$
DECLARE j bigint;
BEGIN
 IF EXISTS(SELECT 1 FROM cron.job WHERE jobname='meetoutdoors-booking-schedule-reminders') THEN RAISE EXCEPTION 'Reminder job already exists'; END IF;
 j:=cron.schedule('meetoutdoors-booking-schedule-reminders','*/5 * * * *','SELECT private.send_booking_schedule_reminders();');
 PERFORM cron.alter_job(j,active:=false);
END; $$;

CREATE FUNCTION public.admin_booking_automation_status()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
BEGIN
 IF NOT private.phase1_active_admin() THEN RAISE EXCEPTION 'Nemate administratorsku dozvolu.' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object('jobs',coalesce((
 SELECT jsonb_agg(jsonb_build_object('name',j.jobname,'active',j.active,'schedule',j.schedule,'last_status',r.status,'last_start',r.start_time,'last_end',r.end_time) ORDER BY j.jobname)
 FROM cron.job j LEFT JOIN LATERAL (SELECT status,start_time,end_time FROM cron.job_run_details WHERE jobid=j.jobid ORDER BY runid DESC LIMIT 1) r ON true
 WHERE j.jobname IN('meetoutdoors-expired-bookings','meetoutdoors-booking-schedule-reminders','meetoutdoors-booking-outcome-reminders','meetoutdoors-missing-booking-confirmations','meetoutdoors-host-profile-completion')
 ),'[]'::jsonb),'sent',coalesce((SELECT jsonb_agg(to_jsonb(t) ORDER BY kind) FROM (SELECT kind,count(*) count FROM private.booking_schedule_reminders GROUP BY kind)t),'[]'::jsonb),
 'audit',coalesce((SELECT jsonb_agg(to_jsonb(t) ORDER BY created_at DESC) FROM (SELECT job_name,old_active,new_active,created_at FROM private.booking_automation_audit ORDER BY id DESC LIMIT 10)t),'[]'::jsonb));
END; $$;
REVOKE ALL ON FUNCTION public.admin_booking_automation_status() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.admin_booking_automation_status() TO authenticated;

-- Only the three explicitly non-financial optional jobs can be toggled.
CREATE FUNCTION public.admin_set_booking_automation(p_job text,p_active boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE j record;
BEGIN
 IF NOT private.phase1_active_admin() THEN RAISE EXCEPTION 'Nemate administratorsku dozvolu.' USING ERRCODE='42501'; END IF;
 IF p_active IS NULL OR p_job IS NULL OR p_job NOT IN('meetoutdoors-booking-schedule-reminders','meetoutdoors-booking-outcome-reminders','meetoutdoors-missing-booking-confirmations') THEN RAISE EXCEPTION 'Ovaj zadatak nije dostupan za promenu.'; END IF;
 PERFORM pg_advisory_xact_lock(7345521);
 SELECT jobid,active INTO j FROM cron.job WHERE jobname=p_job;
 IF NOT FOUND THEN RAISE EXCEPTION 'Zadatak nije pronađen.'; END IF;
 IF j.active=p_active THEN RETURN true; END IF;
 IF p_job='meetoutdoors-missing-booking-confirmations' AND p_active AND NOT EXISTS(SELECT 1 FROM cron.job WHERE jobname='meetoutdoors-booking-outcome-reminders' AND active) THEN RAISE EXCEPTION 'Prvo uključite podsetnike za realizaciju.'; END IF;
 IF p_job='meetoutdoors-booking-outcome-reminders' AND NOT p_active AND EXISTS(SELECT 1 FROM cron.job WHERE jobname='meetoutdoors-missing-booking-confirmations' AND active) THEN RAISE EXCEPTION 'Prvo isključite prosleđivanje administratoru.'; END IF;
 PERFORM cron.alter_job(j.jobid,active:=p_active);
 INSERT INTO private.booking_automation_audit(admin_id,job_name,old_active,new_active) VALUES(auth.uid(),p_job,j.active,p_active);
 RETURN true;
END; $$;
REVOKE ALL ON FUNCTION public.admin_set_booking_automation(text,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_booking_automation(text,boolean) TO authenticated;
