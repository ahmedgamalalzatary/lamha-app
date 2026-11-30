// اللوائح والمكافآت والمخالفات (D5). Owner's answers (2026-11-30): for couriers and suppliers only;
// each record has a regulation (لائحة), a required reason and optional notes; a courier's record
// changes his earnings (فواتيري), a supplier's its statement (D4). The courier fines of Phase 24 moved
// into these records, as penalties.

const cents = (n: number) => Math.round(n * 100) / 100;
const hasCents = (n: number) => Number.isFinite(n) && Math.abs(n * 100 - Math.round(n * 100)) < 1e-6;

export const RECORD_KINDS = ['reward', 'penalty'] as const;
export type RecordKind = (typeof RECORD_KINDS)[number];
export const RECORD_KIND_LABELS: Record<RecordKind, string> = { reward: 'مكافأة', penalty: 'مخالفة' };

/** Who a regulation and its records are for. */
export const RECORD_AUDIENCES = ['driver', 'store'] as const;
export type RecordAudience = (typeof RECORD_AUDIENCES)[number];
export const RECORD_AUDIENCE_LABELS: Record<RecordAudience, string> = { driver: 'مندوب', store: 'مورد' };

export const REGULATION_NAME_LIMIT = 80;
/** The same as Phase 24's fine reason, so every old fine fits. */
export const RECORD_REASON_LIMIT = 200;
export const RECORD_NOTES_LIMIT = 500;
export const RECORD_AMOUNT_MAX = 10_000;

const isAmount = (n: number, min: number) => hasCents(n) && n >= min && n <= RECORD_AMOUNT_MAX;

export interface RegulationInput {
  name: string;
  kind: RecordKind;
  audience: RecordAudience;
  /** Filled in on a new record; 0 means none, the admin types it each time. */
  amount: number;
  /** false is موقوفة: kept on its past records, not offered for new ones. */
  active?: boolean;
}

export function regulationProblem(input: RegulationInput): 'name' | 'kind' | 'audience' | 'amount' | null {
  const name = input.name.trim();
  if (!name || name.length > REGULATION_NAME_LIMIT) return 'name';
  if (!RECORD_KINDS.includes(input.kind)) return 'kind';
  if (!RECORD_AUDIENCES.includes(input.audience)) return 'audience';
  if (!isAmount(input.amount, 0)) return 'amount';
  return null;
}

/** A reward or a penalty on one courier or one supplier. */
export interface RecordInput {
  regulationId: number;
  /** The courier's account, for a courier's regulation. */
  driverId?: number;
  /** The store, for a supplier's regulation. */
  storeId?: number;
  amount: number;
  reason: string;
  notes?: string;
  /** One of his (or the store's) orders. */
  orderId?: number;
  /** A complaint from الشكاوى والاقتراحات, by its number. */
  ticketId?: number;
}

export function recordProblem(input: Pick<RecordInput, 'amount' | 'reason' | 'notes'>): 'amount' | 'reason' | 'notes' | null {
  if (!(input.amount > 0) || !isAmount(input.amount, 0)) return 'amount';
  const reason = input.reason.trim();
  if (!reason || reason.length > RECORD_REASON_LIMIT) return 'reason';
  if ((input.notes ?? '').trim().length > RECORD_NOTES_LIMIT) return 'notes';
  return null;
}

/** A reward adds to the money, a penalty takes off. */
export const signedAmount = (r: { kind: RecordKind; amount: number }) => (r.kind === 'reward' ? r.amount : -r.amount);

export function recordSum(list: readonly { kind: RecordKind; amount: number }[]): { rewards: number; penalties: number; net: number } {
  let rewards = 0;
  let penalties = 0;
  for (const r of list) {
    if (r.kind === 'reward') rewards += r.amount;
    else penalties += r.amount;
  }
  return { rewards: cents(rewards), penalties: cents(penalties), net: cents(rewards - penalties) };
}

// API shapes.

/** اللوائح's row. */
export interface Regulation {
  id: number;
  name: string;
  kind: RecordKind;
  audience: RecordAudience;
  amount: number;
  active: boolean;
  /** How many records use it. */
  uses: number;
  lastUsedAt: string | null;
  createdAt: string;
}

/** GET /v1/admin/regulations: every regulation and the page's cards. */
export interface RegulationsPage {
  regulations: Regulation[];
  cards: {
    activePenalties: number;
    activeRewards: number;
    suspended: number;
    neverUsed: number;
    mostUsed: { id: number; name: string; uses: number } | null;
  };
}

/** A record as the dashboard lists it. */
export interface RewardRecord {
  id: number;
  kind: RecordKind;
  audience: RecordAudience;
  regulation: { id: number; name: string };
  /** The courier or the store; the phone is the courier's. */
  who: { id: number; name: string; phone: string | null };
  amount: number;
  reason: string;
  notes: string | null;
  order: { id: number; code: string } | null;
  ticket: { id: number } | null;
  /** The admin who added it; null for a fine moved from Phase 24 without one. */
  by: { id: number; name: string } | null;
  /** D6: settled by the courier's التصفير: it can no longer change. */
  settled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface RecordTotals {
  rewards: number;
  penalties: number;
  count: number;
}

/** GET /v1/admin/records?from=&to=&q=&kind=&audience=: the records in the period and the page's numbers. */
export interface RecordsPage {
  days: { from: string; to: string };
  records: RewardRecord[];
  /** Over every record found, not only those listed. */
  totals: Record<RecordAudience, RecordTotals>;
  /** The couriers and suppliers with most penalties, most first. */
  mostPenalized: { audience: RecordAudience; id: number; name: string; count: number; amount: number }[];
  /** The regulations used most in the period. */
  mostUsed: { id: number; name: string; kind: RecordKind; uses: number }[];
}

/** A line of the courier's or the supplier's own list (فواتيري, the statement). */
export interface OwnRecord {
  id: number;
  kind: RecordKind;
  regulation: string;
  amount: number;
  reason: string;
  order: { id: number; code: string } | null;
  createdAt: string;
}
