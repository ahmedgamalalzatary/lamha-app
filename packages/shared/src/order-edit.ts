// C2 (item 9): the admin edits a live order (PATCH /v1/admin/orders/:id). One recalculation rebuilds
// every money figure the way checkout did, and gives back what was paid ahead above the new total.
import type { CartMode } from './cart.js';
import type { DeliveredBy } from './catalog.js';
import { linesPayout } from './commission.js';
import { couponDiscount, deliveryDiscount, type CouponTerms, type PaidBy, storeItemsBase } from './offers.js';
import { payout, type PayoutOption, tipProblem } from './order.js';
import { earnBase, pointsEarned } from './points.js';

const cents = (n: number) => Math.round(n * 100) / 100;
const EPS = 1e-9;

/** One line as it will be: its unit price, the app-paid saving per unit, and its commission percent. */
export interface EditLine {
  unitPrice: number;
  quantity: number;
  appSaving: number;
  percent: number;
}

export interface RecalcInput {
  /** The order's lines; null for a pharmacy request or a send, priced by itemsTotal. */
  lines: EditLine[] | null;
  itemsTotal: number;
  mode: CartMode;
  deliveredBy: DeliveredBy;
  /** The customer's delivery fee before a free delivery (after a distance row's own discount). */
  fee: number;
  /** The admin's own fee: replaces the computed one, and no free delivery applies then. */
  feeOverride: number | null;
  serviceFee: number;
  /** The store's free delivery, worked out again on the new items. */
  freeDelivery: { from: number | null; paidBy: PaidBy };
  /** The order's coupon: by its terms on the new items; a deleted coupon (terms null) keeps its old amount. */
  coupon: { terms: CouponTerms | null; discount: number; paidBy: PaidBy } | null;
  /** The admin's discount, paid by the app [Owner, 2026-12-16]. */
  adminDiscount: number;
  payoutOption: PayoutOption;
  appPercent: number;
  /** What the wallet and the points already paid. */
  paid: { wallet: number; pointsSpent: number; pointsPaid: number };
  earnEvery: number;
}

export interface Recalculated {
  itemsTotal: number;
  deliveryFee: number;
  deliveryDiscount: number;
  deliveryPaidBy: PaidBy | null;
  serviceFee: number;
  couponDiscount: number;
  appProductSaving: number;
  adminDiscount: number;
  total: number;
  /** The discount is more than the bill it comes off. */
  overDiscount: boolean;
  appShare: number;
  storeGets: number;
  storeFromDriver: number;
  /** Each line's app share, in the order given (none for a request). */
  lineShares: number[];
  pointsEarned: number;
  walletPaid: number;
  pointsSpent: number;
  pointsPaid: number;
  /** What goes back to the customer: wallet money, and points as points. */
  back: { wallet: number; points: number };
}

/**
 * The order again, as checkout would bill it [Owner, 2026-12-16: the coupon by its own terms, even
 * under its minimum; the admin's discount is the app's]. What was paid ahead is paid again against
 * the new total the way checkout paid it, the wallet first and then whole points at the rate they
 * were spent; the rest goes back. A higher total is left to cash.
 */
export function recalculateOrder(o: RecalcInput): Recalculated {
  const lines = o.lines ?? [];
  const itemsTotal = o.lines ? cents(lines.reduce((n, l) => n + l.unitPrice * l.quantity, 0)) : o.itemsTotal;
  const appProductSaving = cents(lines.reduce((n, l) => n + l.appSaving * l.quantity, 0));
  const delivering = o.mode === 'delivery';
  const fee = delivering ? (o.feeOverride ?? o.fee) : 0;
  const waived = delivering && o.feeOverride === null && o.lines ? deliveryDiscount(o.freeDelivery.from, itemsTotal, fee) : 0;
  const deliveryFee = cents(fee - waived);
  const serviceFee = delivering ? o.serviceFee : 0;
  const couponOff = !o.coupon ? 0 : o.coupon.terms ? couponDiscount(o.coupon.terms, itemsTotal) : cents(Math.min(o.coupon.discount, itemsTotal));
  const due = cents(itemsTotal + deliveryFee + serviceFee - couponOff);
  const total = cents(Math.max(0, due - o.adminDiscount));

  const delivery = waived > 0 ? { discount: waived, paidBy: o.freeDelivery.paidBy } : null;
  const coupon = o.coupon ? { discount: couponOff, paidBy: o.coupon.paidBy } : null;
  const storeBase = storeItemsBase({ itemsTotal, appProductSaving, coupon, delivery: o.deliveredBy === 'platform' ? delivery : null });
  const split = o.lines
    ? linesPayout(lines.map((l) => ({ gross: (l.unitPrice + l.appSaving) * l.quantity, percent: l.percent })), storeBase, o.payoutOption)
    : null;
  const money = split ? split.payout : payout(storeBase, o.payoutOption, o.appPercent);

  const walletPaid = cents(Math.min(o.paid.wallet, total));
  const rate = o.paid.pointsSpent > 0 ? o.paid.pointsPaid / o.paid.pointsSpent : 0;
  const left = cents(total - walletPaid);
  const pointsSpent = rate > 0 ? Math.min(o.paid.pointsSpent, Math.floor(left / rate + EPS)) : 0;
  const pointsPaid = pointsSpent === o.paid.pointsSpent ? o.paid.pointsPaid : cents(pointsSpent * rate);

  return {
    itemsTotal,
    deliveryFee,
    deliveryDiscount: waived,
    deliveryPaidBy: delivery?.paidBy ?? null,
    serviceFee,
    couponDiscount: couponOff,
    appProductSaving,
    adminDiscount: o.adminDiscount,
    total,
    overDiscount: o.adminDiscount > due,
    ...money,
    lineShares: split ? split.lines.map((l) => l.appShare) : [],
    // Points are earned on what the items cost the customer (§8.16): less the code, the discount and the points.
    pointsEarned: pointsEarned(earnBase(cents(Math.max(0, itemsTotal - couponOff - o.adminDiscount)), pointsPaid), o.earnEvery),
    walletPaid,
    pointsSpent,
    pointsPaid,
    back: { wallet: cents(o.paid.wallet - walletPaid), points: o.paid.pointsSpent - pointsSpent },
  };
}

/** A line of the edit: one already on the order (its id) or a product added now, priced today. */
export interface OrderEditLineInput {
  lineId?: number;
  productId?: number;
  quantity: number;
  optionIds?: number[];
  removedIngredientIds?: number[];
  note?: string;
}

/** PATCH /v1/admin/orders/:id: only what changes. `lines` is the whole new list. */
export interface OrderEditInput {
  lines?: OrderEditLineInput[];
  address?: { text: string; phone: string; lat: number; lng: number };
  /** The admin's delivery fee; null goes back to the computed one. */
  deliveryFee?: number | null;
  adminDiscount?: number;
  tip?: number;
  note?: string;
  /** A later delivery time (ISO), or null for "as soon as possible". */
  scheduledFor?: string | null;
}

export const ORDER_EDIT_LIMITS = { quantityMax: 99, lineNoteMax: 120, addressMax: 600, phoneMax: 20 } as const;

export type OrderEditProblem = 'empty' | 'lines' | 'quantity' | 'money' | 'address' | 'tip';

const isMoney = (n: number) => Number.isFinite(n) && n >= 0 && Math.abs(n * 100 - Math.round(n * 100)) < 1e-6;

/** The first thing wrong with an edit, or null. */
export function orderEditProblem(input: OrderEditInput): OrderEditProblem | null {
  if (!Object.values(input).some((v) => v !== undefined)) return 'empty';
  if (input.lines) {
    if (!input.lines.length) return 'lines';
    const ids = new Set<number>();
    for (const l of input.lines) {
      if ((l.lineId === undefined) === (l.productId === undefined)) return 'lines';
      if (l.lineId !== undefined) {
        if (ids.has(l.lineId)) return 'lines';
        ids.add(l.lineId);
      }
      if (!Number.isInteger(l.quantity) || l.quantity < 1 || l.quantity > ORDER_EDIT_LIMITS.quantityMax) return 'quantity';
    }
  }
  if (input.adminDiscount !== undefined && !isMoney(input.adminDiscount)) return 'money';
  if (input.deliveryFee !== undefined && input.deliveryFee !== null && !isMoney(input.deliveryFee)) return 'money';
  const a = input.address;
  if (a) {
    const text = a.text.trim();
    const phone = a.phone.trim();
    if (!text || text.length > ORDER_EDIT_LIMITS.addressMax || !phone || phone.length > ORDER_EDIT_LIMITS.phoneMax) return 'address';
    if (!(Math.abs(a.lat) <= 90) || !(Math.abs(a.lng) <= 180)) return 'address';
  }
  if (input.tip !== undefined && tipProblem(input.tip)) return 'tip';
  return null;
}

/** Why an edit was refused, in Arabic for the dashboard. */
export const ORDER_EDIT_REFUSALS = {
  ORDER_EDIT_CLOSED: 'الطلب ده خلص أو اتلغى، مينفعش يتعدل',
  ORDER_EDIT_DISCOUNT: 'الخصم أكبر من الحساب',
  ORDER_EDIT_LINES: 'الطلب ده مالوش أصناف تتعدل',
  ORDER_EDIT_PRODUCT: 'فيه منتج مش من المتجر ده أو اختياراته غلط',
  ORDER_EDIT_ADDRESS: 'الطلب ده استلام من المتجر، مالوش عنوان',
} as const;

/** The money of an order, before and after an edit. */
export interface OrderEditMoney {
  itemsTotal: number;
  deliveryFee: number;
  serviceFee: number;
  couponDiscount: number;
  adminDiscount: number;
  total: number;
  walletPaid: number;
  pointsPaid: number;
  /** What is left to pay in cash. */
  cashDue: number;
  appShare: number;
  storeGets: number;
  /** The captain's pay; null with no captain yet. */
  driverFee: number | null;
}

/** POST /v1/admin/orders/:id/preview and PATCH /v1/admin/orders/:id: the edit's effect (saved only by PATCH). */
export interface OrderEditResult {
  before: OrderEditMoney;
  after: OrderEditMoney;
  /** What goes back to the customer: wallet money and points. */
  back: { wallet: number; points: number };
}

/** A line of the edit form, as it is on the order. */
export interface OrderEditFormLine {
  lineId: number;
  productId: number | null;
  name: string;
  options: string[];
  removedIngredients: string[];
  note: string;
  unitPrice: number;
  quantity: number;
}

/** GET /v1/admin/orders/:id/edit: what the edit form starts from. */
export interface OrderEditForm {
  id: number;
  storeId: number;
  mode: CartMode;
  /** Live orders only: a delivered, cancelled or rejected order is not edited. */
  editable: boolean;
  /** A pharmacy request or a send has no lines to edit. */
  hasLines: boolean;
  lines: OrderEditFormLine[];
  address: { text: string; phone: string; lat: number; lng: number } | null;
  deliveryFee: number;
  adminDiscount: number;
  tip: number;
  /** A tip goes only with a delivery by the app's captains. */
  tipAllowed: boolean;
  note: string;
  scheduledFor: string | null;
  money: OrderEditMoney;
}
