BEGIN;
-- Persist the intent before sending a NEW Telegram post. If acknowledgement is
-- lost, do not blindly send again: an administrator must reconcile the channel.
ALTER TABLE public.telegram_outbox ADD COLUMN send_uncertain boolean NOT NULL DEFAULT false;
CREATE FUNCTION public.begin_telegram_send(p_earning_id uuid,p_lease_token uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 UPDATE public.telegram_outbox SET send_uncertain=true
 WHERE earning_id=p_earning_id AND lease_token=p_lease_token AND lease_until>now() AND NOT send_uncertain;
 RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION public.begin_telegram_send(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.begin_telegram_send(uuid,uuid) TO service_role;
-- Clear the marker only on a successful worker acknowledgement.
CREATE FUNCTION public.clear_telegram_send_marker() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF NEW.delivered_revision>OLD.delivered_revision THEN NEW.send_uncertain=false; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER clear_telegram_send_marker BEFORE UPDATE ON public.telegram_outbox
FOR EACH ROW EXECUTE FUNCTION public.clear_telegram_send_marker();
CREATE FUNCTION public.reconcile_telegram_send(p_earning_id uuid,p_channel_id bigint DEFAULT NULL,p_message_id bigint DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT public.is_authorized_admin() THEN RAISE EXCEPTION 'Unauthorized: administrator access required'; END IF;
 IF (p_channel_id IS NULL) <> (p_message_id IS NULL) OR (p_message_id IS NOT NULL AND p_message_id<=0) THEN RAISE EXCEPTION 'Provide both valid Telegram IDs or neither'; END IF;
 PERFORM id FROM public.earnings WHERE id=p_earning_id FOR UPDATE;
 UPDATE public.telegram_outbox SET send_uncertain=false,lease_token=NULL,lease_until=NULL,next_attempt_at=now(),last_error=NULL
 WHERE earning_id=p_earning_id AND send_uncertain AND (lease_until IS NULL OR lease_until<now());
 IF NOT FOUND THEN RETURN false; END IF;
 UPDATE public.earnings SET telegram_channel_id=p_channel_id,telegram_message_id=p_message_id WHERE id=p_earning_id;
 INSERT INTO public.audit_logs(admin_id,action,entity_type,entity_id,new_data)
 VALUES(auth.uid(),'telegram_send_reconciled','earning',p_earning_id,jsonb_build_object('channel_id',p_channel_id,'message_id',p_message_id));
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.reconcile_telegram_send(uuid,bigint,bigint) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.reconcile_telegram_send(uuid,bigint,bigint) TO authenticated;
COMMIT;
