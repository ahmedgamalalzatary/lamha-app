// Cancelled and rejected orders (D1, docs/phases.md "Dashboard updates"): who is responsible, why,
// and at which stage. The reports (D8) read them. [Owner, 2026-11-30] The admin cancels from الطلبات,
// the customer only while قيد المراجعة, the store must pick a reason to reject, and the pharmacy's
// 30 minutes record their own reason. [Open] The reasons' wording is ours.
import type { OrderStatus } from './enums.js';
import type { Locale } from './format.js';

export const CANCEL_PARTIES = ['customer', 'supplier', 'courier', 'operations'] as const;
export type CancelParty = (typeof CANCEL_PARTIES)[number];

export const CANCEL_PARTY_LABELS: Record<CancelParty, string> = {
  customer: 'العميل',
  supplier: 'المورد',
  courier: 'المندوب',
  operations: 'التشغيل',
};

const REASONS = {
  // The customer, in the app.
  changed_mind: { ar: 'غيرت رأيي', en: 'I changed my mind' },
  ordered_by_mistake: { ar: 'طلبت بالغلط', en: 'I ordered by mistake' },
  too_slow: { ar: 'الطلب اتأخر', en: 'It is taking too long' },
  wrong_details: { ar: 'العنوان أو رقم الموبايل غلط', en: 'The address or phone is wrong' },
  better_offer: { ar: 'لقيت عرض أحسن', en: 'I found a better offer' },
  // The store, when it rejects.
  item_unavailable: { ar: 'صنف أو أكتر مش متاح', en: 'An item is not available' },
  store_closing: { ar: 'المحل قافل أو هيقفل', en: 'The store is closed or closing' },
  too_busy: { ar: 'ضغط شغل كبير', en: 'Too busy right now' },
  too_far: { ar: 'العنوان بعيد', en: 'The address is too far' },
  // The dashboard.
  customer_request: { ar: 'العميل طلب الإلغاء', en: 'The customer asked to cancel' },
  customer_unreachable: { ar: 'العميل مش بيرد', en: 'The customer does not answer' },
  store_unavailable: { ar: 'المورد مش متاح', en: 'The supplier is not available' },
  store_delay: { ar: 'تأخير من المورد', en: 'The supplier is late' },
  no_courier: { ar: 'مفيش مندوب متاح', en: 'No courier available' },
  courier_delay: { ar: 'تأخير من المندوب', en: 'The courier is late' },
  duplicate: { ar: 'طلب مكرر', en: 'Duplicate order' },
  fake_order: { ar: 'طلب وهمي', en: 'Fake order' },
  // Set by the app itself.
  approval_expired: { ar: 'انتهت مهلة الموافقة', en: 'The approval time ran out' },
  price_declined: { ar: 'العميل رفض السعر', en: 'The customer declined the price' },
  other: { ar: 'غير ذلك', en: 'Other' },
} as const satisfies Record<string, Record<Locale, string>>;

export type CancelReason = keyof typeof REASONS;
export const CANCEL_REASONS = Object.keys(REASONS) as CancelReason[];

/** The customer's list in the app ("إلغاء الطلب"). */
export const CUSTOMER_CANCEL_REASONS = ['changed_mind', 'ordered_by_mistake', 'too_slow', 'wrong_details', 'better_offer', 'other'] as const satisfies readonly CancelReason[];
/** The store's list when it rejects (the app and /partner). */
export const STORE_REJECT_REASONS = ['item_unavailable', 'store_closing', 'too_busy', 'too_far', 'other'] as const satisfies readonly CancelReason[];
/** The dashboard's list (الطلبات › إلغاء الطلب). */
export const ADMIN_CANCEL_REASONS = [
  'customer_request',
  'customer_unreachable',
  'store_unavailable',
  'store_delay',
  'no_courier',
  'courier_delay',
  'duplicate',
  'fake_order',
  'other',
] as const satisfies readonly CancelReason[];

/** The note: what "غير ذلك" was, or the admin's own words. */
export const CANCEL_NOTE_LIMIT = 200;

/** A reason's words; an order cancelled before reasons were kept has none. */
export function cancelReasonLabel(reason: CancelReason | null, locale: Locale = 'ar'): string {
  if (reason === null) return locale === 'ar' ? 'بدون سبب' : 'No reason';
  return REASONS[reason][locale];
}

export const isCancelReason = (v: unknown): v is CancelReason => typeof v === 'string' && Object.hasOwn(REASONS, v);

/** What is wrong with a reason and its note for this list, or null. "غير ذلك" needs the note. */
export function cancelProblem(list: readonly CancelReason[], input: { reason: string; note?: string | null }): 'reason' | 'note' | null {
  if (!(list as readonly string[]).includes(input.reason)) return 'reason';
  const note = input.note?.trim() ?? '';
  if (note.length > CANCEL_NOTE_LIMIT) return 'note';
  if (input.reason === 'other' && !note) return 'note';
  return null;
}

/** The customer cancels only before the store accepts [Owner, 2026-11-30]. */
export const canCustomerCancel = (status: OrderStatus) => status === 'pending_review';

/** The admin cancels any order that is not over yet. */
export const canAdminCancel = (status: OrderStatus) => status !== 'delivered' && status !== 'rejected' && status !== 'cancelled';

/** "Late" [Owner, 2026-11-30]: cancelled at قيد التجهيز or after. */
export const isLateCancel = (stage: OrderStatus) => stage === 'preparing' || stage === 'ready' || stage === 'out_for_delivery';

/** How a cancelled or rejected order ended, on the dashboard's orders. */
export interface OrderCancel {
  party: CancelParty | null;
  reason: CancelReason | null;
  note: string | null;
  /** The status it had when it stopped. */
  stage: OrderStatus | null;
  at: string | null;
}

/** POST /v1/admin/orders/:id/cancel */
export interface AdminCancelInput {
  party: CancelParty;
  reason: (typeof ADMIN_CANCEL_REASONS)[number];
  note?: string;
}

/** POST /v1/me/orders/:id/cancel */
export interface CustomerCancelInput {
  reason: (typeof CUSTOMER_CANCEL_REASONS)[number];
  note?: string;
}
