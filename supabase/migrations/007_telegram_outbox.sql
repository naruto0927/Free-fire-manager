BEGIN;
CREATE TABLE public.telegram_outbox (
 earning_id uuid PRIMARY KEY REFERENCES public.earnings(id) ON DELETE RESTRICT,
 revision bigint NOT NULL DEFAULT 1,
 delivered_revision bigint NOT NULL DEFAULT 0,
 attempts integer NOT NULL DEFAULT 0,
 next_attempt_at timestamptz NOT NULL DEFAULT now(),
 lease_token uuid,
 lease_until timestamptz,
 last_error text,
 updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.telegram_outbox ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.telegram_outbox FROM PUBLIC, anon, authenticated;
CREATE INDEX telegram_outbox_pending_idx ON public.telegram_outbox(next_attempt_at) WHERE revision > delivered_revision;
CREATE FUNCTION public.enqueue_tournament_telegram() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
 IF NEW.tournament_result = 'unknown' THEN RETURN NEW; END IF;
 IF TG_OP = 'UPDATE' THEN
   IF (to_jsonb(NEW) - ARRAY['telegram_channel_id','telegram_message_id','updated_at']) =
      (to_jsonb(OLD) - ARRAY['telegram_channel_id','telegram_message_id','updated_at']) THEN RETURN NEW; END IF;
 END IF;
 INSERT INTO public.telegram_outbox(earning_id) VALUES(NEW.id)
 ON CONFLICT(earning_id) DO UPDATE SET revision=public.telegram_outbox.revision+1,
 attempts=0,next_attempt_at=now(),updated_at=now(),last_error=NULL;
 RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.enqueue_tournament_telegram() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER enqueue_tournament_telegram AFTER INSERT OR UPDATE ON public.earnings
 FOR EACH ROW EXECUTE FUNCTION public.enqueue_tournament_telegram();
CREATE FUNCTION public.claim_telegram_job() RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE job public.telegram_outbox%ROWTYPE;
BEGIN
 SELECT * INTO job FROM public.telegram_outbox
 WHERE revision>delivered_revision AND next_attempt_at<=now()
 AND (lease_until IS NULL OR lease_until<now())
 ORDER BY next_attempt_at,earning_id FOR UPDATE SKIP LOCKED LIMIT 1;
 IF NOT FOUND THEN RETURN NULL; END IF;
 UPDATE public.telegram_outbox SET lease_token=gen_random_uuid(),lease_until=now()+interval '5 minutes',attempts=attempts+1
 WHERE earning_id=job.earning_id RETURNING * INTO job;
 RETURN to_jsonb(job);
END;
$$;
CREATE FUNCTION public.finish_telegram_job(p_earning_id uuid,p_lease_token uuid,p_revision bigint,p_channel_id bigint,p_message_id bigint,p_error text DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE job public.telegram_outbox%ROWTYPE;
BEGIN
 -- Consistent lock order with the earnings update trigger.
 PERFORM id FROM public.earnings WHERE id=p_earning_id FOR UPDATE;
 SELECT * INTO job FROM public.telegram_outbox WHERE earning_id=p_earning_id FOR UPDATE;
 IF NOT FOUND OR job.lease_token IS DISTINCT FROM p_lease_token OR p_revision>job.revision OR p_revision<=job.delivered_revision THEN RETURN false; END IF;
 IF p_error IS NULL THEN
 UPDATE public.earnings SET telegram_channel_id=p_channel_id,telegram_message_id=p_message_id WHERE id=p_earning_id;
 UPDATE public.telegram_outbox SET delivered_revision=p_revision,lease_token=NULL,lease_until=NULL,
 attempts=0,last_error=NULL,next_attempt_at=now(),updated_at=now() WHERE earning_id=p_earning_id;
 ELSE
 UPDATE public.telegram_outbox SET lease_token=NULL,lease_until=NULL,last_error=left(p_error,500),
 next_attempt_at=now()+make_interval(secs=>least(3600,15*power(2,least(attempts,8)))::integer),updated_at=now()
 WHERE earning_id=p_earning_id;
 END IF;
 RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.claim_telegram_job() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.finish_telegram_job(uuid,uuid,bigint,bigint,bigint,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_telegram_job() TO service_role;
GRANT EXECUTE ON FUNCTION public.finish_telegram_job(uuid,uuid,bigint,bigint,bigint,text) TO service_role;
GRANT SELECT,INSERT,UPDATE ON public.telegram_outbox TO service_role;
COMMIT;
