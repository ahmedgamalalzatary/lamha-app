// جدول مسافات التوصيل (C1, item 12): the admin's table of distance rows prices delivery for the stores
// that use it (stores.uses_tiers): what the captain earns, what the customer pays, a service fee and a
// discount off the customer's fee. Other stores, and every store while the table is empty, keep the
// old rule (deliveryFeeFor). Not for "ابعت أي حاجة" (its own prices) nor pickups (no fee).
import { type DeliveryFeeRule, deliveryFeeFor } from './order.js';

const cents = (n: number) => Math.round(n * 100) / 100;
const hasCents = (n: number) => Number.isFinite(n) && Math.abs(n * 100 - Math.round(n * 100)) < 1e-6;

/** A row: from km (in) to km (out; the last row's is in). */
export interface DeliveryTier {
  fromKm: number;
  toKm: number;
  /** تكلفة الكابتن: what the captain earns, whatever his own rule. */
  driverAmount: number;
  /** تكلفة العميل: the fee before the discount. */
  clientFee: number;
  /** رسوم الخدمة: on top of the fee; a free delivery never waives it. */
  serviceFee: number;
  /** الخصم: an amount off the customer's fee, paid by the app; null for none. */
  discount: number | null;
}

export const TIER_LIMITS = { km: 1000, money: 10_000, rows: 100 } as const;

/** The row whose range holds `km`; nearer than the first row, the first; farther than the last, the last. */
export function tierFor(km: number, tiers: readonly DeliveryTier[]): DeliveryTier | null {
  if (!tiers.length) return null;
  const sorted = [...tiers].sort((a, b) => a.fromKm - b.fromKm);
  const last = sorted[sorted.length - 1]!;
  if (km >= last.toKm) return last;
  return sorted.find((t) => km < t.toKm) ?? last;
}

/** What a row asks: the fee before and after its discount, the service fee and the captain's amount. */
export function tierPrice(tier: DeliveryTier): { usualFee: number; fee: number; serviceFee: number; driverAmount: number } {
  return { usualFee: tier.clientFee, fee: cents(tier.clientFee - (tier.discount ?? 0)), serviceFee: tier.serviceFee, driverAmount: tier.driverAmount };
}

export type TierProblem = 'range' | 'gap' | 'overlap' | 'discount' | 'amount' | 'many';

/**
 * The first bad row, in the order given: each row from < to, each starting where the one before ended
 * (no gap, no overlap), amounts in whole piasters, the discount at most the customer's fee.
 */
export function tiersProblem(tiers: readonly DeliveryTier[]): { row: number; problem: TierProblem } | null {
  if (tiers.length > TIER_LIMITS.rows) return { row: TIER_LIMITS.rows, problem: 'many' };
  const money = (n: number) => hasCents(n) && n >= 0 && n <= TIER_LIMITS.money;
  const km = (n: number) => hasCents(n) && n >= 0 && n <= TIER_LIMITS.km;
  for (const [i, t] of tiers.entries()) {
    if (!km(t.fromKm) || !km(t.toKm) || t.fromKm >= t.toKm) return { row: i, problem: 'range' };
    if (!money(t.driverAmount) || !money(t.clientFee) || !money(t.serviceFee)) return { row: i, problem: 'amount' };
    if (t.discount !== null && (!hasCents(t.discount) || t.discount < 0 || t.discount > t.clientFee)) return { row: i, problem: 'discount' };
    const before = tiers[i - 1];
    if (before && t.fromKm > before.toKm) return { row: i, problem: 'gap' };
    if (before && t.fromKm < before.toKm) return { row: i, problem: 'overlap' };
  }
  return null;
}

/** A delivery's price: the row's for a store on the table, else the old rule (no service fee). */
export interface DeliveryPrice {
  /** Before any discount: struck through in the bill when it differs. */
  usualFee: number;
  /** After the row's discount, before a store's free delivery. */
  fee: number;
  serviceFee: number;
  tier: DeliveryTier | null;
}

export function deliveryPrice(km: number, usesTiers: boolean, rule: DeliveryFeeRule, tiers: readonly DeliveryTier[]): DeliveryPrice {
  const tier = usesTiers ? tierFor(km, tiers) : null;
  if (tier) {
    const { usualFee, fee, serviceFee } = tierPrice(tier);
    return { usualFee, fee, serviceFee, tier };
  }
  const fee = deliveryFeeFor(km, rule);
  return { usualFee: fee, fee, serviceFee: 0, tier: null };
}

/** The fee on a store card: to the customer's spot, or without one the nearest row's (the old rule's base fee). */
export function listFee(km: number | null, usesTiers: boolean, rule: DeliveryFeeRule, tiers: readonly DeliveryTier[]): number {
  if (km !== null) return deliveryPrice(km, usesTiers, rule, tiers).fee;
  const nearest = usesTiers ? tierFor(0, tiers) : null;
  return nearest ? tierPrice(nearest).fee : rule.baseFee;
}

/** GET /v1/admin/settings/delivery-tiers: the table in order, and how many stores use it. */
export interface DeliveryTiersSettings {
  tiers: DeliveryTier[];
  storesOn: number;
  storesTotal: number;
}

/** PUT /v1/admin/settings/delivery-tiers: the whole table, in order. */
export interface DeliveryTiersInput {
  tiers: DeliveryTier[];
}

/** POST /v1/admin/settings/delivery-tiers/stores: every store on the table, or none. */
export interface DeliveryTiersStoresInput {
  on: boolean;
}
