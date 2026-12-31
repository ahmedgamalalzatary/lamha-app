// The delivery man's shifts, offers and steps (contract §10, §15.1 #5).
import type { LatLng } from './address.js';
import type { StaffAccount } from './auth.js';
import { isTimeOfDay, minuteOfDay } from './catalog.js';
import type { CartMode } from './cart.js';
import type { OrderStatus } from './enums.js';
import type { SpeedLevel } from './driver-money.js';
import type { DeliveryFeeRule, OrderLine } from './order.js';
import type { SendDetails } from './send.js';

/** One day's shift in Cairo time. An end at or before the start runs past midnight; the same time is a whole day. */
export interface ShiftRange {
  start: string;
  end: string;
}

/** The week from Sunday (0) to Saturday (6); null is a day without a shift. */
export type WeekSchedule = (ShiftRange | null)[];

export const WEEK_DAYS = 7;

/** "الأحد" … "السبت", in the schedule's order. */
export const WEEK_DAY_NAMES = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'] as const;

const isRange = (d: unknown): d is ShiftRange =>
  typeof d === 'object' && d !== null && isTimeOfDay((d as ShiftRange).start) && isTimeOfDay((d as ShiftRange).end);

/**
 * Seven days of ranges or null. A shift past midnight (or of the same start and end, 24 hours) may
 * not run into the next day's shift (Saturday into Sunday too), or starting the later one would be
 * locked behind the earlier.
 */
export function isWeekSchedule(v: unknown): v is WeekSchedule {
  if (!Array.isArray(v) || v.length !== WEEK_DAYS || !v.every((d) => d === null || isRange(d))) return false;
  const week = v as WeekSchedule;
  return week.every((day, i) => {
    const next = week[(i + 1) % WEEK_DAYS];
    if (!day || !next) return true;
    const start = minuteOfDay(day.start);
    const end = minuteOfDay(day.end);
    // Past midnight, or the same time (24 hours, as shiftOn counts it): ends `end` minutes into the
    // next day, which may start only from then.
    return !(end <= start && minuteOfDay(next.start) < end);
  });
}

/** The admin's numbers (§15.1 #5). */
export interface DriverRules {
  /** "ابدأ الشفت" unlocks this long before the shift starts… */
  startEarlyMinutes: number;
  /** …and locks this long after it started; later only the admin starts it for him. */
  startLateMinutes: number;
  /** Each "تمديد" adds this much… */
  extendMinutes: number;
  /** …at most this many times a shift. */
  extendMax: number;
  /** An offer counts down this long, then shows again to everyone; a whole one with no answer is a refusal [Owner, 2026-12-31]. */
  offerSeconds: number;
  /** Refusals in a row that bring a warning… */
  skipWarn: number;
  /** …and a block of blockMinutes. A block or a delivered order starts the count again [Owner, 2026-12-31]. */
  skipBlock: number;
  blockMinutes: number;
}

export const DEFAULT_DRIVER_RULES: DriverRules = {
  startEarlyMinutes: 30,
  startLateMinutes: 15,
  extendMinutes: 60,
  extendMax: 3,
  offerSeconds: 60,
  skipWarn: 2,
  skipBlock: 3,
  blockMinutes: 15,
};

/** الإعدادات of the drivers: the global week and the rules (GET and PATCH /v1/admin/settings/drivers). */
export interface DriverSettings extends DriverRules {
  schedule: WeekSchedule;
  /** Speed points by minutes per km [Owner, 2026-11-25]; none earns nothing. */
  speedLevels: SpeedLevel[];
  /** What a speed point is worth in ج.م. */
  pointValue: number;
}

// Cairo wall time. Egypt has summer time, so the offset is asked of the time zone database each time.

const CAIRO_PARTS = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Africa/Cairo',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: 'numeric',
  minute: 'numeric',
  hourCycle: 'h23',
});

interface CairoDay {
  year: number;
  month: number;
  day: number;
}

function cairoParts(at: Date): CairoDay & { minute: number } {
  const parts = Object.fromEntries(CAIRO_PARTS.formatToParts(at).map((p) => [p.type, p.value]));
  return { year: Number(parts.year), month: Number(parts.month), day: Number(parts.day), minute: Number(parts.hour) * 60 + Number(parts.minute) };
}

/** Minutes Cairo is ahead of UTC at this instant. */
function cairoOffset(at: Date): number {
  const p = cairoParts(at);
  const wall = Date.UTC(p.year, p.month - 1, p.day) + p.minute * 60_000;
  return Math.round((wall - Math.floor(at.getTime() / 60_000) * 60_000) / 60_000);
}

/** The instant of a Cairo wall time: month 1–12, minute after that day's midnight (may pass 1440). */
export function fromCairo(year: number, month: number, day: number, minute: number): Date {
  const wall = Date.UTC(year, month - 1, day) + minute * 60_000;
  const first = wall - cairoOffset(new Date(wall)) * 60_000;
  return new Date(wall - cairoOffset(new Date(first)) * 60_000);
}

export interface ShiftTime {
  startsAt: Date;
  endsAt: Date;
}

/** The shift a day of the week holds, placed on that Cairo date. */
function shiftOn(week: WeekSchedule, day: CairoDay): ShiftTime | null {
  const weekday = new Date(Date.UTC(day.year, day.month - 1, day.day)).getUTCDay();
  const range = week[weekday];
  if (!range) return null;
  const start = minuteOfDay(range.start);
  let end = minuteOfDay(range.end);
  if (end <= start) end += 1440;
  return { startsAt: fromCairo(day.year, day.month, day.day, start), endsAt: fromCairo(day.year, day.month, day.day, end) };
}

/** The shift running now (it may have started yesterday), else the next one to start; null for an empty week. */
export function shiftAt(week: WeekSchedule, now: Date): ShiftTime | null {
  const today = cairoParts(now);
  for (let offset = -1; offset <= WEEK_DAYS; offset++) {
    const date = new Date(Date.UTC(today.year, today.month - 1, today.day + offset));
    const shift = shiftOn(week, { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() });
    if (shift && shift.endsAt > now) return shift;
  }
  return null;
}

/** When "بدء نوبة العمل" is open: from startEarlyMinutes before the start to startLateMinutes after it. */
export function startWindow(shift: ShiftTime, rules: DriverRules): { from: Date; to: Date } {
  return {
    from: new Date(shift.startsAt.getTime() - rules.startEarlyMinutes * 60_000),
    to: new Date(shift.startsAt.getTime() + rules.startLateMinutes * 60_000),
  };
}

export function canStartShift(shift: ShiftTime, now: Date, rules: DriverRules): boolean {
  const { from, to } = startWindow(shift, rules);
  return now >= from && now <= to;
}

/**
 * What a delivery man may answer an offer with (owner, 2026-12-31). Everything but accepted is a refusal:
 * تخطي, a countdown that ended on his screen with no answer, and an order he took and gave back.
 */
export const DRIVER_ANSWERS = ['accepted', 'skipped', 'ignored', 'given_back'] as const;
export type DriverAnswer = (typeof DRIVER_ANSWERS)[number];

/** نسبة القبول: the whole percent he accepted of what he answered; null before his first answer. */
export interface AcceptanceRate {
  accepted: number;
  refused: number;
  rate: number | null;
}

export function acceptanceRate(accepted: number, refused: number): AcceptanceRate {
  const all = accepted + refused;
  return { accepted, refused, rate: all ? Math.round((accepted / all) * 100) : null };
}

/** What a refusal brings, from the refusals in a row it makes. */
export function skipOutcome(skipsInRow: number, rules: DriverRules): 'warn' | 'block' | null {
  if (skipsInRow >= rules.skipBlock) return 'block';
  if (skipsInRow >= rules.skipWarn) return 'warn';
  return null;
}

/** The delivery man's steps after he accepts: وصلت للمتجر, خارج للتوصيل, تم التوصيل. */
export const DRIVER_ACTIONS = ['arrived', 'out', 'delivered'] as const;
export type DriverAction = (typeof DRIVER_ACTIONS)[number];

/**
 * What a step changes, or null when it may not happen now. He can reach the store while it
 * prepares, and leave from there whether or not the store marked it ready (تم التجهيز).
 */
export function driverStep(order: { status: OrderStatus; atStore: boolean }, action: DriverAction): { status?: OrderStatus; atStore?: true } | null {
  const { status, atStore } = order;
  if (action === 'arrived') return !atStore && (status === 'preparing' || status === 'ready') ? { atStore: true } : null;
  if (action === 'out') return atStore && (status === 'preparing' || status === 'ready') ? { status: 'out_for_delivery' } : null;
  return status === 'out_for_delivery' ? { status: 'delivered' } : null;
}

// API shapes.

/** الرئيسية: where the delivery man stands now. */
export interface DriverShiftState {
  /** off: no shift running for him; on: working; the shift may be over while he still holds orders. */
  status: 'off' | 'on';
  /** His shift running now or the next one, from his own week or the global one. */
  shift: { startsAt: string; endsAt: string } | null;
  /** When "بدء نوبة العمل" opens and closes for that shift. */
  startFrom: string | null;
  startTo: string | null;
  canStart: boolean;
  /** While on: the end with the extensions, and how many "تمديد" are left. */
  endsAt: string | null;
  extensionsLeft: number;
  extendMinutes: number;
  /** A block for refusing offers, until this time. */
  blockedUntil: string | null;
  /** Refusals in a row: skipped, ignored or given back. */
  skipsInRow: number;
  acceptance: AcceptanceRate;
  offerSeconds: number;
  /** نوبات عملي: the week he follows (his own, or the global one). */
  week: WeekSchedule;
}

/** An offer: what he needs to decide (no customer phone before he accepts, §14). */
export interface DriverOffer {
  id: number;
  code: string;
  /** address: عنوان البائع as the admin wrote it; null without one, and for "ابعت أي حاجة". */
  store: { name: string; area: string | null; address: string | null };
  /** The customer's area, from the address. */
  area: string | null;
  count: number;
  itemsTotal: number;
  /** ادفع نقداً للبائع. */
  storeFromDriver: number;
  /** تحصيل النقود: the cash the customer still pays, after the wallet (cashDue). */
  total: number;
  deliveryFee: number;
  distanceKm: number | null;
  /**
   * How far the pickup is from him, in km (owner, 2026-12-02): from the spot his app sent with the
   * request (DRIVER_LOCATION_HEADER). null without it, for a store with no map point, and for "ابعت
   * أي حاجة" (its pickup is a zone and a description, not a point).
   */
  pickupKm: number | null;
  /** ملاحظات العميل: for "اطلب دليفري" it says what to pick up and where (§8.12). */
  note: string;
  /** "ابعت أي حاجة" (L7 #18): where to pick up and drop off; he collects the cash at pickup. */
  send: SendDetails | null;
  /** When the store accepted it: the countdown restarts every offerSeconds from here. */
  offeredAt: string;
}

/**
 * The offer.new event: the offer itself, so no phone has to ask for it (load test 11). pickupKm is null;
 * the phone works it out from the pickup point, null where an offer has none.
 */
export interface DriverOfferEvent {
  id: number;
  offer: DriverOffer;
  pickup: LatLng | null;
}

/** What a refusal brought. */
export interface SkipResult {
  outcome: 'warn' | 'block' | null;
  skipsInRow: number;
  blockedUntil: string | null;
}

/** A card in الطلبات الحالية. */
export interface DriverOrder {
  id: number;
  code: string;
  status: OrderStatus;
  atStore: boolean;
  store: { name: string };
  area: string | null;
  /** تحصيل النقود: the cash to collect, after the wallet (cashDue). */
  total: number;
  createdAt: string;
}

/** "تفاصيل الطلب #485804" (driver/driver-order-details-pay-store-collect-cash-out-for-delivery.jpg). */
export interface DriverOrderDetails extends DriverOrder {
  /** B3: the customer's chat messages he has not opened. */
  chatUnread: number;
  mode: CartMode;
  scheduledFor: string | null;
  note: string;
  /** "ابعت أي حاجة" (L7 #18): where to pick up and drop off; he collects the cash at pickup. */
  send: SendDetails | null;
  /** address: عنوان البائع as the admin wrote it; null without one, and for "ابعت أي حاجة". */
  store: { name: string; area: string | null; address: string | null; location: { lat: number; lng: number } | null };
  customer: { name: string; phone: string; address: string | null; location: { lat: number; lng: number } | null };
  lines: OrderLine[];
  count: number;
  itemsTotal: number;
  deliveryFee: number;
  /**
   * أجرتك من التوصيل (owner 2026-12-22): what he earns for this order, set when he took it (his own fee
   * rule or the distance table), else the customer's fee before its discount, as طلباتى counts it.
   */
  earning: number;
  /** C1: رسوم الخدمة he collects with the rest (it is the app's); 0 off the distance table. */
  serviceFee: number;
  storeFromDriver: number;
  /**
   * Paid from the customer's wallet: he collects that much less, and the app owes it to him
   * [Owner, 2026-11-26; settled outside the app for now].
   */
  walletPaid: number;
  /** Paid with the customer's points: the same, he collects that much less (§8.7). */
  pointsPaid: number;
  /** The customer's tip (L3 #8): in the cash he collects, and all his. */
  tip: number;
  /** He may give it back (owner, 2026-12-31): he took it himself and has not left the store with it. */
  canGiveBack: boolean;
  /** "تم التوصيل" asks what he took: the exact cash or more (asksCollected, owner 2026-12-20). */
  asksCollected: boolean;
}

/** المندوبين in the dashboard and the admin's app (§11, §11.2). */
export interface DriverAccount extends StaffAccount {
  /** Working now. */
  onShift: boolean;
  blockedUntil: string | null;
  /** His own week; null follows the global one. */
  schedule: WeekSchedule | null;
  /** His own delivery fee rule for his earnings (§8.7); null earns the customer's fee. */
  fee: DeliveryFeeRule | null;
  /** Item 14: how many of the four documents are not uploaded yet ("مستندات ناقصة"); not required to work. */
  documentsMissing: number;
  /** نسبة القبول (owner, 2026-12-31). */
  acceptance: AcceptanceRate;
}

/** Socket events to delivery men (§12 S3). */
export const DRIVER_SOCKET_EVENTS = {
  /** There is a new offer, told to the men on shift and not blocked: DriverOfferEvent. */
  offer: 'offer.new',
  /** An offer was taken or withdrawn: { id }. */
  offerGone: 'offer.gone',
  /** One of his orders changed (the store marked it ready, the admin moved it): { id }. */
  order: 'driver.order',
} as const;
