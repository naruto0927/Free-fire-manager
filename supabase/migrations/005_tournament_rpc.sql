BEGIN;
CREATE OR REPLACE FUNCTION public.record_tournament(
  p_prize_money_paise BIGINT,
  p_entry_fee_paise BIGINT,
  p_tournament_result TEXT,
  p_position INTEGER DEFAULT NULL,
  p_standings_path TEXT DEFAULT NULL,
  p_certificate_path TEXT DEFAULT NULL,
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
  p_amount_paise BIGINT;
  v_existing_id UUID;
  v_earning_id UUID;
  v_player_count INTEGER;
  v_roster UUID[];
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

  IF p_prize_money_paise IS NULL OR p_entry_fee_paise IS NULL OR p_prize_money_paise < 0 OR p_entry_fee_paise < 0 OR p_tournament_result IS NULL OR p_tournament_result NOT IN ('won','lost') OR (p_tournament_result = 'lost' AND p_prize_money_paise <> 0) OR (p_tournament_result = 'won' AND p_prize_money_paise <= 0) OR (p_position IS NOT NULL AND p_position <= 0) THEN
    RAISE EXCEPTION 'Invalid tournament amounts, result or position';
  END IF;
  p_amount_paise := greatest(p_prize_money_paise - p_entry_fee_paise, 0);

  p_idempotency_key := nullif(trim(p_idempotency_key),'');
  -- Idempotency protection against double clicks / retries
  IF p_idempotency_key IS NOT NULL AND length(trim(p_idempotency_key)) > 0 THEN
    PERFORM pg_advisory_xact_lock(hashtextextended(p_idempotency_key, 0));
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
  SELECT array_agg(id ORDER BY created_at,id) INTO v_roster
  FROM (SELECT id,created_at FROM public.players WHERE is_active=true ORDER BY created_at,id FOR SHARE) active_roster;
  v_player_count := coalesce(cardinality(v_roster),0);

  IF v_player_count <= 0 THEN
    RAISE EXCEPTION 'Cannot record earning: at least one active player is required';
  END IF;

  -- Insert earning header
  INSERT INTO public.earnings (
    amount_paise, prize_money_paise, entry_fee_paise, tournament_result, position, standings_path, certificate_path,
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
    p_amount_paise, p_prize_money_paise, p_entry_fee_paise, p_tournament_result, p_position, p_standings_path, p_certificate_path,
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
    WHERE id = ANY(v_roster)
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
      'prize_money_paise', p_prize_money_paise, 'entry_fee_paise', p_entry_fee_paise, 'tournament_result', p_tournament_result, 'position', p_position,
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


CREATE OR REPLACE FUNCTION public.update_tournament(
  p_earning_id UUID,
  p_prize_money_paise BIGINT,
  p_entry_fee_paise BIGINT,
  p_tournament_result TEXT,
  p_position INTEGER DEFAULT NULL,
  p_standings_path TEXT DEFAULT NULL,
  p_certificate_path TEXT DEFAULT NULL,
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
  p_amount_paise BIGINT;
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

  IF p_prize_money_paise IS NULL OR p_entry_fee_paise IS NULL OR p_prize_money_paise < 0 OR p_entry_fee_paise < 0 OR p_tournament_result IS NULL OR p_tournament_result NOT IN ('won','lost') OR (p_tournament_result = 'lost' AND p_prize_money_paise <> 0) OR (p_tournament_result = 'won' AND p_prize_money_paise <= 0) OR (p_position IS NOT NULL AND p_position <= 0) THEN
    RAISE EXCEPTION 'Invalid tournament amounts, result or position';
  END IF;
  p_amount_paise := greatest(p_prize_money_paise - p_entry_fee_paise, 0);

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

  PERFORM id FROM public.earning_allocations WHERE earning_id = p_earning_id ORDER BY id FOR UPDATE;
  -- Check if any payments have been recorded against this earning
  SELECT COALESCE(SUM(pay.amount_paise), 0)::BIGINT INTO v_total_paid
  FROM public.payments pay
  JOIN public.earning_allocations ea ON ea.id = pay.allocation_id
  WHERE ea.earning_id = p_earning_id;

  IF v_total_paid > 0 AND p_amount_paise <> v_old_earning.amount_paise AND (NOT COALESCE(p_force_paid_adjustment, false) OR length(trim(coalesce(p_adjustment_reason,''))) < 3) THEN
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
    prize_money_paise = p_prize_money_paise, entry_fee_paise = p_entry_fee_paise, tournament_result = p_tournament_result, position = p_position, standings_path = p_standings_path, certificate_path = p_certificate_path,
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
      'prize_money_paise', p_prize_money_paise, 'entry_fee_paise', p_entry_fee_paise, 'tournament_result', p_tournament_result, 'position', p_position,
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


REVOKE ALL ON FUNCTION public.record_tournament(bigint,bigint,text,integer,text,text,text,text,text,timestamptz,boolean,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_tournament(bigint,bigint,text,integer,text,text,text,text,text,timestamptz,boolean,text) TO authenticated;
REVOKE ALL ON FUNCTION public.update_tournament(uuid,bigint,bigint,text,integer,text,text,text,text,text,timestamptz,boolean,boolean,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_tournament(uuid,bigint,bigint,text,integer,text,text,text,text,text,timestamptz,boolean,boolean,text) TO authenticated;
COMMIT;
