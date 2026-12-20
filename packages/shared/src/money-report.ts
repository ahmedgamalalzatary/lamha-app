// النقاط والمحافظ (D17, docs/phases.md "Dashboard updates"): who can redeem points now, a customer's
// points history, the points settings' checks and preview, the wallets, the top top-ups and every
// wallet movement. [Derived] "Can redeem now" is a balance at or over the minimum (and above 0); a
// top-up is an admin addition; movements and top-ups count in the period they were made.
import type { ReportCustomer } from './customer-report.js';
import { formatMoney } from './format.js';
import { earnBase, pointsEarned, type PointsReason, type PointsSettings, pointsWorth } from './points.js';
import type { ReportPeriod } from './report.js';
import type { WalletKind, WalletReason } from './wallet.js';

/** The settings page's example order. */
export const POINTS_EXAMPLE = 200;
/** Over this share of the order back in points, the page warns (a high rate) [Derived]. */
export const POINTS_HIGH_RETURN = 10;

export const POINTS_LIMITS = { earnEveryMax: 100_000, pointValueMax: 1000, minimumMax: 1_000_000 } as const;

export type PointsDraft = Record<keyof PointsSettings, string>;

/** Each field's problem as the page says it, or null; the form saves only with none. */
export function pointsDraftProblems(d: PointsDraft): Record<keyof PointsSettings, string | null> {
  const earn = d.earnEvery.trim();
  const value = d.pointValue.trim();
  const min = d.minimum.trim();
  const out: Record<keyof PointsSettings, string | null> = { earnEvery: null, pointValue: null, minimum: null };
  if (!/^\d+(\.\d{1,2})?$/.test(earn) || !(Number(earn) > 0)) out.earnEvery = 'اكتب مبلغ أكبر من صفر، برقمين عشريين على الأكتر';
  else if (Number(earn) > POINTS_LIMITS.earnEveryMax) out.earnEvery = `أقصى حاجة ${POINTS_LIMITS.earnEveryMax.toLocaleString('en')} ج.م`;
  if (!/^\d+(\.\d{1,4})?$/.test(value)) out.pointValue = 'اكتب قيمة صفر أو أكتر، بأربع أرقام عشرية على الأكتر';
  else if (Number(value) > POINTS_LIMITS.pointValueMax) out.pointValue = `أقصى حاجة ${POINTS_LIMITS.pointValueMax} ج.م`;
  else if (!out.earnEvery && Number(value) >= Number(earn)) out.pointValue = 'قيمة النقطة لازم تكون أقل من المبلغ اللي بيكسبها، وإلا العميل ياخد أكتر من اللي دفعه';
  if (!/^\d+$/.test(min)) out.minimum = 'اكتب عدد نقاط صحيح، صفر أو أكتر';
  else if (Number(min) > POINTS_LIMITS.minimumMax) out.minimum = `أقصى حاجة ${POINTS_LIMITS.minimumMax.toLocaleString('en')} نقطة`;
  return out;
}

/** The rule in words, for the preview before saving. */
export function pointsPreview(rules: PointsSettings, example = POINTS_EXAMPLE): { lines: string[]; returnPercent: number; high: boolean } {
  const earned = pointsEarned(earnBase(example, 0), rules.earnEvery);
  const returnPercent = rules.earnEvery > 0 ? Math.round((rules.pointValue / rules.earnEvery) * 1000) / 10 : 0;
  const toMinimum = Math.round(rules.minimum * rules.earnEvery * 100) / 100;
  return {
    lines: [
      `طلب بـ ${formatMoney(example)} يكسب ${earned} نقطة، قيمتها ${formatMoney(pointsWorth(earned, rules.pointValue))}`,
      `كل ${formatMoney(rules.earnEvery)} من المنتجات = نقطة، والنقطة بـ ${formatMoney(rules.pointValue)}: يرجع للعميل ${returnPercent}٪ من مشترياته`,
      rules.minimum > 0
        ? `يستبدل من ${rules.minimum} نقطة (${formatMoney(pointsWorth(rules.minimum, rules.pointValue))})، يعني بعد مشتريات ${formatMoney(toMinimum)} تقريباً`
        : 'يستبدل أي عدد نقاط',
    ],
    returnPercent,
    high: returnPercent > POINTS_HIGH_RETURN,
  };
}

/** Whether a balance can be spent now. */
export const canRedeem = (balance: number, minimum: number) => balance > 0 && balance >= minimum;

/** GET /v1/admin/points/redeemable */
export interface RedeemableReport {
  settings: PointsSettings;
  rows: (ReportCustomer & { balance: number; worth: number })[];
}

/** GET /v1/admin/customers/:id/points: one customer's history, newest first. */
export interface PointsHistory {
  customer: ReportCustomer;
  balance: number;
  worth: number;
  entries: { id: number; at: string; kind: WalletKind; reason: PointsReason; points: number; note: string; orderCode: string | null; by: string | null }[];
}

export const POINTS_REASON_LABELS: Record<PointsReason, string> = { order: 'طلب', refund: 'طلب اترفض أو اتلغى', admin: 'الإدارة', invite_reward: 'مكافأة دعوة', game: 'جائزة وصّلها' };

export const WALLET_REASON_LABELS: Record<WalletReason, string> = {
  admin: 'الإدارة',
  order: 'دفع طلب',
  refund: 'رجوع فلوس طلب',
  invite_reward: 'مكافأة دعوة',
  invite_welcome: 'هدية الترحيب',
  invite_expired: 'انتهاء فلوس الدعوة',
  game: 'جائزة وصّلها',
  change: 'باقي فلوس طلب',
};

export const WALLET_KIND_LABELS: Record<WalletKind, string> = { add: 'إضافة', deduct: 'خصم' };

/** GET /v1/admin/wallets?from=&to= */
export interface WalletsReport {
  days: ReportPeriod;
  /** Every live customer's balance together. */
  total: number;
  /** Customers holding money, the most first. */
  rows: (ReportCustomer & { balance: number; lastMove: string | null })[];
  /** Admin additions in the period, per customer, the most first. */
  topUps: (ReportCustomer & { added: number; times: number })[];
}

/** GET /v1/admin/wallets/movements?from=&to=&kind=&reason= */
export interface WalletMovements {
  days: ReportPeriod;
  rows: {
    id: number;
    at: string;
    customer: { id: number; name: string; phone: string };
    kind: WalletKind;
    reason: WalletReason;
    amount: number;
    note: string;
    orderCode: string | null;
    /** The admin who made it; null for the app's own. */
    by: string | null;
  }[];
}
