-- Run only in a disposable Supabase database after migrations 001–007.
BEGIN;
DO $$
DECLARE admin uuid; win uuid; loss uuid; replay uuid; total bigint;
BEGIN
 SELECT user_id INTO admin FROM public.admin_users LIMIT 1;
 IF admin IS NULL THEN RAISE EXCEPTION 'Test fixture requires an authorized administrator'; END IF;
 PERFORM set_config('request.jwt.claim.sub',admin::text,true);
 IF NOT EXISTS (SELECT 1 FROM public.players WHERE is_active) THEN
 INSERT INTO public.players(name) VALUES ('Test player A'),('Test player B'),('Test player C');
 END IF;
 win := (public.record_tournament(500000,40000,'won',1,p_tournament_name=>'CI win',p_idempotency_key=>'test-'||gen_random_uuid()) ->> 'earning_id')::uuid;
 SELECT sum(share_paise) INTO total FROM public.earning_allocations WHERE earning_id=win;
 IF total IS DISTINCT FROM 460000::bigint THEN RAISE EXCEPTION 'Incorrect winning allocation %',total; END IF;
 IF (SELECT team_net_paise FROM public.earnings WHERE id=win) <> 460000 THEN RAISE EXCEPTION 'Incorrect winning net'; END IF;
 loss := (public.record_tournament(0,40000,'lost',8,p_idempotency_key=>'test-'||gen_random_uuid()) ->> 'earning_id')::uuid;
 IF (SELECT team_net_paise FROM public.earnings WHERE id=loss) <> -40000 THEN RAISE EXCEPTION 'Incorrect loss net'; END IF;
 IF EXISTS (SELECT 1 FROM public.earning_allocations WHERE earning_id=loss AND share_paise<>0) THEN RAISE EXCEPTION 'Loss affected player allocations'; END IF;
 replay := (public.record_tournament(0,40000,'lost',8,p_idempotency_key=>(SELECT idempotency_key FROM public.earnings WHERE id=loss)) ->> 'earning_id')::uuid;
 IF replay IS DISTINCT FROM loss THEN RAISE EXCEPTION 'Duplicate record created'; END IF;
 PERFORM public.update_tournament(win,40000,40000,'won',1);
 IF (SELECT team_net_paise FROM public.earnings WHERE id=win) <> 0 OR EXISTS (SELECT 1 FROM public.earning_allocations WHERE earning_id=win AND share_paise<>0) THEN RAISE EXCEPTION 'Incorrect break-even edit'; END IF;
 IF NOT EXISTS (SELECT 1 FROM public.telegram_outbox WHERE earning_id=win AND revision>=2) THEN RAISE EXCEPTION 'Missing edit queue revision'; END IF;
 PERFORM public.delete_or_reverse_earning(loss);
 IF (SELECT status FROM public.earnings WHERE id=loss) <> 'deleted' THEN RAISE EXCEPTION 'Loss deletion failed'; END IF;
END $$;
ROLLBACK;
