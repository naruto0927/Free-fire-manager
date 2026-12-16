BEGIN;
ALTER VIEW public.v_allocation_summary SET (security_invoker = true);
ALTER VIEW public.v_player_financial_summary SET (security_invoker = true);
REVOKE ALL ON public.v_allocation_summary, public.v_player_financial_summary FROM PUBLIC, anon;
GRANT SELECT ON public.v_allocation_summary, public.v_player_financial_summary TO authenticated;
COMMIT;
