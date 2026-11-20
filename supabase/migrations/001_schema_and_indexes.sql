-- ============================================================================
-- Migration 001: Core Schema, Constraints, Indexes, and Reporting Views
-- Project: Free Fire MAX – Squad Earnings Manager
-- Currency: INR stored strictly as BIGINT paise (1 INR = 100 paise)
-- Timezone: Asia/Kolkata (IST)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Authorized Admin Allowlist (strict single/admin-only enforcement for RLS)
CREATE TABLE IF NOT EXISTS public.admin_users (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Application Settings (single-row config)
CREATE TABLE IF NOT EXISTS public.app_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  currency_code TEXT NOT NULL DEFAULT 'INR',
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  window_start_hour INTEGER NOT NULL DEFAULT 12 CHECK (window_start_hour >= 0 AND window_start_hour <= 23),
  window_end_hour INTEGER NOT NULL DEFAULT 24 CHECK (window_end_hour >= 1 AND window_end_hour <= 24 AND window_end_hour > window_start_hour),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by UUID REFERENCES auth.users(id)
);

INSERT INTO public.app_settings (id, currency_code, timezone, window_start_hour, window_end_hour)
VALUES (1, 'INR', 'Asia/Kolkata', 12, 24)
ON CONFLICT (id) DO NOTHING;

-- 3. Players Table
CREATE TABLE IF NOT EXISTS public.players (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL CHECK (char_length(trim(name)) > 0),
  free_fire_ign TEXT,
  free_fire_uid TEXT,
  notes TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4. Earnings Table (monetary amounts in BIGINT paise; never floating-point)
CREATE TABLE IF NOT EXISTS public.earnings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
  tournament_name TEXT,
  tournament_type TEXT,
  description TEXT,
  earned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  is_outside_session BOOLEAN NOT NULL DEFAULT false,
  idempotency_key TEXT UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by UUID REFERENCES auth.users(id),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'reversed', 'deleted'))
);

-- 5. Earning Allocations Table (immutable snapshot of eligible players at entry time)
CREATE TABLE IF NOT EXISTS public.earning_allocations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  earning_id UUID NOT NULL REFERENCES public.earnings(id) ON DELETE RESTRICT,
  player_id UUID NOT NULL REFERENCES public.players(id) ON DELETE RESTRICT,
  player_name_snapshot TEXT NOT NULL,
  share_paise BIGINT NOT NULL CHECK (share_paise >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (earning_id, player_id)
);

-- 6. Payments Table (supports full payments, partial payments, and audited negative adjustments)
CREATE TABLE IF NOT EXISTS public.payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  allocation_id UUID NOT NULL REFERENCES public.earning_allocations(id) ON DELETE RESTRICT,
  player_id UUID NOT NULL REFERENCES public.players(id) ON DELETE RESTRICT,
  amount_paise BIGINT NOT NULL CHECK (amount_paise <> 0),
  is_adjustment BOOLEAN NOT NULL DEFAULT false,
  payment_date TIMESTAMPTZ NOT NULL DEFAULT now(),
  payment_note TEXT,
  idempotency_key TEXT UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by UUID REFERENCES auth.users(id)
);

-- 7. Audit Logs Table
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id UUID REFERENCES auth.users(id),
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id UUID,
  old_data JSONB,
  new_data JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================================
-- Automatic updated_at Trigger
-- ============================================================================
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_players_updated_at ON public.players;
CREATE TRIGGER trg_players_updated_at
  BEFORE UPDATE ON public.players
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_earnings_updated_at ON public.earnings;
CREATE TRIGGER trg_earnings_updated_at
  BEFORE UPDATE ON public.earnings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_app_settings_updated_at ON public.app_settings;
CREATE TRIGGER trg_app_settings_updated_at
  BEFORE UPDATE ON public.app_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- Performance Indexes
-- ============================================================================
CREATE INDEX IF NOT EXISTS idx_players_active_created ON public.players (is_active, created_at ASC, id ASC);
CREATE INDEX IF NOT EXISTS idx_earnings_earned_at ON public.earnings (earned_at DESC);
CREATE INDEX IF NOT EXISTS idx_earnings_status_earned_at ON public.earnings (status, earned_at DESC);
CREATE INDEX IF NOT EXISTS idx_earnings_tournament_name ON public.earnings (tournament_name);
CREATE INDEX IF NOT EXISTS idx_allocations_earning_id ON public.earning_allocations (earning_id);
CREATE INDEX IF NOT EXISTS idx_allocations_player_id ON public.earning_allocations (player_id);
CREATE INDEX IF NOT EXISTS idx_payments_allocation_id ON public.payments (allocation_id);
CREATE INDEX IF NOT EXISTS idx_payments_player_id ON public.payments (player_id);
CREATE INDEX IF NOT EXISTS idx_payments_payment_date ON public.payments (payment_date DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON public.audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON public.audit_logs (entity_type, entity_id);

-- ============================================================================
-- Reporting Views (security_invoker = true so RLS is strictly enforced)
-- ============================================================================
CREATE OR REPLACE VIEW public.v_allocation_summary
WITH (security_invoker = true)
AS
SELECT
  ea.id AS allocation_id,
  ea.earning_id,
  ea.player_id,
  ea.player_name_snapshot,
  p.name AS current_player_name,
  p.free_fire_ign,
  p.is_active AS player_is_active,
  e.tournament_name,
  e.tournament_type,
  e.earned_at,
  e.is_outside_session,
  e.status AS earning_status,
  ea.share_paise,
  COALESCE(SUM(pay.amount_paise), 0)::BIGINT AS paid_paise,
  GREATEST(ea.share_paise - COALESCE(SUM(pay.amount_paise), 0), 0)::BIGINT AS pending_paise,
  CASE
    WHEN e.status <> 'active' THEN 'reversed'
    WHEN COALESCE(SUM(pay.amount_paise), 0) >= ea.share_paise AND ea.share_paise > 0 THEN 'paid'
    WHEN COALESCE(SUM(pay.amount_paise), 0) > 0 THEN 'partially_paid'
    ELSE 'pending'
  END AS payment_status,
  ea.created_at
FROM public.earning_allocations ea
JOIN public.earnings e ON e.id = ea.earning_id
JOIN public.players p ON p.id = ea.player_id
LEFT JOIN public.payments pay ON pay.allocation_id = ea.id
GROUP BY
  ea.id, ea.earning_id, ea.player_id, ea.player_name_snapshot,
  p.name, p.free_fire_ign, p.is_active,
  e.tournament_name, e.tournament_type, e.earned_at, e.is_outside_session, e.status,
  ea.share_paise, ea.created_at;

CREATE OR REPLACE VIEW public.v_player_financial_summary
WITH (security_invoker = true)
AS
SELECT
  p.id AS player_id,
  p.name,
  p.free_fire_ign,
  p.free_fire_uid,
  p.notes,
  p.is_active,
  p.created_at,
  p.updated_at,
  COALESCE(SUM(CASE WHEN e.status = 'active' THEN ea.share_paise ELSE 0 END), 0)::BIGINT AS total_earned_paise,
  COALESCE(pay_agg.total_paid_paise, 0)::BIGINT AS total_paid_paise,
  GREATEST(
    COALESCE(SUM(CASE WHEN e.status = 'active' THEN ea.share_paise ELSE 0 END), 0)
    - COALESCE(pay_agg.total_paid_paise, 0),
    0
  )::BIGINT AS pending_paise,
  COUNT(DISTINCT CASE WHEN e.status = 'active' THEN ea.earning_id END)::INTEGER AS tournaments_participated
FROM public.players p
LEFT JOIN public.earning_allocations ea ON ea.player_id = p.id
LEFT JOIN public.earnings e ON e.id = ea.earning_id
LEFT JOIN (
  SELECT
    pay.player_id,
    COALESCE(SUM(pay.amount_paise), 0)::BIGINT AS total_paid_paise
  FROM public.payments pay
  JOIN public.earning_allocations ea2 ON ea2.id = pay.allocation_id
  JOIN public.earnings e2 ON e2.id = ea2.earning_id
  WHERE e2.status = 'active'
  GROUP BY pay.player_id
) pay_agg ON pay_agg.player_id = p.id
GROUP BY
  p.id, p.name, p.free_fire_ign, p.free_fire_uid, p.notes,
  p.is_active, p.created_at, p.updated_at, pay_agg.total_paid_paise;
