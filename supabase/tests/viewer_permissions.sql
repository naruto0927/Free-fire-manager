BEGIN;
INSERT INTO auth.users(id) VALUES ('00000000-0000-0000-0000-000000000002'),('00000000-0000-0000-0000-000000000003');
INSERT INTO public.viewer_users(user_id) VALUES ('00000000-0000-0000-0000-000000000002');
INSERT INTO public.players(name) VALUES ('Permission fixture');
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
SET LOCAL ROLE authenticated;
DO $$
BEGIN
 IF NOT public.is_authorized_viewer() OR public.is_authorized_admin() THEN RAISE EXCEPTION 'Viewer role mismatch'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.players WHERE name='Permission fixture') THEN RAISE EXCEPTION 'Viewer cannot read players'; END IF;
 UPDATE public.players SET name='Forbidden' WHERE name='Permission fixture';
 IF FOUND THEN RAISE EXCEPTION 'Viewer updated player'; END IF;
 BEGIN
  PERFORM public.record_tournament(0,100,'lost');
  RAISE EXCEPTION 'Unexpected mutation success' USING ERRCODE='XX000';
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM NOT LIKE 'Unauthorized%' THEN RAISE; END IF;
 END;
 IF has_function_privilege(current_user,'public.claim_telegram_job()','EXECUTE') THEN RAISE EXCEPTION 'Viewer can claim queue'; END IF;
 IF has_table_privilege(current_user,'public.viewer_users','INSERT') THEN RAISE EXCEPTION 'Viewer can grant roles'; END IF;
END $$;
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000003',true);
DO $$ BEGIN
 IF public.is_authorized_viewer() OR public.is_authorized_admin() THEN RAISE EXCEPTION 'Unlisted account authorized'; END IF;
 IF EXISTS(SELECT 1 FROM public.players) THEN RAISE EXCEPTION 'Unlisted account can read players'; END IF;
END $$;
RESET ROLE;
ROLLBACK;
