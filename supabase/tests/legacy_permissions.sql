BEGIN;
DO $$
DECLARE f record;
BEGIN
 FOR f IN SELECT p.oid,p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE n.nspname='public' AND p.proname IN ('adjust_payment','delete_or_reverse_earning','get_my_player_id','get_my_player_profile','invite_player','is_authorized_admin','record_earning','record_payment','setup_player_profile','update_earning','audit_player_changes','set_updated_at')
 LOOP
 IF has_function_privilege('anon',f.oid,'EXECUTE') THEN RAISE EXCEPTION 'Anonymous execution remains: %',f.proname; END IF;
 IF f.proname IN ('audit_player_changes','set_updated_at') THEN
 IF has_function_privilege('authenticated',f.oid,'EXECUTE') THEN RAISE EXCEPTION 'Trigger exposed: %',f.proname; END IF;
 ELSE
 IF NOT has_function_privilege('authenticated',f.oid,'EXECUTE') THEN RAISE EXCEPTION 'Authenticated RPC unavailable: %',f.proname; END IF;
 END IF;
 END LOOP;
 IF NOT EXISTS (SELECT 1 FROM pg_proc WHERE oid='public.set_updated_at()'::regprocedure AND 'search_path=pg_catalog'=ANY(proconfig)) THEN RAISE EXCEPTION 'Trigger search path not hardened'; END IF;
 IF EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname IN ('v_allocation_summary','v_player_financial_summary') AND NOT coalesce('security_invoker=true'=ANY(c.reloptions),false)) THEN RAISE EXCEPTION 'Reporting view not security invoker'; END IF;
END $$;
ROLLBACK;
