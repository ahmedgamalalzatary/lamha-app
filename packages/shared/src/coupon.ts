// The coupons page rebuilt (D12, docs/phases.md "Dashboard updates"): each code's status, what an
// incomplete one is missing, the customers linked to it (pasted phone numbers), its orders, and the
// add / edit page's side summary. [Owner, 2026-11-30] A "new customer" code is for customers with no
// delivered order yet. [Derived] A code's status is switched off, then not started, ended, used up,
// or active; the warnings are no end date, a percentage with no cap, and a list with nobody on it.
import { normalizePhone, isEgyptianMobile } from './format.js';
import type { OrderStatus } from './enums.js';
import type { CouponAudience, CouponKind, PaidBy } from './offers.js';

export const COUPON_AUDIENCE_LABELS: Record<CouponAudience, string> = {
  all: 'كل العملاء',
  new: 'العملاء الجدد',
  listed: 'عملاء محددين',
};

export const COUPON_STATUSES = ['active', 'scheduled', 'ended', 'used_up', 'off'] as const;
export type CouponStatus = (typeof COUPON_STATUSES)[number];

export const COUPON_STATUS_LABELS: Record<CouponStatus, string> = {
  active: 'نشط',
  scheduled: 'لسه ما بدأش',
  ended: 'منتهي',
  used_up: 'مستنفد',
  off: 'متوقف',
};

/** How many numbers one paste may link [Owner, 2026-11-30]. */
export const COUPON_PHONES_MAX = 2000;

export function couponStatus(c: { active: boolean; startsAt: string | null; endsAt: string | null; totalLimit: number | null; used: number }, now: Date): CouponStatus {
  const t = now.getTime();
  if (!c.active) return 'off';
  if (c.startsAt && Date.parse(c.startsAt) > t) return 'scheduled';
  if (c.endsAt && Date.parse(c.endsAt) < t) return 'ended';
  if (c.totalLimit !== null && c.used >= c.totalLimit) return 'used_up';
  return 'active';
}

/** What an incomplete code is missing, as the page says it. */
export function couponWarnings(c: { kind: CouponKind; maxDiscount: number | null; endsAt: string | null; audience: CouponAudience; customers: number }): string[] {
  const out: string[] = [];
  if (!c.endsAt) out.push('من غير تاريخ انتهاء');
  if (c.kind === 'percent' && c.maxDiscount === null) out.push('نسبة من غير حد أقصى للخصم');
  if (c.audience === 'listed' && c.customers === 0) out.push('لعملاء محددين ومفيش عملاء مربوطين');
  return out;
}

/**
 * The mobile numbers in text pasted from Excel or WhatsApp: one per line or cell, or separated by
 * commas, semicolons or spaces, written any way (+20, 0020, Arabic digits). Each number once, in the
 * order found; what has digits but is not a mobile is listed as invalid.
 */
export function parsePhones(text: string): { phones: string[]; invalid: string[] } {
  const phones: string[] = [];
  const invalid: string[] = [];
  const take = (token: string) => {
    const phone = normalizePhone(token);
    if (!phones.includes(phone)) phones.push(phone);
  };
  for (const raw of text.split(/[\n\r,;،\t]+/)) {
    const token = raw.trim();
    if (!/[\d٠-٩۰-۹]/.test(token)) continue;
    if (isEgyptianMobile(token)) {
      take(token);
      continue;
    }
    for (const piece of token.split(/\s+/)) {
      if (!/[\d٠-٩۰-۹]/.test(piece)) continue;
      if (isEgyptianMobile(piece)) take(piece);
      else if (!invalid.includes(piece)) invalid.push(piece);
    }
  }
  return { phones, invalid };
}

/** The add / edit page's side summary, one line each. */
export function couponSummary(c: {
  kind: CouponKind;
  value: number;
  maxDiscount: number | null;
  minOrder: number;
  perCustomer: number;
  totalLimit: number | null;
  audience: CouponAudience;
  storeName: string | null;
  paidBy: PaidBy;
  /** "YYYY-MM-DD", or "" for none. */
  endsOn: string;
}): string[] {
  const discount = c.kind === 'percent' ? `خصم ${c.value}٪${c.maxDiscount === null ? '' : ` بحد أقصى ${c.maxDiscount} ج.م`}` : `خصم ${c.value} ج.م`;
  const uses = `${c.perCustomer === 1 ? 'مرة' : `${c.perCustomer} مرات`} لكل عميل، ${c.totalLimit === null ? 'من غير حد إجمالي' : `و${c.totalLimit} مرة في الإجمالي`}`;
  return [
    discount,
    c.minOrder > 0 ? `على طلبات من ${c.minOrder} ج.م` : 'على أي طلب',
    c.storeName ? `في ${c.storeName} بس` : 'في كل المتاجر',
    c.audience === 'new' ? 'للعملاء الجدد (لسه ما استلموش طلب)' : c.audience === 'listed' ? 'للعملاء المربوطين بيه بس' : 'لكل العملاء',
    uses,
    c.paidBy === 'app' ? 'التطبيق يتحمل الخصم' : 'المورد يتحمل الخصم',
    c.endsOn ? `صالح حتى ${c.endsOn}` : 'من غير تاريخ انتهاء',
  ];
}

/** GET|POST /v1/admin/coupons/:id/customers: a customer linked to a code. */
export interface CouponCustomer {
  id: number;
  name: string;
  phone: string;
  /** 🔔 */
  canNotify: boolean;
  /** Their uses on orders that still stand. */
  used: number;
}

/** POST /v1/admin/coupons/:id/customers { text }: what the paste did. */
export interface CouponLinkResult {
  added: number;
  /** Already linked. */
  already: number;
  /** Mobile numbers with no customer account. */
  unknown: string[];
  /** Not mobile numbers. */
  invalid: string[];
}

/** GET /v1/admin/coupons/:id/orders: طلبات الكوبون. */
export interface CouponOrders {
  /** Orders that still stand (not rejected or cancelled), and what the code took off them. */
  uses: number;
  discount: number;
  rows: { id: number; code: string; at: string; customer: { name: string; phone: string }; store: string; status: OrderStatus; discount: number; total: number }[];
}
