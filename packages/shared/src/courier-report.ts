// إحصائيات المندوبين (D16, docs/phases.md "Dashboard updates"): the couriers' delivered orders in a
// period. [Owner] The delivery time runs from taking the order to تم التوصيل.
// [Derived] An order counts in the period it was delivered (Cairo); only orders a courier delivered.
// The app's commission on delivery is the fee less the courier's earning. Orders per courier per
// day is over the days each one delivered. The concentration is the share of the orders the busiest
// 20% of couriers delivered (at least one). The fastest and slowest need COURIER_MIN_ORDERS orders;
// a courier is سريع 10% under the overall average time, بطيء 10% over it.
import type { ReportPeriod } from './report.js';

export const COURIER_MIN_ORDERS = 3;
export const COURIER_TOP = 5;
export const BUSIEST_SHARE = 0.2;
export const SPEED_BAND = 0.1;

export const COURIER_SPEEDS = ['fast', 'normal', 'slow'] as const;
export type CourierSpeedBand = (typeof COURIER_SPEEDS)[number];
export const COURIER_SPEED_LABELS: Record<CourierSpeedBand, string> = { fast: 'سريع', normal: 'عادي', slow: 'بطيء' };

/** Couriers by their orders per day delivered. */
export const DAILY_BUCKETS = [
  { key: 'under3', label: 'أقل من 3 طلبات في اليوم', min: 0, max: 3 },
  { key: 'three', label: 'من 3 لـ 5', min: 3, max: 6 },
  { key: 'six', label: 'من 6 لـ 9', min: 6, max: 10 },
  { key: 'ten', label: '10 أو أكتر', min: 10, max: Infinity },
] as const;
export type DailyBucket = (typeof DAILY_BUCKETS)[number]['key'];

/** One delivered order, as the report reads it. */
export interface CourierOrder {
  courierId: number;
  courier: string;
  phone: string;
  zone: string | null;
  fee: number;
  /** His earning on it. */
  earning: number;
  takenAt: string;
  deliveredAt: string;
  /** "YYYY-MM-DD", Cairo, of the delivery. */
  day: string;
}

export interface CourierStat {
  id: number;
  name: string;
  phone: string;
  orders: number;
  days: number;
  perDay: number;
  fees: number;
  earnings: number;
  commission: number;
  averageFee: number;
  /** Minutes, one decimal. */
  averageMinutes: number;
  speed: CourierSpeedBand;
}

export interface ZoneStat {
  zone: string;
  orders: number;
  couriers: number;
  fees: number;
  averageMinutes: number;
}

export interface CourierReport {
  days: ReportPeriod;
  kpis: {
    orders: number;
    couriers: number;
    fees: number;
    commission: number;
    averageFee: number;
    averageMinutes: number;
    perCourierDay: number;
    /** Percent of the orders the busiest 20% delivered. */
    concentration: number;
    /** The slowest with COURIER_MIN_ORDERS or more, or null. */
    slowest: { name: string; minutes: number } | null;
  };
  top: { most: CourierStat[]; fastest: CourierStat[]; slowest: CourierStat[] };
  zones: ZoneStat[];
  buckets: { key: DailyBucket; label: string; couriers: number }[];
  couriers: CourierStat[];
}

const one = (n: number) => Math.round(n * 10) / 10;
const cents = (n: number) => Math.round(n * 100) / 100;
const minutesOf = (o: CourierOrder) => Math.max(0, (Date.parse(o.deliveredAt) - Date.parse(o.takenAt)) / 60_000);
const avg = (list: number[]) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0);

export function speedBand(minutes: number, overall: number): CourierSpeedBand {
  if (overall <= 0) return 'normal';
  if (minutes <= overall * (1 - SPEED_BAND)) return 'fast';
  if (minutes >= overall * (1 + SPEED_BAND)) return 'slow';
  return 'normal';
}

const groupBy = <T, K>(list: T[], key: (t: T) => K): Map<K, T[]> => {
  const out = new Map<K, T[]>();
  for (const t of list) {
    const k = key(t);
    const group = out.get(k);
    if (group) group.push(t);
    else out.set(k, [t]);
  }
  return out;
};

export function courierReport(days: ReportPeriod, orders: CourierOrder[]): CourierReport {
  const overall = avg(orders.map(minutesOf));
  const couriers: CourierStat[] = [...groupBy(orders, (o) => o.courierId)].map(([id, list]) => {
    const fees = list.reduce((n, o) => n + o.fee, 0);
    const earnings = list.reduce((n, o) => n + o.earning, 0);
    const active = new Set(list.map((o) => o.day)).size;
    const minutes = avg(list.map(minutesOf));
    return {
      id,
      name: list[0]!.courier,
      phone: list[0]!.phone,
      orders: list.length,
      days: active,
      perDay: one(list.length / active),
      fees: cents(fees),
      earnings: cents(earnings),
      commission: cents(fees - earnings),
      averageFee: cents(fees / list.length),
      averageMinutes: one(minutes),
      speed: speedBand(minutes, overall),
    };
  });
  couriers.sort((a, b) => b.orders - a.orders || a.averageMinutes - b.averageMinutes || a.id - b.id);

  const ranked = couriers.filter((c) => c.orders >= COURIER_MIN_ORDERS);
  const fastest = [...ranked].sort((a, b) => a.averageMinutes - b.averageMinutes || b.orders - a.orders).slice(0, COURIER_TOP);
  const slowest = [...ranked].sort((a, b) => b.averageMinutes - a.averageMinutes || b.orders - a.orders).slice(0, COURIER_TOP);
  const busiest = couriers.slice(0, Math.max(1, Math.ceil(couriers.length * BUSIEST_SHARE)));
  const fees = orders.reduce((n, o) => n + o.fee, 0);
  const earnings = orders.reduce((n, o) => n + o.earning, 0);
  const courierDays = couriers.reduce((n, c) => n + c.days, 0);

  const zones: ZoneStat[] = [...groupBy(orders, (o) => o.zone ?? 'من غير منطقة')]
    .map(([zone, list]) => ({
      zone,
      orders: list.length,
      couriers: new Set(list.map((o) => o.courierId)).size,
      fees: cents(list.reduce((n, o) => n + o.fee, 0)),
      averageMinutes: one(avg(list.map(minutesOf))),
    }))
    .sort((a, b) => b.orders - a.orders || a.zone.localeCompare(b.zone, 'ar'));

  return {
    days,
    kpis: {
      orders: orders.length,
      couriers: couriers.length,
      fees: cents(fees),
      commission: cents(fees - earnings),
      averageFee: orders.length ? cents(fees / orders.length) : 0,
      averageMinutes: one(overall),
      perCourierDay: courierDays ? one(orders.length / courierDays) : 0,
      concentration: orders.length ? one((busiest.reduce((n, c) => n + c.orders, 0) / orders.length) * 100) : 0,
      slowest: slowest[0] ? { name: slowest[0].name, minutes: slowest[0].averageMinutes } : null,
    },
    top: { most: couriers.slice(0, COURIER_TOP), fastest, slowest },
    zones,
    // Grouped by the exact average, not the rounded one shown (2.95 is under 3).
    buckets: DAILY_BUCKETS.map((b) => ({ key: b.key, label: b.label, couriers: couriers.filter((c) => c.orders / c.days >= b.min && c.orders / c.days < b.max).length })),
    couriers,
  };
}
