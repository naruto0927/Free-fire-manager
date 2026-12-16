export type EarningStatus = 'active' | 'reversed' | 'deleted';
export type PaymentStatus = 'pending' | 'partially_paid' | 'paid' | 'reversed';

export interface AppSettings {
  id: number;
  currency_code: string;
  timezone: string;
  window_start_hour: number;
  window_end_hour: number;
  updated_at: string;
  updated_by: string | null;
}

export interface Player {
  id: string;
  name: string;
  free_fire_ign: string | null;
  free_fire_uid: string | null;
  notes: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface PlayerFinancialSummary {
  player_id: string;
  name: string;
  free_fire_ign: string | null;
  free_fire_uid: string | null;
  notes: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  total_earned_paise: number;
  total_paid_paise: number;
  pending_paise: number;
  tournaments_participated: number;
}

export interface Earning {
  prize_money_paise?: number | null;
  entry_fee_paise?: number | null;
  team_net_paise?: number;
  tournament_result?: 'won' | 'lost' | 'unknown';
  position?: number | null;
  standings_path?: string | null;
  certificate_path?: string | null;
  id: string;
  amount_paise: number;
  tournament_name: string | null;
  tournament_type: string | null;
  description: string | null;
  earned_at: string;
  is_outside_session: boolean;
  idempotency_key: string | null;
  created_at: string;
  updated_at: string;
  created_by: string | null;
  status: EarningStatus;
}

export interface EarningAllocation {
  id: string;
  earning_id: string;
  player_id: string;
  player_name_snapshot: string;
  share_paise: number;
  created_at: string;
}

export interface AllocationSummary {
  loss_paise?: number;
  deduction_paise?: number;
  allocation_id: string;
  earning_id: string;
  player_id: string;
  player_name_snapshot: string;
  current_player_name: string;
  free_fire_ign: string | null;
  player_is_active: boolean;
  tournament_name: string | null;
  tournament_type: string | null;
  earned_at: string;
  is_outside_session: boolean;
  earning_status: EarningStatus;
  share_paise: number;
  paid_paise: number;
  pending_paise: number;
  payment_status: PaymentStatus;
  created_at: string;
}

export interface Payment {
  id: string;
  allocation_id: string;
  player_id: string;
  amount_paise: number;
  is_adjustment: boolean;
  payment_date: string;
  payment_note: string | null;
  idempotency_key: string | null;
  created_at: string;
  created_by: string | null;
}

export interface AuditLog {
  id: string;
  admin_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  old_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null;
  created_at: string;
}

export type DateRangePreset =
  | 'today'
  | 'yesterday'
  | 'last_7_days'
  | 'last_30_days'
  | 'this_month'
  | 'previous_month'
  | 'custom';

export interface SplitPreviewRow {
  playerId: string;
  playerName: string;
  ign: string | null;
  sharePaise: number;
  hasRemainderPaise: boolean;
}

export interface PlayerDeduction { id:string; allocation_id:string; amount_paise:number; reason:string; request_id:string; created_at:string; created_by:string; }
