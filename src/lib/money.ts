import type { Player, SplitPreviewRow } from '@/types/database';

/**
 * Strict integer-paise financial utilities.
 * ZERO JavaScript floating-point arithmetic is used for any monetary calculation.
 * 1 INR (₹1.00) = 100 paise (stored as integer).
 */

/**
 * Parses a user-entered rupee string (e.g., "1000", "333.34", "1,250.5") into integer paise
 * using pure string digit parsing — never parseFloat(x) * 100.
 * Returns null if the input is invalid or negative.
 */
export function parseRupeesToPaise(input: string): number | null {
  const cleaned = input.replace(/[₹,\s]/g, '').trim();
  if (!cleaned) return null;

  // Allow optional leading + or - only when explicitly checking; standard inputs must match digits with up to 2 decimals
  const match = /^(\d+)(?:\.(\d{0,2}))?$/.exec(cleaned);
  if (!match) return null;

  const rupeesPart = BigInt(match[1]);
  const paiseStr = (match[2] ?? '').padEnd(2, '0');
  const paisePart = BigInt(paiseStr);
  const total = rupeesPart * 100n + paisePart;

  if (total > BigInt(Number.MAX_SAFE_INTEGER)) {
    return null;
  }
  return Number(total);
}

/**
 * Parses a signed rupee string (for audited payment adjustments) into integer paise.
 */
export function parseSignedRupeesToPaise(input: string): number | null {
  const cleaned = input.replace(/[₹,\s]/g, '').trim();
  if (!cleaned) return null;
  const isNegative = cleaned.startsWith('-');
  const unsigned = cleaned.replace(/^[+-]/, '');
  const absPaise = parseRupeesToPaise(unsigned);
  if (absPaise === null) return null;
  return isNegative ? -absPaise : absPaise;
}

/**
 * Formats integer paise into Indian Rupee format with exactly 2 decimal places (e.g., ₹1,25,000.00).
 * Uses pure integer division/modulo without floating-point math.
 */
export function formatPaiseToINR(paise: number, showSign = false): string {
  const safe = Math.trunc(paise || 0);
  const isNegative = safe < 0;
  const abs = Math.abs(safe);

  const wholeRupees = Math.floor(abs / 100);
  const remPaise = abs % 100;

  const formattedWhole = formatIndianInteger(wholeRupees);
  const formattedPaise = String(remPaise).padStart(2, '0');

  const prefix = isNegative ? '-₹' : showSign && safe > 0 ? '+₹' : '₹';
  return `${prefix}${formattedWhole}.${formattedPaise}`;
}

/**
 * Formats integer paise into plain numeric string with 2 decimals (e.g., "1000.00") for CSV/XLSX/inputs.
 */
export function paiseToPlainDecimal(paise: number): string {
  const safe = Math.trunc(paise || 0);
  const isNegative = safe < 0;
  const abs = Math.abs(safe);
  const whole = Math.floor(abs / 100);
  const rem = abs % 100;
  return `${isNegative ? '-' : ''}${whole}.${String(rem).padStart(2, '0')}`;
}

/**
 * Formats an integer using the Indian numbering system (e.g., 1234567 -> "12,34,567").
 */
export function formatIndianInteger(value: number): string {
  const s = String(Math.trunc(Math.abs(value)));
  if (s.length <= 3) return s;
  const lastThree = s.slice(-3);
  const rest = s.slice(0, -3);
  const groupedRest = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${groupedRest},${lastThree}`;
}

/**
 * Deterministic equal dividend split matching the PostgreSQL RPC `record_earning`.
 * Players MUST be sorted by (created_at ASC, id ASC).
 * The first (amountPaise % N) players receive baseShare + 1 paise; remaining players receive baseShare.
 * Guarantee: sum(sharePaise) === amountPaise strictly.
 */
export function calculateDeterministicSplit(
  amountPaise: number,
  eligiblePlayers: Pick<Player, 'id' | 'name' | 'free_fire_ign' | 'created_at'>[]
): SplitPreviewRow[] {
  const count = eligiblePlayers.length;
  if (count === 0 || amountPaise <= 0) return [];

  const sorted = [...eligiblePlayers].sort((a, b) => {
    const timeDiff = a.created_at.localeCompare(b.created_at);
    if (timeDiff !== 0) return timeDiff;
    return a.id.localeCompare(b.id);
  });

  const safeAmount = Math.trunc(amountPaise);
  const baseShare = Math.floor(safeAmount / count);
  const remainder = safeAmount % count;

  return sorted.map((player, index) => {
    const extra = index < remainder ? 1 : 0;
    return {
      playerId: player.id,
      playerName: player.name,
      ign: player.free_fire_ign,
      sharePaise: baseShare + extra,
      hasRemainderPaise: extra === 1,
    };
  });
}

/**
 * Integer-safe percentage (rounded to 1 decimal place) for completion metrics.
 */
export function calculateCompletionPercent(paidPaise: number, earnedPaise: number): string {
  if (earnedPaise <= 0) return '0.0%';
  const tenths = Math.round((paidPaise * 1000) / earnedPaise);
  const whole = Math.floor(tenths / 10);
  const dec = tenths % 10;
  return `${Math.min(whole, 100)}.${whole >= 100 ? 0 : dec}%`;
}
