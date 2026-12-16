-- Additive foundation: legacy amount_paise remains the distributable amount.
-- NULL prize/fee on historical rows means the original breakdown is unknown.
BEGIN;
ALTER TABLE public.earnings
 ADD COLUMN prize_money_paise bigint,
 ADD COLUMN entry_fee_paise bigint,
 ADD COLUMN tournament_result text NOT NULL DEFAULT 'unknown',
 ADD COLUMN position integer,
 ADD COLUMN standings_path text,
 ADD COLUMN certificate_path text,
 ADD COLUMN telegram_message_id bigint,
 ADD COLUMN telegram_channel_id bigint,
 ADD CONSTRAINT tournament_result_valid CHECK (tournament_result IN ('won','lost','unknown')),
 ADD CONSTRAINT tournament_position_valid CHECK (position IS NULL OR position > 0),
 ADD CONSTRAINT tournament_amounts_valid CHECK (
 (tournament_result = 'unknown' AND prize_money_paise IS NULL AND entry_fee_paise IS NULL)
 OR (tournament_result IN ('won','lost') AND prize_money_paise IS NOT NULL AND entry_fee_paise IS NOT NULL
 AND prize_money_paise >= 0 AND entry_fee_paise >= 0
 AND (tournament_result <> 'lost' OR prize_money_paise = 0)
 AND (tournament_result <> 'won' OR prize_money_paise > 0)
 AND amount_paise = greatest(prize_money_paise - entry_fee_paise,0))
 );
-- Zero allocations are needed for losses and break-even records.
ALTER TABLE public.earnings DROP CONSTRAINT earnings_amount_paise_check;
ALTER TABLE public.earnings ADD CONSTRAINT earnings_amount_paise_check CHECK (amount_paise >= 0);
ALTER TABLE public.earnings ADD COLUMN team_net_paise bigint GENERATED ALWAYS AS
 (CASE WHEN tournament_result = 'unknown' THEN amount_paise ELSE prize_money_paise - entry_fee_paise END) STORED;
CREATE TABLE public.viewer_users (
 user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.viewer_users ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.viewer_users FROM anon, authenticated;
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC;
GRANT USAGE ON SCHEMA private TO authenticated;
CREATE FUNCTION private.is_authorized_viewer() RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
 SELECT EXISTS (SELECT 1 FROM public.viewer_users WHERE user_id = auth.uid());
 $$;
REVOKE ALL ON FUNCTION private.is_authorized_viewer() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.is_authorized_viewer() TO authenticated;
CREATE FUNCTION public.is_authorized_viewer() RETURNS boolean
 LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
 SELECT private.is_authorized_viewer();
 $$;
REVOKE ALL ON FUNCTION public.is_authorized_viewer() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_authorized_viewer() TO authenticated;
CREATE POLICY viewer_read_players ON public.players FOR SELECT TO authenticated USING (private.is_authorized_viewer());
CREATE POLICY viewer_read_earnings ON public.earnings FOR SELECT TO authenticated USING (private.is_authorized_viewer());
CREATE POLICY viewer_read_allocations ON public.earning_allocations FOR SELECT TO authenticated USING (private.is_authorized_viewer());
CREATE POLICY viewer_read_payments ON public.payments FOR SELECT TO authenticated USING (private.is_authorized_viewer());
-- Existing write policies and admin-only RPC checks remain unchanged.
COMMIT;
