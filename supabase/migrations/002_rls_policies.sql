-- ============================================================================
-- Migration 002: Row Level Security (RLS) Policies
-- Strictly restricts all financial data to authorized administrators only.
-- ============================================================================

-- Helper function to verify current authenticated user is an authorized admin
CREATE OR REPLACE FUNCTION public.is_authorized_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.admin_users
    WHERE user_id = auth.uid()
  );
$$;

-- Enable RLS on every application table
ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.players ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.earnings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.earning_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- admin_users: authenticated admin can read their own record only
DROP POLICY IF EXISTS "admin_users_select_self" ON public.admin_users;
CREATE POLICY "admin_users_select_self" ON public.admin_users
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

-- app_settings: authorized admin read & update
DROP POLICY IF EXISTS "app_settings_admin_select" ON public.app_settings;
CREATE POLICY "app_settings_admin_select" ON public.app_settings
  FOR SELECT TO authenticated
  USING (public.is_authorized_admin());

DROP POLICY IF EXISTS "app_settings_admin_update" ON public.app_settings;
CREATE POLICY "app_settings_admin_update" ON public.app_settings
  FOR UPDATE TO authenticated
  USING (public.is_authorized_admin())
  WITH CHECK (public.is_authorized_admin());

-- players: authorized admin full access (no DELETE policy to prevent accidental historical loss)
DROP POLICY IF EXISTS "players_admin_select" ON public.players;
CREATE POLICY "players_admin_select" ON public.players
  FOR SELECT TO authenticated
  USING (public.is_authorized_admin());

DROP POLICY IF EXISTS "players_admin_insert" ON public.players;
CREATE POLICY "players_admin_insert" ON public.players
  FOR INSERT TO authenticated
  WITH CHECK (public.is_authorized_admin());

DROP POLICY IF EXISTS "players_admin_update" ON public.players;
CREATE POLICY "players_admin_update" ON public.players
  FOR UPDATE TO authenticated
  USING (public.is_authorized_admin())
  WITH CHECK (public.is_authorized_admin());

-- earnings: authorized admin SELECT only directly; mutations go through atomic RPC functions
DROP POLICY IF EXISTS "earnings_admin_select" ON public.earnings;
CREATE POLICY "earnings_admin_select" ON public.earnings
  FOR SELECT TO authenticated
  USING (public.is_authorized_admin());

-- earning_allocations: authorized admin SELECT only directly; mutations go through atomic RPC functions
DROP POLICY IF EXISTS "allocations_admin_select" ON public.earning_allocations;
CREATE POLICY "allocations_admin_select" ON public.earning_allocations
  FOR SELECT TO authenticated
  USING (public.is_authorized_admin());

-- payments: authorized admin SELECT only directly; mutations go through atomic RPC functions
DROP POLICY IF EXISTS "payments_admin_select" ON public.payments;
CREATE POLICY "payments_admin_select" ON public.payments
  FOR SELECT TO authenticated
  USING (public.is_authorized_admin());

-- audit_logs: authorized admin SELECT only (append-only via RPC/triggers)
DROP POLICY IF EXISTS "audit_logs_admin_select" ON public.audit_logs;
CREATE POLICY "audit_logs_admin_select" ON public.audit_logs
  FOR SELECT TO authenticated
  USING (public.is_authorized_admin());

-- Revoke anonymous access explicitly
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM anon;
