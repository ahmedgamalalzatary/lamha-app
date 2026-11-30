// حق التطبيق per product and category (D3, docs/phases.md "Dashboard updates"). [Owner, 2026-11-30]
// The most specific one wins: the product, then its category (and a sub-category's main category),
// then the supplier, then the global percent. Worked out per line and fixed on the order when placed.
import type { Payout, PayoutOption } from './order.js';

const cents = (n: number) => Math.round(n * 100) / 100;

export type CommissionSource = 'product' | 'category' | 'main_category' | 'store' | 'global';

export interface CommissionLevels {
  product: number | null;
  category: number | null;
  /** A sub-category's main category; null for a main category. */
  mainCategory: number | null;
  store: number | null;
  global: number;
}

/** The percent a line pays and where it comes from; an empty level is passed over, 0 is not. */
export function resolvePercent(l: CommissionLevels): { percent: number; from: CommissionSource } {
  if (l.product !== null) return { percent: l.product, from: 'product' };
  if (l.category !== null) return { percent: l.category, from: 'category' };
  if (l.mainCategory !== null) return { percent: l.mainCategory, from: 'main_category' };
  if (l.store !== null) return { percent: l.store, from: 'store' };
  return { percent: l.global, from: 'global' };
}

const FOLLOWS: Record<Exclude<CommissionSource, 'product'>, string> = {
  category: 'يتبع القسم',
  main_category: 'يتبع القسم الرئيسي',
  store: 'يتبع المورد',
  global: 'يتبع النسبة العامة',
};

/** What an empty field follows: "يتبع القسم ٪15". */
export const commissionHint = (r: { percent: number; from: CommissionSource }) => `${r.from === 'product' ? '' : FOLLOWS[r.from]} ٪${r.percent}`.trim();

/** null (inherit) or 0 to 100 with two decimals at most. */
export function isAppPercent(v: unknown): v is number | null {
  if (v === null) return true;
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 100 && Math.abs(v * 100 - Math.round(v * 100)) < 1e-6;
}

export interface PayoutLineInput {
  /** What the line is worth before the store's own discounts: its price, plus what the app pays off it. */
  gross: number;
  percent: number;
}

/**
 * The app's share line by line (D3). The discounts the store pays (the code, a free delivery) are
 * spread over the lines by their size, so the lines' bases add up to the order's `base`. The order's
 * share is the lines' exact sum, rounded once (the same as one percent on the whole when all lines
 * share it); the lines are rounded to cents with the leftover put on the biggest one.
 */
export function linesPayout(lines: readonly PayoutLineInput[], base: number, option: PayoutOption): { lines: { base: number; appShare: number }[]; payout: Payout } {
  const gross = lines.reduce((n, l) => n + l.gross, 0);
  const exact = lines.map((l) => {
    const b = gross > 0 ? (l.gross * base) / gross : 0;
    return { base: b, app: option === 'fee_only' ? 0 : (b * l.percent) / 100 };
  });
  const appShare = cents(exact.reduce((n, l) => n + l.app, 0));
  const out = exact.map((l) => ({ base: cents(l.base), appShare: cents(l.app) }));
  const drift = cents(appShare - out.reduce((n, l) => n + l.appShare, 0));
  if (drift !== 0 && out.length) {
    const biggest = out.reduce((best, l, i) => (l.base > out[best]!.base ? i : best), 0);
    out[biggest]!.appShare = cents(out[biggest]!.appShare + drift);
  }
  const storeGets = cents(base - appShare);
  return { lines: out, payout: { appShare, storeGets, storeFromDriver: option === 'nothing' ? 0 : storeGets } };
}

/** GET /v1/admin/stores/:id/commissions: every level's own percent, null where it inherits. Admins only. */
export interface StoreCommissions {
  global: number;
  store: number | null;
  categories: { id: number; parentId: number | null; appPercent: number | null }[];
  products: { id: number; categoryId: number; appPercent: number | null }[];
}

/** PUT /v1/admin/products/:id/app-percent and /v1/admin/categories/:id/app-percent */
export interface AppPercentInput {
  appPercent: number | null;
}
