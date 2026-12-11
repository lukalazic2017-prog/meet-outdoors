
-- Bounded rolling counters per account, shared by every write path.
-- Successful actions only: rolled-back actions do not consume quota.
CREATE TABLE private.account_action_limits (
 account_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 action_kind text NOT NULL CHECK(action_kind IN('booking','demand','offer')),
 recent_actions timestamptz[] NOT NULL DEFAULT '{}',
 PRIMARY KEY(account_id,action_kind)
);
ALTER TABLE private.account_action_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.account_action_limits FROM PUBLIC,anon,authenticated;

CREATE FUNCTION private.consume_account_action(p_account uuid,p_kind text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE t timestamptz; events timestamptz[]; short_count integer; short_limit integer; day_limit integer;
BEGIN
 IF p_kind='booking' THEN short_limit:=5;day_limit:=20;
 ELSIF p_kind='demand' THEN short_limit:=4;day_limit:=12;
 ELSIF p_kind='offer' THEN short_limit:=10;day_limit:=50;
 ELSE RAISE EXCEPTION 'Invalid action kind';END IF;
 INSERT INTO private.account_action_limits(account_id,action_kind) VALUES(p_account,p_kind) ON CONFLICT DO NOTHING;
 SELECT recent_actions INTO events FROM private.account_action_limits WHERE account_id=p_account AND action_kind=p_kind FOR UPDATE;
 t:=clock_timestamp();
 SELECT coalesce(array_agg(v ORDER BY v),'{}'::timestamptz[]),count(*) FILTER(WHERE v>t-interval '10 minutes')
 INTO events,short_count FROM unnest(events) AS u(v) WHERE v>t-interval '24 hours';
 IF short_count>=short_limit OR cardinality(events)>=day_limit THEN
  RAISE EXCEPTION USING ERRCODE='PT429',MESSAGE='Dostigli ste privremeno ogranicenje. Pokusajte kasnije.';
 END IF;
 UPDATE private.account_action_limits SET recent_actions=array_append(events,t) WHERE account_id=p_account AND action_kind=p_kind;
END; $$;
REVOKE ALL ON FUNCTION private.consume_account_action(uuid,text) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION private.guard_account_action_limits()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE actor uuid:=auth.uid();
BEGIN
 -- Trusted maintenance with no end-user identity does not consume quotas.
 IF actor IS NULL THEN RETURN NEW; END IF;
 IF TG_TABLE_NAME='bookings' THEN
  IF actor IS DISTINCT FROM NEW.user_id THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Rezervacija nije dostupna.'; END IF;
  IF NEW.guests NOT BETWEEN 1 AND 100 OR NEW.quantity NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'Broj osoba i jedinica mora biti izmedju 1 i 100.'; END IF;
  PERFORM private.consume_account_action(actor,'booking');
  IF NEW.status='pending' AND (
    (SELECT count(*) FROM public.bookings b WHERE b.user_id=actor AND b.status='pending' AND least(b.scheduled_start_at,coalesce(b.response_deadline_at,b.scheduled_start_at))>clock_timestamp())>=10
    OR (SELECT count(*) FROM public.bookings b WHERE b.user_id=actor AND b.host_id=NEW.host_id AND b.status='pending' AND least(b.scheduled_start_at,coalesce(b.response_deadline_at,b.scheduled_start_at))>clock_timestamp())>=5
  ) THEN RAISE EXCEPTION USING ERRCODE='PT429',MESSAGE='Imate previse aktivnih zahteva. Sacekajte odgovor ili otkazite neki zahtev.'; END IF;
 ELSIF TG_TABLE_NAME='adventure_intents' THEN
  IF actor IS DISTINCT FROM NEW.user_id THEN RETURN NEW; END IF;
  IF TG_OP='INSERT' THEN
   PERFORM private.consume_account_action(actor,'demand');
   IF (SELECT count(*) FROM public.adventure_intents i WHERE i.user_id=actor AND i.status='open')>=10 THEN
    RAISE EXCEPTION USING ERRCODE='PT429',MESSAGE='Imate previse otvorenih potraznji. Zatvorite neku pre nove objave.';
   END IF;
  ELSIF OLD.status='open' AND NEW.status='open' THEN
   PERFORM private.consume_account_action(actor,'demand');
  END IF;
 ELSIF TG_TABLE_NAME='adventure_intent_responses' THEN
  IF actor IS DISTINCT FROM NEW.host_id THEN RETURN NEW; END IF;
  IF NEW.status='pending' THEN PERFORM private.consume_account_action(actor,'offer');END IF;
 END IF;
 RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION private.guard_account_action_limits() FROM PUBLIC,anon,authenticated;
-- Booking trigger runs after confirmation snapshot so instant bookings are not pending.
CREATE TRIGGER zzzzzzzzz_guard_account_action_limits BEFORE INSERT ON public.bookings FOR EACH ROW EXECUTE FUNCTION private.guard_account_action_limits();
CREATE TRIGGER zzz_guard_account_action_limits BEFORE INSERT OR UPDATE ON public.adventure_intents FOR EACH ROW EXECUTE FUNCTION private.guard_account_action_limits();
CREATE TRIGGER zzz_guard_account_action_limits BEFORE INSERT OR UPDATE ON public.adventure_intent_responses FOR EACH ROW EXECUTE FUNCTION private.guard_account_action_limits();
