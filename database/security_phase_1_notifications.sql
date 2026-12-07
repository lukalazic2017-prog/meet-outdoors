-- Notification authorship must come from an actual domain event, not an
-- arbitrary browser-supplied title/message/recipient.
-- Booking, review, invoice and marketplace triggers/RPCs already generate
-- notifications. Preserve them, replace the three remaining client sends.
CREATE OR REPLACE FUNCTION private.notify_community_activity()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_host uuid; v_title text; v_type text; v_subject text; v_sender text; v_event bigint; v_package uuid;
BEGIN
 IF TG_TABLE_NAME='event_comments' THEN
   v_event:=NEW.event_id;
   SELECT host_id,title INTO v_host,v_subject FROM public.events WHERE id=v_event AND coalesce(is_active,true);
   v_type:='event_comment'; v_title:='Novi komentar';
 ELSIF TG_TABLE_NAME='package_comments' THEN
   v_package:=NEW.package_id;
   SELECT host_id,title INTO v_host,v_subject FROM public.packages WHERE id=v_package AND coalesce(is_active,true);
   v_type:='package_comment'; v_title:='Novi komentar na paketu';
 ELSIF TG_TABLE_NAME='package_interested' THEN
   v_package:=NEW.package_id;
   SELECT host_id,title INTO v_host,v_subject FROM public.packages WHERE id=v_package AND coalesce(is_active,true);
   v_type:='package_interested'; v_title:='Novo interesovanje za paket';
 ELSE
   RAISE EXCEPTION 'Invalid notification source';
 END IF;
 IF v_host IS NULL OR v_host=NEW.user_id OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=v_host AND account_status='active') THEN RETURN NEW; END IF;
 SELECT left(coalesce(nullif(full_name,''),nullif(username,''),'Korisnik'),120)
 INTO v_sender FROM public.profiles WHERE id=NEW.user_id AND account_status='active';
 IF v_sender IS NULL THEN RETURN NEW; END IF;
 -- Repeated comments/interest changes do not flood the host's inbox.
 PERFORM pg_advisory_xact_lock(hashtextextended('community-notification:'||NEW.user_id::text,0));
 IF (SELECT count(*) FROM public.notifications WHERE from_user_id=NEW.user_id AND type IN ('event_comment','package_comment','package_interested') AND created_at>now()-interval '1 hour')>=20
 OR EXISTS(SELECT 1 FROM public.notifications WHERE from_user_id=NEW.user_id AND user_id=v_host AND type=v_type AND event_id IS NOT DISTINCT FROM v_event AND package_id IS NOT DISTINCT FROM v_package AND created_at>now()-interval '5 minutes') THEN
   RETURN NEW;
 END IF;
 INSERT INTO public.notifications(user_id,from_user_id,event_id,package_id,type,title,message,is_read)
 VALUES(v_host,NEW.user_id,v_event,v_package,v_type,v_title,
   v_sender||CASE WHEN v_type='package_interested' THEN ' je zainteresovan/a za: ' ELSE ' je ostavio/la komentar na: ' END||left(coalesce(v_subject,'MeetOutdoors'),200),false);
 RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.notify_community_activity() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER phase1_event_comment_notification AFTER INSERT ON public.event_comments FOR EACH ROW EXECUTE FUNCTION private.notify_community_activity();
CREATE TRIGGER phase1_package_comment_notification AFTER INSERT ON public.package_comments FOR EACH ROW EXECUTE FUNCTION private.notify_community_activity();
CREATE TRIGGER phase1_package_interest_notification AFTER INSERT ON public.package_interested FOR EACH ROW EXECUTE FUNCTION private.notify_community_activity();
DROP POLICY IF EXISTS notifications_authenticated_insert ON public.notifications;
REVOKE INSERT ON public.notifications FROM PUBLIC,anon,authenticated;
