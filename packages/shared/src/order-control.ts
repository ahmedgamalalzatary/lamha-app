// تحكم الإدارة في الطلب (C2, item 9): the admin sets any status, gives the order to any working captain,
// and sees when it should arrive. Every path runs the same effects, and going back undoes them,
// refusing when it cannot [Owner, 2026-12-15: reverse automatically; refuse when impossible].
import type { CartMode } from './cart.js';
import type { OrderStatus } from './enums.js';
import { etaMinutes } from './tracking.js';

/** An order that is over: no arrival time, nothing left to wait for. */
export const FINISHED_ORDER_STATUSES: readonly OrderStatus[] = ['delivered', 'rejected', 'cancelled'];
const FINISHED = FINISHED_ORDER_STATUSES;
const stopped = (s: OrderStatus) => s === 'cancelled' || s === 'rejected';

/**
 * What a status change does, in order: undeliver (the points it earned and the inviter's reward come
 * back), restart (the wallet money, points and code it had are taken again), stop (they are given back),
 * deliver (points and the inviter's reward). Null for no change.
 */
export type StatusStep = 'undeliver' | 'restart' | 'stop' | 'deliver';

export function statusJump(from: OrderStatus, to: OrderStatus): StatusStep[] | null {
  if (from === to) return null;
  const steps: StatusStep[] = [];
  if (from === 'delivered') steps.push('undeliver');
  if (stopped(from) && !stopped(to)) steps.push('restart');
  if (stopped(to) && !stopped(from)) steps.push('stop');
  if (to === 'delivered') steps.push('deliver');
  return steps;
}

/** Why a status change or an assignment was refused, as the dashboard says it. */
export const ORDER_CONTROL_REFUSALS = {
  POINTS_SPENT: 'العميل صرف النقاط اللي هتترجع، مينفعش نرجّع الحالة',
  INVITE_REWARD_SPENT: 'صاحب الدعوة صرف مكافأة الطلب ده، مينفعش نرجّع الحالة',
  DRIVER_SETTLED: 'المندوب اتصفّى حسابه على الطلب ده، مينفعش نرجّع الحالة',
  WALLET_SPENT: 'رصيد محفظة العميل مبقاش يكفي يدفع الطلب تاني',
  CASH_EXTRA_SPENT: 'العميل صرف باقي الطلب اللي اتضاف لمحفظته',
  COUPON_USED_UP: 'كوبون الطلب خلص استخدامه',
  DRIVER_OFF_SHIFT: 'المندوب مش في نوبة شغل دلوقتي',
} as const;
export type OrderControlRefusal = keyof typeof ORDER_CONTROL_REFUSALS;

/** POST /v1/admin/orders/:id/status */
export interface OrderStatusInput {
  status: OrderStatus;
  /** Why; kept with the event, and the cancel note when it stops the order. */
  note?: string;
  /**
   * The admin's "كمّل على مسؤوليتي" after CASH_EXTRA_SPENT (owner, 2026-12-20): moved back anyway, the
   * wallet gives what it holds of the extra the driver took and the rest is written off.
   */
  force?: boolean;
}

/**
 * وقت الوصول: before it leaves, the store's promise unless the ride from now ends later; on its way,
 * the ride from the captain's live spot (or the whole ride without one). Late once past the promise.
 */
export function orderEta(
  o: { status: OrderStatus; mode: CartMode; placedAt: Date; scheduledFor: Date | null; promisedMinutes: number; km: number | null; spotKm: number | null },
  now: Date,
): { eta: string | null; late: boolean; lateMinutes: number } {
  if (o.mode === 'pickup' || FINISHED.includes(o.status)) return { eta: null, late: false, lateMinutes: 0 };
  const promised = o.scheduledFor ?? new Date(o.placedAt.getTime() + o.promisedMinutes * 60_000);
  const ride = (km: number | null) => new Date(now.getTime() + (km === null ? 0 : etaMinutes(km)) * 60_000);
  const eta =
    o.status === 'out_for_delivery' ? ride(o.spotKm ?? o.km) : new Date(Math.max(promised.getTime(), ride(o.km).getTime()));
  const over = eta.getTime() - promised.getTime();
  return { eta: eta.toISOString(), late: over > 0, lateMinutes: over > 0 ? Math.ceil(over / 60_000) : 0 };
}

/** GET /v1/admin/orders/:id/drivers: the working captains, nearest to the store first. */
export interface AssignableDriver {
  id: number;
  name: string;
  phone: string;
  /** Straight line to the store from his last spot; null when unknown. */
  km: number | null;
  /** Orders he holds not yet delivered. */
  load: number;
}
