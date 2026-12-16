// The delivery man's money (contract §10, §8.7): his earning per order, speed points, fines and
// سجل الطلبات. Owner's answers (2026-11-26): فواتيري is his net earnings; the admin adds fines;
// speed points stay a balance until the admin pays them out in cash.
import { fromCairo } from './driver.js';
import type { OrderStatus } from './enums.js';
import { type DeliveryFeeRule, deliveryFeeFor } from './order.js';
import type { OwnRecord } from './regulation.js';
import type { DriverSettlement, SettlementBalance } from './settlement.js';

const cents = (n: number) => Math.round(n * 100) / 100;
const hasCents = (n: number) => Number.isFinite(n) && Math.abs(n * 100 - Math.round(n * 100)) < 1e-6;

// Speed points [Owner, 2026-11-25].

/** A level: delivering at this many minutes per km or faster earns these points. */
export interface SpeedLevel {
  maxMinutesPerKm: number;
  points: number;
}

export const SPEED_LEVELS_MAX = 10;
export const SPEED_MINUTES_MAX = 600;
export const SPEED_POINTS_MAX = 10_000;

/** The most `orders.minutes_per_km` (DECIMAL(7,2)) holds. */
export const MINUTES_PER_KM_MAX = 99_999.99;

/**
 * From taking the order to delivering it, per km of the store-to-customer line; null without a
 * distance. Capped at what the orders table holds: a late, very short trip earns no points anyway,
 * and a bigger number would fail the save and with it the delivery.
 */
export function minutesPerKm(minutes: number, km: number | null): number | null {
  if (km === null || km <= 0) return null;
  return Math.min(cents(minutes / km), MINUTES_PER_KM_MAX);
}

/** The points of the fastest level reached; 0 slower than all of them. */
export function speedPoints(speed: number | null, levels: readonly SpeedLevel[]): number {
  if (speed === null) return 0;
  const reached = [...levels].sort((a, b) => a.maxMinutesPerKm - b.maxMinutesPerKm).find((l) => speed <= l.maxMinutesPerKm);
  return reached?.points ?? 0;
}

export function isSpeedLevels(v: unknown): v is SpeedLevel[] {
  if (!Array.isArray(v) || v.length > SPEED_LEVELS_MAX) return false;
  const ok = v.every(
    (l: unknown) =>
      typeof l === 'object' &&
      l !== null &&
      typeof (l as SpeedLevel).maxMinutesPerKm === 'number' &&
      hasCents((l as SpeedLevel).maxMinutesPerKm) &&
      (l as SpeedLevel).maxMinutesPerKm > 0 &&
      (l as SpeedLevel).maxMinutesPerKm <= SPEED_MINUTES_MAX &&
      Number.isInteger((l as SpeedLevel).points) &&
      (l as SpeedLevel).points >= 1 &&
      (l as SpeedLevel).points <= SPEED_POINTS_MAX,
  );
  return ok && new Set(v.map((l: SpeedLevel) => l.maxMinutesPerKm)).size === v.length;
}

// His earning on an order (§8.7).

/**
 * Fixed when he takes the order: on a store using the distance table (C1), its row's captain amount;
 * else his own rule on the order's distance, or the fee the customer was asked for before a free
 * delivery took it off.
 */
export function driverEarning(
  order: { distanceKm: number | null; deliveryFee: number; deliveryDiscount: number; tierDriverAmount?: number | null },
  own: DeliveryFeeRule | null,
): number {
  if (order.tierDriverAmount != null) return order.tierDriverAmount;
  if (own && order.distanceKm !== null) return deliveryFeeFor(order.distanceKm, own);
  return cents(order.deliveryFee + order.deliveryDiscount);
}

/** The same limits as the delivery settings. */
export const FEE_LIMITS = { baseFee: 10_000, baseKm: 1000, perKm: 10_000 } as const;

export function isFeeRuleOrNull(v: unknown): v is DeliveryFeeRule | null {
  if (v === null) return true;
  if (typeof v !== 'object') return false;
  return (Object.keys(FEE_LIMITS) as (keyof DeliveryFeeRule)[]).every((k) => {
    const n = (v as Record<string, unknown>)[k];
    return typeof n === 'number' && hasCents(n) && n >= 0 && n <= FEE_LIMITS[k];
  });
}

/** فواتيري: delivery earnings, speed points cash and rewards (D5), less penalties (fines). */
export const netEarnings = (m: { earnings: number; pointsCash: number; rewards?: number; fines: number }) => cents(m.earnings + m.pointsCash + (m.rewards ?? 0) - m.fines);

// سجل الطلبات's date range.

/** "2026-11-22", a real date. */
export function isDayString(s: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d;
}

/** From the first day's midnight in Cairo to the midnight after the last day; the earlier day first. */
export function cairoDayRange(a: string, b: string): { from: Date; to: Date } {
  const [first, last] = a <= b ? [a, b] : [b, a];
  const at = (s: string, extraDays: number) => {
    const [y, m, d] = s.split('-').map(Number) as [number, number, number];
    return fromCairo(y, m, d, extraDays * 1440);
  };
  return { from: at(first, 0), to: at(last, 1) };
}

// API shapes.

/** A card of "طلباتى" (driver/driver-order-history-date-range-earnings-complaint.jpg). */
export interface DriverHistoryOrder {
  id: number;
  code: string;
  status: OrderStatus;
  store: { name: string };
  /** "الاجمالى": how many items. */
  count: number;
  /** "+ 25.0 ج.م" on a delivered order; null otherwise. */
  earning: number | null;
  createdAt: string;
}

/** GET /v1/driver/history?from=&to=: the cards and the grey panel. */
export interface DriverHistory {
  orders: DriverHistoryOrder[];
  /** اجمالى الارباح. */
  earnings: number;
  /** عدد الطلبات المكتملة. */
  delivered: number;
}

/** A penalty as app builds before D5 list it (D5 adds the kind and the regulation). */
export interface DriverFine {
  id: number;
  amount: number;
  reason: string;
  order: { id: number; code: string } | null;
  createdAt: string;
}

/** فواتيري: the net and what makes it. */
export interface DriverMoney {
  net: number;
  /** His delivered orders' earnings, all time. */
  earnings: number;
  /** Speed points paid out, plus the balance at today's point value. */
  pointsCash: number;
  /** D5: his rewards, all time. */
  rewards: number;
  /** His penalties (الخصومات والغرامات), all time. */
  fines: number;
  /** His penalties, newest first: what app builds before D5 list. */
  list: DriverFine[];
  /** D5: his rewards and penalties together, newest first. */
  records: OwnRecord[];
  /** D6 التصفير: what is not settled yet, and who would pay whom. */
  balance: SettlementBalance;
  /** D6: his past settlements, newest first. */
  settlements: DriverSettlement[];
}

/** A line of his نقاطي: points from an order, or a payout. */
export interface DriverPointsEntry {
  kind: 'order' | 'payout';
  points: number;
  /** A payout's cash. */
  value: number | null;
  order: { id: number; code: string } | null;
  minutesPerKm: number | null;
  createdAt: string;
}

/** نقاطي of the delivery man. */
export interface DriverPoints {
  /** Not yet paid out. */
  balance: number;
  /** The balance in ج.م at today's point value. */
  value: number;
  pointValue: number;
  levels: SpeedLevel[];
  entries: DriverPointsEntry[];
}

// أرباحي (L9 #26, lamha r03): today's statement and the week. [Owner, 2026-11-28] Tips and
// earnings only: no bonus and no cash pay-in.

const CAIRO_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' });

/** "2026-11-29": the Cairo day of an instant. */
export const cairoDay = (at: Date) => CAIRO_DAY.format(at);

/** The seven days ending on `today` ("YYYY-MM-DD"), oldest first. */
export function weekDays(today: string): string[] {
  const [y, m, d] = today.split('-').map(Number) as [number, number, number];
  return Array.from({ length: 7 }, (_, i) => new Date(Date.UTC(y, m - 1, d - 6 + i)).toISOString().slice(0, 10));
}

/** A delivered trip's money: his fixed earning and the customer's tip. */
export interface EarningsTripMoney {
  deliveredAt: string;
  fee: number;
  tip: number;
}

export interface EarningsStatement {
  /** كشف النهارده. */
  trips: number;
  fees: number;
  tips: number;
  /** ليك النهارده. */
  total: number;
  /** الأسبوع ده: fees and tips per Cairo day, oldest first, today last. */
  week: { day: string; total: number }[];
}

/** Today's statement and the week's bars, from the trips he delivered (by when he delivered them). */
export function earningsStatement(list: readonly EarningsTripMoney[], today: string): EarningsStatement {
  const totals = new Map(weekDays(today).map((day) => [day, 0]));
  let trips = 0;
  let fees = 0;
  let tips = 0;
  for (const t of list) {
    const day = cairoDay(new Date(t.deliveredAt));
    if (!totals.has(day)) continue;
    totals.set(day, cents(totals.get(day)! + t.fee + t.tip));
    if (day !== today) continue;
    trips += 1;
    fees = cents(fees + t.fee);
    tips = cents(tips + t.tip);
  }
  return { trips, fees, tips, total: cents(fees + tips), week: [...totals].map(([day, total]) => ({ day, total })) };
}

/** A line of مشاوير النهارده. */
export interface EarningsTrip extends EarningsTripMoney {
  id: number;
  code: string;
  store: string;
  /** Where it went: the customer's zone (or the send drop-off). */
  area: string | null;
  km: number | null;
}

/** GET /v1/driver/earnings. */
export interface DriverEarnings extends EarningsStatement {
  /** Today's trips, newest first. */
  list: EarningsTrip[];
}

/** The admin's view of his money (المندوبين › الحساب). */
export interface AdminDriverMoney extends DriverMoney {
  points: { balance: number; value: number };
}
