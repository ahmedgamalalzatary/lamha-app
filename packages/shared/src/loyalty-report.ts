// العملاء الأوفياء لكل مورد (D15, docs/phases.md "Dashboard updates"): one supplier's customers in a
// period, each in the segments its fixed rules give, with their rating and complaints.
// [Derived] The list is the customers who placed an order with the supplier in the period, and the
// lapsed ones (متسرب). Orders, deliveries, spend, cancellations, ratings and complaints count orders
// placed in the period; "the last 30 / 60 days" end on the period's last day. A customer may be in
// more than one segment.
import type { ReportCustomer } from './customer-report.js';
import type { ReportPeriod } from './report.js';

export const LOYALTY_SEGMENTS = ['new', 'repeat', 'vip', 'troubled', 'lapsed'] as const;
export type LoyaltySegment = (typeof LOYALTY_SEGMENTS)[number];

export const LOYALTY_SEGMENT_LABELS: Record<LoyaltySegment, string> = {
  new: 'جديد',
  repeat: 'متكرر',
  vip: 'VIP',
  troubled: 'متعثر',
  lapsed: 'متسرب',
};

export const NEW_DAYS = 30;
export const REPEAT_DELIVERED = 3;
export const VIP_SHARE = 0.1;
export const VIP_ORDERS = 5;
export const LOW_STARS = 2;
export const LAPSED_DAYS = 60;

/** The rules, as the page shows them. */
export const LOYALTY_RULES: Record<LoyaltySegment, string> = {
  new: `جديد: أول طلب له من المورد في آخر ${NEW_DAYS} يوم`,
  repeat: `متكرر: ${REPEAT_DELIVERED} طلبات أو أكتر اتسلمت في الفترة`,
  vip: `VIP: من أعلى ${VIP_SHARE * 100}٪ في المشتريات في الفترة، وطلب ${VIP_ORDERS} مرات أو أكتر`,
  troubled: `متعثر: طلب اتلغى أو اترفض، أو اشتكى من طلب، أو قيّم ${LOW_STARS} نجوم أو أقل، في الفترة`,
  lapsed: `متسرب: طلب قبل كده ومطلبش من المورد في آخر ${LAPSED_DAYS} يوم`,
};

/** What the rules read for one customer with the supplier. */
export interface LoyaltyFacts {
  /** "YYYY-MM-DD", Cairo: the first and last order with the supplier, up to the period's end. */
  firstOrder: string;
  lastOrder: string;
  /** Placed in the period. */
  orders: number;
  delivered: number;
  spent: number;
  /** Cancelled or rejected. */
  cancelled: number;
  /** Complaints about these orders. */
  complaints: number;
  /** The lowest stars they gave these orders; null for none. */
  lowestStars: number | null;
}

const shift = (day: string, n: number) => {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};

/** Each customer's segments, in LOYALTY_SEGMENTS order; `end` is the period's last day. */
export function loyaltySegments(rows: LoyaltyFacts[], end: string): LoyaltySegment[][] {
  const newFrom = shift(end, -(NEW_DAYS - 1));
  const quietFrom = shift(end, -(LAPSED_DAYS - 1));
  const spenders = rows.filter((r) => r.spent > 0).sort((a, b) => b.spent - a.spent);
  // The top 10% by spend, at least one; a tie at the line is in too.
  const line = spenders.length ? spenders[Math.max(1, Math.ceil(spenders.length * VIP_SHARE)) - 1]!.spent : Infinity;
  return rows.map((r) => {
    const out: LoyaltySegment[] = [];
    if (r.firstOrder >= newFrom && r.firstOrder <= end) out.push('new');
    if (r.delivered >= REPEAT_DELIVERED) out.push('repeat');
    if (r.spent > 0 && r.spent >= line && r.orders >= VIP_ORDERS) out.push('vip');
    if (r.cancelled > 0 || r.complaints > 0 || (r.lowestStars !== null && r.lowestStars <= LOW_STARS)) out.push('troubled');
    if (r.lastOrder < quietFrom) out.push('lapsed');
    return out;
  });
}

export interface LoyaltyRow extends ReportCustomer {
  firstOrder: string;
  lastOrder: string;
  orders: number;
  delivered: number;
  cancelled: number;
  spent: number;
  /** Their average stars for the supplier in the period; null for none. */
  rating: number | null;
  ratings: number;
  complaints: number;
  segments: LoyaltySegment[];
}

/** GET /v1/admin/reports/loyal-customers?storeId=&from=&to= */
export interface LoyaltyReport {
  days: ReportPeriod;
  store: { id: number; name: string };
  counts: Record<LoyaltySegment, number>;
  rows: LoyaltyRow[];
}
