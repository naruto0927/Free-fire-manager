import { supabase } from '@/lib/supabase';
import type {
  AllocationSummary,
  AppSettings,
  AuditLog,
  Earning,
  Payment,
  Player,
  PlayerFinancialSummary,
  PlayerDeduction,
} from '@/types/database';

// ============================================================================
// Players API
// ============================================================================
export async function fetchPlayers(): Promise<Player[]> {
  const { data, error } = await supabase
    .from('players')
    .select('*')
    .order('is_active', { ascending: false })
    .order('created_at', { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []) as Player[];
}

export async function fetchActivePlayers(): Promise<Player[]> {
  const { data, error } = await supabase
    .from('players')
    .select('*')
    .eq('is_active', true)
    .order('created_at', { ascending: true })
    .order('id', { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []) as Player[];
}


// Losses use the immutable allocation roster, not today's active squad.
// Raw shares/payment RPCs remain unchanged; signed balances are derived.
async function fetchLossShares(): Promise<Map<string, number>> {
  const earnings = await fetchEarnings();
  const losses = earnings.filter(e => e.tournament_result === 'lost' && (e.entry_fee_paise ?? 0) > 0);
  const result = new Map<string, number>();
  if (!losses.length) return result;
  const { data, error } = await supabase.from('v_allocation_summary').select('allocation_id,earning_id,player_id').in('earning_id', losses.map(e => e.id)).order('player_id').order('allocation_id');
  if (error) throw new Error(error.message);
  for (const e of losses) {
    const roster = (data ?? []).filter(a => a.earning_id === e.id);
    const fee = e.entry_fee_paise ?? 0;
    if (!roster.length) continue;
    roster.forEach((a, i) => result.set(a.allocation_id, Math.floor(fee / roster.length) + (i < fee % roster.length ? 1 : 0)));
  }
  return result;
}

export async function fetchPlayerDeductions(): Promise<PlayerDeduction[]> {
  const rows: PlayerDeduction[] = [];
  for (let offset=0; ; offset+=500) {
    const {data,error}=await supabase.from('player_deductions').select('*').order('id').range(offset,offset+499);
    if(error) throw new Error(error.message);
    rows.push(...((data ?? []) as PlayerDeduction[]));
    if((data ?? []).length<500) return rows;
  }
}
export async function deductPlayerPending(playerId:string, amountPaise:number, reason:string, requestId:string) {
  const {error}=await supabase.rpc('deduct_player_pending',{p_player_id:playerId,p_amount_paise:amountPaise,p_reason:reason,p_request_id:requestId});
  if(error) throw new Error(error.message);
}

export async function fetchPlayerFinancialSummaries(): Promise<PlayerFinancialSummary[]> {
  const { data, error } = await supabase
    .from('v_player_financial_summary')
    .select('*')
    .order('is_active', { ascending: false })
    .order('total_earned_paise', { ascending: false });
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as PlayerFinancialSummary[];
  const allocations = await fetchAllocations();
  const losses = new Map<string, number>();
  for (const a of allocations) losses.set(a.player_id, (losses.get(a.player_id) ?? 0) + (a.loss_paise ?? 0) + (a.deduction_paise ?? 0));
  return rows.map(p => ({...p, pending_paise: p.total_earned_paise - p.total_paid_paise - (losses.get(p.player_id) ?? 0)}));
}

export async function createPlayer(payload: {
  name: string;
  free_fire_ign?: string;
  free_fire_uid?: string;
  notes?: string;
}): Promise<Player> {
  const { data, error } = await supabase
    .from('players')
    .insert({
      name: payload.name.trim(),
      free_fire_ign: payload.free_fire_ign?.trim() || null,
      free_fire_uid: payload.free_fire_uid?.trim() || null,
      notes: payload.notes?.trim() || null,
      is_active: true,
    })
    .select()
    .single();
  if (error) throw new Error(error.message);
  return data as Player;
}

export async function updatePlayer(
  playerId: string,
  payload: {
    name?: string;
    free_fire_ign?: string | null;
    free_fire_uid?: string | null;
    notes?: string | null;
    is_active?: boolean;
  }
): Promise<Player> {
  const { data, error } = await supabase
    .from('players')
    .update(payload)
    .eq('id', playerId)
    .select()
    .single();
  if (error) throw new Error(error.message);
  return data as Player;
}

// ============================================================================
// Earnings & Allocations API
// ============================================================================
export async function fetchEarnings(options?: {
  startISO?: string;
  endISO?: string;
  includeInactive?: boolean;
}): Promise<Earning[]> {
  let query = supabase
    .from('earnings')
    .select('*')
    .order('earned_at', { ascending: false });

  if (!options?.includeInactive) {
    query = query.eq('status', 'active');
  }
  if (options?.startISO) {
    query = query.gte('earned_at', options.startISO);
  }
  if (options?.endISO) {
    query = query.lte('earned_at', options.endISO);
  }

  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return (data ?? []) as Earning[];
}

export async function recordEarningRPC(params: {
  amountPaise: number;
  tournamentName?: string;
  tournamentType?: string;
  description?: string;
  earnedAtISO: string;
  isOutsideSession: boolean;
  idempotencyKey: string;
}) {
  const { data, error } = await supabase.rpc('record_earning', {
    p_amount_paise: params.amountPaise,
    p_tournament_name: params.tournamentName || null,
    p_tournament_type: params.tournamentType || null,
    p_description: params.description || null,
    p_earned_at: params.earnedAtISO,
    p_is_outside_session: params.isOutsideSession,
    p_idempotency_key: params.idempotencyKey,
  });
  if (error) throw new Error(error.message);
  return data;
}

export async function updateEarningRPC(params: {
  earningId: string;
  amountPaise: number;
  tournamentName?: string;
  tournamentType?: string;
  description?: string;
  earnedAtISO: string;
  isOutsideSession: boolean;
  forcePaidAdjustment?: boolean;
  adjustmentReason?: string;
}) {
  const { data, error } = await supabase.rpc('update_earning', {
    p_earning_id: params.earningId,
    p_amount_paise: params.amountPaise,
    p_tournament_name: params.tournamentName || null,
    p_tournament_type: params.tournamentType || null,
    p_description: params.description || null,
    p_earned_at: params.earnedAtISO,
    p_is_outside_session: params.isOutsideSession,
    p_force_paid_adjustment: Boolean(params.forcePaidAdjustment),
    p_adjustment_reason: params.adjustmentReason || null,
  });
  if (error) throw new Error(error.message);
  return data;
}

export async function deleteOrReverseEarningRPC(params: {
  earningId: string;
  confirmPaidReversal?: boolean;
  reason?: string;
}) {
  const { data, error } = await supabase.rpc('delete_or_reverse_earning', {
    p_earning_id: params.earningId,
    p_confirm_paid_reversal: Boolean(params.confirmPaidReversal),
    p_reason: params.reason || null,
  });
  if (error) throw new Error(error.message);
  return data;
}

export async function fetchAllocations(options?: {
  earningId?: string;
  playerId?: string;
  startISO?: string;
  endISO?: string;
  includeReversed?: boolean;
}): Promise<AllocationSummary[]> {
  let query = supabase
    .from('v_allocation_summary')
    .select('*')
    .order('earned_at', { ascending: false });

  if (options?.earningId) {
    query = query.eq('earning_id', options.earningId);
  }
  if (options?.playerId) {
    query = query.eq('player_id', options.playerId);
  }
  if (options?.startISO) {
    query = query.gte('earned_at', options.startISO);
  }
  if (options?.endISO) {
    query = query.lte('earned_at', options.endISO);
  }
  if (!options?.includeReversed) {
    query = query.eq('earning_status', 'active');
  }

  const { data, error } = await query;
  if (error) throw new Error(error.message);
  const [losses, deductions] = await Promise.all([fetchLossShares(),fetchPlayerDeductions()]);
  const byAllocation = new Map<string,number>();
  for(const d of deductions) byAllocation.set(d.allocation_id,(byAllocation.get(d.allocation_id) ?? 0)+d.amount_paise);
  return ((data ?? []) as AllocationSummary[]).map(a => {
    const loss = losses.get(a.allocation_id) ?? 0;
    const deduction=byAllocation.get(a.allocation_id) ?? 0;
    return {...a, loss_paise: loss, deduction_paise: deduction, pending_paise: a.pending_paise - loss - deduction};
  });
}

// ============================================================================
// Payments API
// ============================================================================
export async function fetchPayments(options?: {
  allocationId?: string;
  playerId?: string;
  startISO?: string;
  endISO?: string;
}): Promise<Payment[]> {
  let query = supabase
    .from('payments')
    .select('*')
    .order('payment_date', { ascending: false });

  if (options?.allocationId) {
    query = query.eq('allocation_id', options.allocationId);
  }
  if (options?.playerId) {
    query = query.eq('player_id', options.playerId);
  }
  if (options?.startISO) {
    query = query.gte('payment_date', options.startISO);
  }
  if (options?.endISO) {
    query = query.lte('payment_date', options.endISO);
  }

  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return (data ?? []) as Payment[];
}

export async function recordPaymentRPC(params: {
  allocationId: string;
  amountPaise: number;
  paymentDateISO: string;
  paymentNote?: string;
  idempotencyKey: string;
}) {
  const { data, error } = await supabase.rpc('record_payment', {
    p_allocation_id: params.allocationId,
    p_amount_paise: params.amountPaise,
    p_payment_date: params.paymentDateISO,
    p_payment_note: params.paymentNote || null,
    p_idempotency_key: params.idempotencyKey,
  });
  if (error) throw new Error(error.message);
  return data;
}

export async function adjustPaymentRPC(params: {
  allocationId: string;
  deltaPaise: number;
  reason: string;
  paymentDateISO?: string;
}) {
  const { data, error } = await supabase.rpc('adjust_payment', {
    p_allocation_id: params.allocationId,
    p_delta_paise: params.deltaPaise,
    p_reason: params.reason,
    p_payment_date: params.paymentDateISO || new Date().toISOString(),
  });
  if (error) throw new Error(error.message);
  return data;
}

// ============================================================================
// Settings & Audit Logs API
// ============================================================================
export async function fetchAppSettings(): Promise<AppSettings> {
  const { data, error } = await supabase
    .from('app_settings')
    .select('*')
    .eq('id', 1)
    .single();
  if (error) {
    return {
      id: 1,
      currency_code: 'INR',
      timezone: 'Asia/Kolkata',
      window_start_hour: 12,
      window_end_hour: 24,
      updated_at: new Date().toISOString(),
      updated_by: null,
    };
  }
  return data as AppSettings;
}

export async function updateAppSettings(payload: {
  window_start_hour: number;
  window_end_hour: number;
}): Promise<AppSettings> {
  const { data, error } = await supabase
    .from('app_settings')
    .update({
      window_start_hour: payload.window_start_hour,
      window_end_hour: payload.window_end_hour,
    })
    .eq('id', 1)
    .select()
    .single();
  if (error) throw new Error(error.message);
  return data as AppSettings;
}

export async function fetchAuditLogs(limit = 50): Promise<AuditLog[]> {
  const { data, error } = await supabase
    .from('audit_logs')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  return (data ?? []) as AuditLog[];
}

export async function recordTournamentRPC(params: {
  prizeMoneyPaise: number; entryFeePaise: number; result: 'won' | 'lost';
  position: number | null; tournamentName?: string; tournamentType?: string;
  description?: string; earnedAtISO: string; isOutsideSession: boolean; idempotencyKey: string;
  standingsPath?: string; certificatePath?: string;
}) {
  const {data,error} = await supabase.rpc('record_tournament', {
    p_prize_money_paise: params.prizeMoneyPaise, p_entry_fee_paise: params.entryFeePaise,
    p_tournament_result: params.result, p_position: params.position,
    p_standings_path: params.standingsPath || null, p_certificate_path: params.certificatePath || null,
    p_tournament_name: params.tournamentName || null, p_tournament_type: params.tournamentType || null,
    p_description: params.description || null, p_earned_at: params.earnedAtISO,
    p_is_outside_session: params.isOutsideSession, p_idempotency_key: params.idempotencyKey
  });
  if(error) throw new Error(error.message);
  return data;
}

export async function updateTournamentRPC(params: {
  earningId: string; prizeMoneyPaise: number; entryFeePaise: number; result: 'won' | 'lost';
  position: number | null; tournamentName?: string; tournamentType?: string; description?: string;
  earnedAtISO: string; isOutsideSession: boolean; forcePaidAdjustment?: boolean;
  adjustmentReason?: string; standingsPath?: string | null; certificatePath?: string | null;
}) {
  const {data,error} = await supabase.rpc('update_tournament', {
    p_earning_id: params.earningId, p_prize_money_paise: params.prizeMoneyPaise,
    p_entry_fee_paise: params.entryFeePaise, p_tournament_result: params.result,
    p_position: params.position, p_standings_path: params.standingsPath ?? null,
    p_certificate_path: params.certificatePath ?? null,
    p_tournament_name: params.tournamentName || null, p_tournament_type: params.tournamentType || null,
    p_description: params.description || null, p_earned_at: params.earnedAtISO,
    p_is_outside_session: params.isOutsideSession, p_force_paid_adjustment: Boolean(params.forcePaidAdjustment),
    p_adjustment_reason: params.adjustmentReason || null
  });
  if(error) throw new Error(error.message);
  return data;
}
