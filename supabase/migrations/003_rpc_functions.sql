-- ============================================================================
-- Migration 003: Atomic Financial RPC Functions & Audit Triggers
-- Enforces integer-paise arithmetic, deterministic remainder distribution,
-- idempotency keys, overpayment prevention, and full audit logging.
-- ============================================================================

-- 1. Automatic Audit Trigger for Player Changes
CREATE OR REPLACE FUNCTION public.audit_player_changes()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.audit_logs (admin_id, action, entity_type, entity_id, old_data, new_data)
    VALUES (auth.uid(), 'player_created', 'player', NEW.id, NULL, to_jsonb(NEW));
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    INSERT INTO public.audit_logs (admin_id, action, entity_type, entity_id, old_data, new_data)
    VALUES (
      auth.uid(),
      CASE
        WHEN OLD.is_active IS DISTINCT FROM NEW.is_active AND NEW.is_active THEN 'player_activated'
        WHEN OLD.is_active IS DISTINCT FROM NEW.is_active AND NOT NEW.is_active THEN 'player_deactivated'
        ELSE 'player_updated'
      END,
      'player',
      NEW.id,
      to_jsonb(OLD),
      to_jsonb(NEW)
    );
    RETURN NEW;
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_players ON public.players;
CREATE TRIGGER trg_audit_players
  AFTER INSERT OR UPDATE ON public.players
  FOR EACH ROW EXECUTE FUNCTION public.audit_player_changes();

-- ============================================================================
-- 2. Record Earning Atomically with Deterministic Remainder Allocation
-- ============================================================================
CREATE OR REPLACE FUNCTION public.record_earning(
  p_amount_paise BIGINT,
  p_tournament_name TEXT DEFAULT NULL,
  p_tournament_type TEXT DEFAULT NULL,
  p_description TEXT DEFAULT NULL,
  p_earned_at TIMESTAMPTZ DEFAULT now(),
  p_is_outside_session BOOLEAN DEFAULT false,
  p_idempotency_key TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_existing_id UUID;
  v_earning_id UUID;
  v_player_count INTEGER;
  v_base_share BIGINT;
  v_remainder BIGINT;
  v_idx INTEGER := 0;
  v_share BIGINT;
  v_player RECORD;
  v_allocations JSONB := '[]'::JSONB;
BEGIN
  IF NOT public.is_authorized_admin() THEN
    RAISE EXCEPTION 'Unauthorized: administrator access required';
  END IF;

  IF p_amount_paise IS NULL OR p_amount_paise <= 0 THEN
    RAISE EXCEPTION 'Earning amount must be a positive integer in paise';
  END IF;

  -- Idempotency protection against double clicks / retries
  IF p_idempotency_key IS NOT NULL AND length(trim(p_idempotency_key)) > 0 THEN
    SELECT id INTO v_existing_id
    FROM public.earnings
    WHERE idempotency_key = p_idempotency_key;

    IF v_existing_id IS NOT NULL THEN
      RETURN jsonb_build_object(
        'earning_id', v_existing_id,
        'idempotent_replay', true
      );
    END IF;
  END IF;

  -- Count eligible active players with row share lock for atomic snapshot
  SELECT COUNT(*) INTO v_player_count
  FROM (
    SELECT id
    FROM public.players
    WHERE is_active = true
    ORDER BY created_at ASC, id ASC
    FOR SHARE
  ) active_roster;

  IF v_player_count <= 0 THEN
    RAISE EXCEPTION 'Cannot record earning: at least one active player is required';
  END IF;

  -- Insert earning header
  INSERT INTO public.earnings (
    amount_paise,
    tournament_name,
    tournament_type,
    description,
    earned_at,
    is_outside_session,
    idempotency_key,
    created_by,
    status
  )
  VALUES (
    p_amount_paise,
    NULLIF(trim(COALESCE(p_tournament_name, '')), ''),
    NULLIF(trim(COALESCE(p_tournament_type, '')), ''),
    NULLIF(trim(COALESCE(p_description, '')), ''),
    COALESCE(p_earned_at, now()),
    COALESCE(p_is_outside_session, false),
    NULLIF(trim(COALESCE(p_idempotency_key, '')), ''),
    v_admin_id,
    'active'
  )
  RETURNING id INTO v_earning_id;

  -- Deterministic integer paise division:
  -- First (amount % N) players in (created_at ASC, id ASC) order receive +1 paise.
  v_base_share := p_amount_paise / v_player_count;
  v_remainder := p_amount_paise % v_player_count;

  FOR v_player IN
    SELECT id, name
    FROM public.players
    WHERE is_active = true
    ORDER BY created_at ASC, id ASC
  LOOP
    IF v_idx < v_remainder THEN
      v_share := v_base_share + 1;
    ELSE
      v_share := v_base_share;
    END IF;

    INSERT INTO public.earning_allocations (
      earning_id,
      player_id,
      player_name_snapshot,
      share_paise
    )
    VALUES (
      v_earning_id,
      v_player.id,
      v_player.name,
      v_share
    );

    v_allocations := v_allocations || jsonb_build_object(
      'player_id', v_player.id,
      'player_name', v_player.name,
      'share_paise', v_share
    );

    v_idx := v_idx + 1;
  END LOOP;

  -- Audit log
  INSERT INTO public.audit_logs (admin_id, action, entity_type, entity_id, old_data, new_data)
  VALUES (
    v_admin_id,
    'earning_created',
    'earning',
    v_earning_id,
    NULL,
    jsonb_build_object(
      'amount_paise', p_amount_paise,
      'tournament_name', p_tournament_name,
      'tournament_type', p_tournament_type,
      'earned_at', COALESCE(p_earned_at, now()),
      'is_outside_session', COALESCE(p_is_outside_session, false),
      'eligible_players', v_player_count,
      'allocations', v_allocations
    )
  );

  RETURN jsonb_build_object(
    'earning_id', v_earning_id,
    'idempotent_replay', false,
    'eligible_players', v_player_count,
    'allocations', v_allocations
  );
END;
$$;

-- ============================================================================
-- 3. Update Earning (Recalculates original snapshot allocations safely)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.update_earning(
  p_earning_id UUID,
  p_amount_paise BIGINT,
  p_tournament_name TEXT DEFAULT NULL,
  p_tournament_type TEXT DEFAULT NULL,
  p_description TEXT DEFAULT NULL,
  p_earned_at TIMESTAMPTZ DEFAULT NULL,
  p_is_outside_session BOOLEAN DEFAULT NULL,
  p_force_paid_adjustment BOOLEAN DEFAULT false,
  p_adjustment_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_old_earning public.earnings%ROWTYPE;
  v_total_paid BIGINT := 0;
  v_alloc_count INTEGER := 0;
  v_base_share BIGINT;
  v_remainder BIGINT;
  v_idx INTEGER := 0;
  v_new_share BIGINT;
  v_alloc RECORD;
  v_alloc_paid BIGINT;
  v_excess_paid BIGINT;
  v_old_allocs JSONB;
  v_new_allocs JSONB := '[]'::JSONB;
BEGIN
  IF NOT public.is_authorized_admin() THEN
    RAISE EXCEPTION 'Unauthorized: administrator access required';
  END IF;

  IF p_amount_paise IS NULL OR p_amount_paise <= 0 THEN
    RAISE EXCEPTION 'Earning amount must be a positive integer in paise';
  END IF;

  SELECT * INTO v_old_earning
  FROM public.earnings
  WHERE id = p_earning_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Earning record not found';
  END IF;

  IF v_old_earning.status <> 'active' THEN
    RAISE EXCEPTION 'Cannot edit a reversed or deleted earning';
  END IF;

  -- Check if any payments have been recorded against this earning
  SELECT COALESCE(SUM(pay.amount_paise), 0)::BIGINT INTO v_total_paid
  FROM public.payments pay
  JOIN public.earning_allocations ea ON ea.id = pay.allocation_id
  WHERE ea.earning_id = p_earning_id;

  IF v_total_paid > 0 AND NOT COALESCE(p_force_paid_adjustment, false) THEN
    RAISE EXCEPTION 'PAID_CONFIRMATION_REQUIRED: This earning already has paid dividends. Explicit administrator confirmation and an adjustment reason are required.';
  END IF;

  -- Capture old allocations for audit trail
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'allocation_id', id,
    'player_id', player_id,
    'player_name_snapshot', player_name_snapshot,
    'share_paise', share_paise
  )), '[]'::JSONB) INTO v_old_allocs
  FROM public.earning_allocations
  WHERE earning_id = p_earning_id;

  SELECT COUNT(*) INTO v_alloc_count
  FROM public.earning_allocations
  WHERE earning_id = p_earning_id;

  IF v_alloc_count <= 0 THEN
    RAISE EXCEPTION 'No allocation snapshot found for this earning';
  END IF;

  -- Update earning record
  UPDATE public.earnings
  SET
    amount_paise = p_amount_paise,
    tournament_name = NULLIF(trim(COALESCE(p_tournament_name, '')), ''),
    tournament_type = NULLIF(trim(COALESCE(p_tournament_type, '')), ''),
    description = NULLIF(trim(COALESCE(p_description, '')), ''),
    earned_at = COALESCE(p_earned_at, v_old_earning.earned_at),
    is_outside_session = COALESCE(p_is_outside_session, v_old_earning.is_outside_session)
  WHERE id = p_earning_id;

  -- Recalculate shares strictly across the ORIGINAL eligible player snapshot
  v_base_share := p_amount_paise / v_alloc_count;
  v_remainder := p_amount_paise % v_alloc_count;

  FOR v_alloc IN
    SELECT ea.id, ea.player_id, ea.player_name_snapshot
    FROM public.earning_allocations ea
    JOIN public.players p ON p.id = ea.player_id
    WHERE ea.earning_id = p_earning_id
    ORDER BY p.created_at ASC, p.id ASC
    FOR UPDATE OF ea
  LOOP
    IF v_idx < v_remainder THEN
      v_new_share := v_base_share + 1;
    ELSE
      v_new_share := v_base_share;
    END IF;

    UPDATE public.earning_allocations
    SET share_paise = v_new_share
    WHERE id = v_alloc.id;

    -- If player was already paid more than the new reduced share, record audited adjustment
    SELECT COALESCE(SUM(amount_paise), 0)::BIGINT INTO v_alloc_paid
    FROM public.payments
    WHERE allocation_id = v_alloc.id;

    IF v_alloc_paid > v_new_share THEN
      v_excess_paid := v_alloc_paid - v_new_share;
      INSERT INTO public.payments (
        allocation_id,
        player_id,
        amount_paise,
        is_adjustment,
        payment_date,
        payment_note,
        created_by
      )
      VALUES (
        v_alloc.id,
        v_alloc.player_id,
        -v_excess_paid,
        true,
        now(),
        'Audited adjustment from earning edit: ' || COALESCE(NULLIF(trim(p_adjustment_reason), ''), 'Amount reduced below previously paid dividend'),
        v_admin_id
      );
    END IF;

    v_new_allocs := v_new_allocs || jsonb_build_object(
      'allocation_id', v_alloc.id,
      'player_id', v_alloc.player_id,
      'player_name_snapshot', v_alloc.player_name_snapshot,
      'share_paise', v_new_share
    );

    v_idx := v_idx + 1;
  END LOOP;

  -- Audit log
  INSERT INTO public.audit_logs (admin_id, action, entity_type, entity_id, old_data, new_data)
  VALUES (
    v_admin_id,
    CASE WHEN v_total_paid > 0 THEN 'earning_edited_with_adjustment' ELSE 'earning_updated' END,
    'earning',
    p_earning_id,
    jsonb_build_object(
      'earning', to_jsonb(v_old_earning),
      'allocations', v_old_allocs
    ),
    jsonb_build_object(
      'amount_paise', p_amount_paise,
      'tournament_name', p_tournament_name,
      'tournament_type', p_tournament_type,
      'earned_at', COALESCE(p_earned_at, v_old_earning.earned_at),
      'adjustment_reason', p_adjustment_reason,
      'allocations', v_new_allocs
    )
  );

  RETURN jsonb_build_object(
    'earning_id', p_earning_id,
    'updated', true,
    'had_payments', v_total_paid > 0
  );
END;
$$;

-- ============================================================================
-- 4. Delete or Reverse Earning (Soft-delete / Audited Reversal)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.delete_or_reverse_earning(
  p_earning_id UUID,
  p_confirm_paid_reversal BOOLEAN DEFAULT false,
  p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_earning public.earnings%ROWTYPE;
  v_total_paid BIGINT := 0;
  v_old_allocs JSONB;
  v_alloc RECORD;
BEGIN
  IF NOT public.is_authorized_admin() THEN
    RAISE EXCEPTION 'Unauthorized: administrator access required';
  END IF;

  SELECT * INTO v_earning
  FROM public.earnings
  WHERE id = p_earning_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Earning record not found';
  END IF;

  IF v_earning.status <> 'active' THEN
    RAISE EXCEPTION 'Earning is already reversed or deleted';
  END IF;

  SELECT COALESCE(SUM(pay.amount_paise), 0)::BIGINT INTO v_total_paid
  FROM public.payments pay
  JOIN public.earning_allocations ea ON ea.id = pay.allocation_id
  WHERE ea.earning_id = p_earning_id;

  IF v_total_paid > 0 AND NOT COALESCE(p_confirm_paid_reversal, false) THEN
    RAISE EXCEPTION 'PAID_REVERSAL_REQUIRED: This earning has paid dividends. Administrator confirmation is required to perform an audited reversal.';
  END IF;

  SELECT COALESCE(jsonb_agg(to_jsonb(ea)), '[]'::JSONB) INTO v_old_allocs
  FROM public.earning_allocations ea
  WHERE ea.earning_id = p_earning_id;

  IF v_total_paid > 0 THEN
    -- Controlled audited reversal: keep records, insert offsetting negative adjustment payments
    UPDATE public.earnings
    SET status = 'reversed'
    WHERE id = p_earning_id;

    FOR v_alloc IN
      SELECT
        ea.id AS allocation_id,
        ea.player_id,
        COALESCE(SUM(pay.amount_paise), 0)::BIGINT AS paid_paise
      FROM public.earning_allocations ea
      LEFT JOIN public.payments pay ON pay.allocation_id = ea.id
      WHERE ea.earning_id = p_earning_id
      GROUP BY ea.id, ea.player_id
      HAVING COALESCE(SUM(pay.amount_paise), 0) > 0
    LOOP
      INSERT INTO public.payments (
        allocation_id,
        player_id,
        amount_paise,
        is_adjustment,
        payment_date,
        payment_note,
        created_by
      )
      VALUES (
        v_alloc.allocation_id,
        v_alloc.player_id,
        -v_alloc.paid_paise,
        true,
        now(),
        'Reversal of earning: ' || COALESCE(NULLIF(trim(p_reason), ''), 'Administrator reversed paid earning'),
        v_admin_id
      );
    END LOOP;

    INSERT INTO public.audit_logs (admin_id, action, entity_type, entity_id, old_data, new_data)
    VALUES (
      v_admin_id,
      'earning_reversed',
      'earning',
      p_earning_id,
      jsonb_build_object('earning', to_jsonb(v_earning), 'allocations', v_old_allocs, 'total_paid_paise', v_total_paid),
      jsonb_build_object('status', 'reversed', 'reason', p_reason)
    );

    RETURN jsonb_build_object('earning_id', p_earning_id, 'status', 'reversed');
  ELSE
    -- No payments exist: soft-delete earning and remove unpaid allocations (preserved in audit log)
    UPDATE public.earnings
    SET status = 'deleted'
    WHERE id = p_earning_id;

    DELETE FROM public.earning_allocations
    WHERE earning_id = p_earning_id;

    INSERT INTO public.audit_logs (admin_id, action, entity_type, entity_id, old_data, new_data)
    VALUES (
      v_admin_id,
      'earning_deleted',
      'earning',
      p_earning_id,
      jsonb_build_object('earning', to_jsonb(v_earning), 'allocations', v_old_allocs),
      jsonb_build_object('status', 'deleted', 'reason', p_reason)
    );

    RETURN jsonb_build_object('earning_id', p_earning_id, 'status', 'deleted');
  END IF;
END;
$$;

-- ============================================================================
-- 5. Record Payment (Full or Partial, strict overpayment prevention)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.record_payment(
  p_allocation_id UUID,
  p_amount_paise BIGINT,
  p_payment_date TIMESTAMPTZ DEFAULT now(),
  p_payment_note TEXT DEFAULT NULL,
  p_idempotency_key TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_existing_id UUID;
  v_payment_id UUID;
  v_alloc RECORD;
  v_already_paid BIGINT := 0;
  v_outstanding BIGINT := 0;
BEGIN
  IF NOT public.is_authorized_admin() THEN
    RAISE EXCEPTION 'Unauthorized: administrator access required';
  END IF;

  IF p_amount_paise IS NULL OR p_amount_paise <= 0 THEN
    RAISE EXCEPTION 'Payment amount must be a positive integer in paise';
  END IF;

  IF p_idempotency_key IS NOT NULL AND length(trim(p_idempotency_key)) > 0 THEN
    SELECT id INTO v_existing_id
    FROM public.payments
    WHERE idempotency_key = p_idempotency_key;

    IF v_existing_id IS NOT NULL THEN
      RETURN jsonb_build_object('payment_id', v_existing_id, 'idempotent_replay', true);
    END IF;
  END IF;

  SELECT ea.id, ea.player_id, ea.share_paise, ea.player_name_snapshot, e.status AS earning_status
  INTO v_alloc
  FROM public.earning_allocations ea
  JOIN public.earnings e ON e.id = ea.earning_id
  WHERE ea.id = p_allocation_id
  FOR UPDATE OF ea;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Dividend allocation not found';
  END IF;

  IF v_alloc.earning_status <> 'active' THEN
    RAISE EXCEPTION 'Cannot pay an allocation belonging to a reversed or deleted earning';
  END IF;

  SELECT COALESCE(SUM(amount_paise), 0)::BIGINT INTO v_already_paid
  FROM public.payments
  WHERE allocation_id = p_allocation_id;

  v_outstanding := v_alloc.share_paise - v_already_paid;

  IF v_outstanding <= 0 THEN
    RAISE EXCEPTION 'This dividend allocation is already fully paid';
  END IF;

  IF p_amount_paise > v_outstanding THEN
    RAISE EXCEPTION 'Payment exceeds outstanding balance (% paise remaining)', v_outstanding;
  END IF;

  INSERT INTO public.payments (
    allocation_id,
    player_id,
    amount_paise,
    is_adjustment,
    payment_date,
    payment_note,
    idempotency_key,
    created_by
  )
  VALUES (
    p_allocation_id,
    v_alloc.player_id,
    p_amount_paise,
    false,
    COALESCE(p_payment_date, now()),
    NULLIF(trim(COALESCE(p_payment_note, '')), ''),
    NULLIF(trim(COALESCE(p_idempotency_key, '')), ''),
    v_admin_id
  )
  RETURNING id INTO v_payment_id;

  INSERT INTO public.audit_logs (admin_id, action, entity_type, entity_id, old_data, new_data)
  VALUES (
    v_admin_id,
    CASE WHEN p_amount_paise = v_outstanding THEN 'payment_marked_full' ELSE 'payment_recorded_partial' END,
    'payment',
    v_payment_id,
    jsonb_build_object('allocation_id', p_allocation_id, 'previous_paid_paise', v_already_paid),
    jsonb_build_object(
      'allocation_id', p_allocation_id,
      'player_id', v_alloc.player_id,
      'player_name', v_alloc.player_name_snapshot,
      'amount_paise', p_amount_paise,
      'new_paid_paise', v_already_paid + p_amount_paise,
      'remaining_paise', v_outstanding - p_amount_paise,
      'payment_date', COALESCE(p_payment_date, now()),
      'payment_note', p_payment_note
    )
  );

  RETURN jsonb_build_object(
    'payment_id', v_payment_id,
    'idempotent_replay', false,
    'remaining_paise', v_outstanding - p_amount_paise
  );
END;
$$;

-- ============================================================================
-- 6. Audited Payment Adjustment (Correct payment records safely)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.adjust_payment(
  p_allocation_id UUID,
  p_delta_paise BIGINT,
  p_reason TEXT,
  p_payment_date TIMESTAMPTZ DEFAULT now()
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_alloc RECORD;
  v_current_paid BIGINT := 0;
  v_new_paid BIGINT := 0;
  v_payment_id UUID;
BEGIN
  IF NOT public.is_authorized_admin() THEN
    RAISE EXCEPTION 'Unauthorized: administrator access required';
  END IF;

  IF p_delta_paise IS NULL OR p_delta_paise = 0 THEN
    RAISE EXCEPTION 'Adjustment delta must be non-zero';
  END IF;

  IF p_reason IS NULL OR char_length(trim(p_reason)) < 3 THEN
    RAISE EXCEPTION 'An audit reason is required for payment adjustments';
  END IF;

  SELECT ea.id, ea.player_id, ea.share_paise, e.status AS earning_status
  INTO v_alloc
  FROM public.earning_allocations ea
  JOIN public.earnings e ON e.id = ea.earning_id
  WHERE ea.id = p_allocation_id
  FOR UPDATE OF ea;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Allocation not found';
  END IF;

  SELECT COALESCE(SUM(amount_paise), 0)::BIGINT INTO v_current_paid
  FROM public.payments
  WHERE allocation_id = p_allocation_id;

  v_new_paid := v_current_paid + p_delta_paise;

  IF v_new_paid < 0 THEN
    RAISE EXCEPTION 'Adjustment would result in negative total paid amount';
  END IF;

  IF v_new_paid > v_alloc.share_paise THEN
    RAISE EXCEPTION 'Adjustment would exceed allocated share (% paise)', v_alloc.share_paise;
  END IF;

  INSERT INTO public.payments (
    allocation_id,
    player_id,
    amount_paise,
    is_adjustment,
    payment_date,
    payment_note,
    created_by
  )
  VALUES (
    p_allocation_id,
    v_alloc.player_id,
    p_delta_paise,
    true,
    COALESCE(p_payment_date, now()),
    'Adjustment: ' || trim(p_reason),
    v_admin_id
  )
  RETURNING id INTO v_payment_id;

  INSERT INTO public.audit_logs (admin_id, action, entity_type, entity_id, old_data, new_data)
  VALUES (
    v_admin_id,
    'payment_adjusted',
    'payment',
    v_payment_id,
    jsonb_build_object('allocation_id', p_allocation_id, 'previous_paid_paise', v_current_paid),
    jsonb_build_object('allocation_id', p_allocation_id, 'delta_paise', p_delta_paise, 'new_paid_paise', v_new_paid, 'reason', trim(p_reason))
  );

  RETURN jsonb_build_object(
    'payment_id', v_payment_id,
    'new_paid_paise', v_new_paid
  );
END;
$$;

-- Grant execute permissions to authenticated role only (RLS/admin check enforced inside every function)
GRANT EXECUTE ON FUNCTION public.is_authorized_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_earning(BIGINT, TEXT, TEXT, TEXT, TIMESTAMPTZ, BOOLEAN, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.update_earning(UUID, BIGINT, TEXT, TEXT, TEXT, TIMESTAMPTZ, BOOLEAN, BOOLEAN, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_or_reverse_earning(UUID, BOOLEAN, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_payment(UUID, BIGINT, TIMESTAMPTZ, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.adjust_payment(UUID, BIGINT, TEXT, TIMESTAMPTZ) TO authenticated;
