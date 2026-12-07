-- Transactional invoice email outbox. No scheduled jobs, no emails from SQL
-- itself, no changes to Auth mail templates or existing financial ledger.
CREATE TABLE private.invoice_email_outbox (
 invoice_id uuid PRIMARY KEY REFERENCES public.host_invoices(id) ON DELETE RESTRICT,
 recipient_email text,
 state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','blocked','sending','accepted','failed','needs_review','cancelled')),
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts>=0),
 first_attempt_at timestamptz,
 attempt_started_at timestamptz,
 attempt_id uuid,
 uncertain boolean NOT NULL DEFAULT false,
 provider_email_id text,
 accepted_at timestamptz,
 last_error text,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE private.invoice_email_outbox ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.invoice_email_outbox FROM PUBLIC, anon, authenticated, service_role;
CREATE OR REPLACE FUNCTION private.verified_host_invoice_email(p_host_id uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT lower(btrim(u.email)) FROM auth.users u
 WHERE u.id=p_host_id AND u.email_confirmed_at IS NOT NULL
 AND char_length(u.email) BETWEEN 3 AND 254 AND u.email ~ '^[^[:space:]<>@]+@[^[:space:]<>@]+[.][^[:space:]<>@]+$'
$$;
REVOKE ALL ON FUNCTION private.verified_host_invoice_email(uuid) FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION private.queue_invoice_email()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE recipient text;
BEGIN
 IF NEW.status='issued' AND (TG_OP='INSERT' OR OLD.status IS DISTINCT FROM NEW.status) THEN
  recipient:=private.verified_host_invoice_email(NEW.host_id);
  INSERT INTO private.invoice_email_outbox(invoice_id,recipient_email,state,last_error)
  VALUES(NEW.id,recipient,CASE WHEN recipient IS NULL THEN 'blocked' ELSE 'pending' END,
    CASE WHEN recipient IS NULL THEN 'verified_email_required' END)
  ON CONFLICT(invoice_id) DO NOTHING;
 ELSIF NEW.status='cancelled' AND (TG_OP='INSERT' OR OLD.status IS DISTINCT FROM NEW.status) THEN
  UPDATE private.invoice_email_outbox SET state='cancelled',attempt_id=NULL,
   last_error='invoice_cancelled',updated_at=now()
  WHERE invoice_id=NEW.id AND state<>'accepted';
 END IF;
 RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION private.queue_invoice_email() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER queue_invoice_email AFTER INSERT OR UPDATE OF status ON public.host_invoices FOR EACH ROW EXECUTE FUNCTION private.queue_invoice_email();

-- Do not race invoice cancellation against an active provider request. An
-- uncertain older send is still recorded; cancelling it does not resend it.
CREATE OR REPLACE FUNCTION private.guard_invoice_email_void()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NEW.status='cancelled' AND OLD.status IS DISTINCT FROM NEW.status AND EXISTS(
   SELECT 1 FROM private.invoice_email_outbox e WHERE e.invoice_id=NEW.id AND e.state='sending'
   AND e.attempt_started_at>clock_timestamp()-interval '5 minutes'
 ) THEN RAISE EXCEPTION 'Slanje obračuna je u toku. Sačekajte pre storniranja.'; END IF;
 RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION private.guard_invoice_email_void() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER guard_invoice_email_void BEFORE UPDATE OF status ON public.host_invoices FOR EACH ROW EXECUTE FUNCTION private.guard_invoice_email_void();

CREATE OR REPLACE FUNCTION public.admin_invoice_email_allowed()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.profiles WHERE id=auth.uid() AND is_admin AND account_status='active')
$$;
CREATE OR REPLACE FUNCTION public.admin_get_invoice_email_statuses()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT public.admin_invoice_email_allowed() THEN RAISE EXCEPTION 'Nemate administratorsku dozvolu.'; END IF;
 RETURN coalesce((SELECT jsonb_object_agg(invoice_id::text,jsonb_build_object('state',state,'attempts',attempts,'accepted_at',accepted_at,'last_error',last_error,'updated_at',updated_at)) FROM private.invoice_email_outbox),'{}'::jsonb);
END; $$;
-- Only the trusted Edge Function can obtain a recipient or acknowledge a
-- provider response. An ordinary user or admin browser cannot forge either.
CREATE OR REPLACE FUNCTION public.claim_invoice_email(p_invoice_id uuid,p_actor_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE i public.host_invoices%ROWTYPE; q private.invoice_email_outbox%ROWTYPE; recipient text; lease uuid;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_actor_id AND is_admin AND account_status='active') THEN RAISE EXCEPTION 'Nemate administratorsku dozvolu.'; END IF;
 SELECT * INTO i FROM public.host_invoices WHERE id=p_invoice_id FOR UPDATE;
 IF NOT FOUND OR i.status NOT IN ('issued','overdue','paid') OR i.invoice_number IS NULL
 OR i.issuer_snapshot IS NULL OR i.recipient_snapshot IS NULL OR i.issued_at IS NULL THEN
  RETURN jsonb_build_object('state','unavailable');
 END IF;
 recipient:=private.verified_host_invoice_email(i.host_id);
 INSERT INTO private.invoice_email_outbox(invoice_id,recipient_email,state)
 VALUES(i.id,recipient,CASE WHEN recipient IS NULL THEN 'blocked' ELSE 'pending' END) ON CONFLICT(invoice_id) DO NOTHING;
 SELECT * INTO q FROM private.invoice_email_outbox WHERE invoice_id=i.id FOR UPDATE;
 IF q.state IN ('accepted','cancelled','needs_review') THEN RETURN jsonb_build_object('state',q.state); END IF;
 IF q.state='sending' AND q.attempt_started_at>clock_timestamp()-interval '5 minutes' THEN RETURN jsonb_build_object('state','sending'); END IF;
 IF q.state='sending' THEN q.uncertain:=true; END IF;
 IF q.attempts>0 AND (q.recipient_email IS DISTINCT FROM recipient OR
    (q.uncertain AND q.first_attempt_at<clock_timestamp()-interval '23 hours')) THEN
  UPDATE private.invoice_email_outbox SET state='needs_review',attempt_id=NULL,uncertain=q.uncertain,
   last_error=CASE WHEN q.recipient_email IS DISTINCT FROM recipient THEN 'recipient_changed' ELSE 'provider_confirmation_expired' END,updated_at=now() WHERE invoice_id=i.id;
  RETURN jsonb_build_object('state','needs_review');
 END IF;
 IF recipient IS NULL THEN
  UPDATE private.invoice_email_outbox SET state='blocked',last_error='verified_email_required',updated_at=now() WHERE invoice_id=i.id;
  RETURN jsonb_build_object('state','blocked');
 END IF;
 lease:=gen_random_uuid();
 UPDATE private.invoice_email_outbox SET recipient_email=recipient,state='sending',attempt_id=lease,
  attempts=attempts+1,first_attempt_at=coalesce(first_attempt_at,clock_timestamp()),attempt_started_at=clock_timestamp(),
  uncertain=q.uncertain,last_error=NULL,updated_at=now() WHERE invoice_id=i.id;
 RETURN jsonb_build_object('state','sending','lease',lease,'recipient',recipient,'document',jsonb_build_object(
   'id',i.id,'invoice_number',i.invoice_number,'billing_month',i.billing_month,'currency',i.currency,
   'total_booking_amount',i.total_booking_amount,'total_commission',i.total_commission,'completed_bookings',i.completed_bookings,
   'free_bookings',i.free_bookings,'issued_at',i.issued_at,'due_date',i.due_date,
   'issuer_snapshot',i.issuer_snapshot,'recipient_snapshot',i.recipient_snapshot,'items',coalesce(i.item_snapshot,'[]'::jsonb)));
END; $$;
CREATE OR REPLACE FUNCTION public.finish_invoice_email(p_invoice_id uuid,p_actor_id uuid,p_attempt_id uuid,p_outcome text,p_provider_id text DEFAULT NULL,p_error_code text DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE changed integer;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_actor_id AND is_admin AND account_status='active') THEN RAISE EXCEPTION 'Nemate administratorsku dozvolu.'; END IF;
 IF p_outcome NOT IN ('accepted','failed','uncertain') OR (p_outcome='accepted' AND (NULLIF(btrim(p_provider_id),'') IS NULL OR char_length(p_provider_id)>150)) THEN RAISE EXCEPTION 'Neispravan status isporuke.'; END IF;
 UPDATE private.invoice_email_outbox SET
  state=CASE WHEN p_outcome='accepted' THEN 'accepted' ELSE 'failed' END,
  provider_email_id=CASE WHEN p_outcome='accepted' THEN p_provider_id ELSE NULL END,
  accepted_at=CASE WHEN p_outcome='accepted' THEN now() ELSE NULL END,
  uncertain=CASE WHEN p_outcome='accepted' THEN false ELSE uncertain OR p_outcome='uncertain' END,
  last_error=CASE WHEN p_outcome='accepted' THEN NULL WHEN p_error_code ~ '^[a-z0-9_:-]{1,100}$' THEN p_error_code ELSE 'provider_error' END,
  attempt_id=NULL,updated_at=now()
 WHERE invoice_id=p_invoice_id AND attempt_id=p_attempt_id AND state='sending';
 GET DIAGNOSTICS changed=ROW_COUNT;
 RETURN changed=1;
END; $$;
REVOKE ALL ON FUNCTION public.admin_invoice_email_allowed(),public.admin_get_invoice_email_statuses(),public.claim_invoice_email(uuid,uuid),public.finish_invoice_email(uuid,uuid,uuid,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.admin_invoice_email_allowed(),public.admin_get_invoice_email_statuses() TO authenticated;
GRANT EXECUTE ON FUNCTION public.claim_invoice_email(uuid,uuid),public.finish_invoice_email(uuid,uuid,uuid,text,text,text) TO service_role;
