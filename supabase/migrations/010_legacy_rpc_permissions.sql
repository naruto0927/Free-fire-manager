BEGIN;
-- Restrict only existing legacy functions; some installations do not have player portal RPCs.
DO $$
DECLARE f record;
BEGIN
 FOR f IN SELECT p.oid::regprocedure AS signature, p.proname
 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE n.nspname='public' AND p.proname IN (
 'adjust_payment','delete_or_reverse_earning','get_my_player_id','get_my_player_profile',
 'invite_player','is_authorized_admin','record_earning','record_payment','setup_player_profile','update_earning','audit_player_changes','set_updated_at')
 LOOP
 EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon',f.signature);
 IF f.proname IN ('audit_player_changes','set_updated_at') THEN
 EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM authenticated',f.signature);
 ELSE
 EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated',f.signature);
 END IF;
 END LOOP;
END $$;
ALTER FUNCTION public.set_updated_at() SET search_path = pg_catalog;
COMMIT;
