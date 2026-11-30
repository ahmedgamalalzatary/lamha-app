// تقرير ساعات الذروة (D9, docs/phases.md "Dashboard updates"): the orders placed in the period, by
// their Cairo hour and weekday. The API reads the orders; everything else is counted here.
// [Derived] The peak hour is the hour with the most orders; "at peak" means the PEAK_SIZE busiest
// hours; the busiest day is the weekday with the most orders on average; late means delivered after
// the store's minutes (or after the time a later delivery was set for); the notes follow fixed rules.
import { cairoDay } from './driver-money.js';
import type { OrderStatus } from './enums.js';
import { cairoHour, type ReportPeriod } from './report.js';
import { hourLabel } from './cancel-report.js';

/** One order placed in the period. */
export interface PeakOrder {
  placedAt: string;
  status: OrderStatus;
  store: { id: number; name: string };
  /** Its total. */
  value: number;
  /** Placed to delivered, for a delivered delivery; null otherwise. */
  deliveryMinutes: number | null;
  /** Delivered late; null when not a delivered delivery. */
  late: boolean | null;
  /** Placed to قيد التجهيز, and قيد التجهيز to تم التجهيز; null when it never got there. */
  acceptMinutes: number | null;
  prepareMinutes: number | null;
}

export interface PeakHour {
  hour: number;
  orders: number;
  /** Orders in this hour per day of the period. */
  avgPerDay: number;
  delivered: number;
  /** Cancelled or rejected. */
  cancelled: number;
  late: number;
  /** Average placed → delivered, and average order value of the delivered ones; null without any. */
  deliveryMinutes: number | null;
  value: number | null;
  peak: boolean;
}

type Pair = { peak: number | null; rest: number | null };

export interface PeakStore {
  id: number;
  name: string;
  peakOrders: number;
  /** Average minutes to accept and to prepare, at peak and the rest of the day. */
  accept: Pair;
  prepare: Pair;
  /** How many minutes more both take at peak. */
  slower: number;
}

/** GET /v1/admin/reports/peak-hours?from=&to= */
export interface PeakReport {
  days: ReportPeriod;
  kpis: {
    orders: number;
    avgPerDay: number;
    peakHour: number | null;
    /** The PEAK_SIZE busiest hours, busiest first. */
    peakHours: number[];
    /** 0 Sunday to 6 Saturday. */
    busiestDay: number | null;
    /** % of the orders placed in the peak hours. */
    concentration: number;
  };
  /** Peak hours against the rest: late % (of the delivered deliveries), cancelled %, minutes to deliver, average order value. */
  compare: { late: Pair; cancelled: Pair; deliveryMinutes: Pair; value: Pair };
  /** heat[weekday][hour]: orders placed. */
  heat: number[][];
  hours: PeakHour[];
  /** Suppliers slower to accept and prepare at peak, slowest first. */
  stores: PeakStore[];
  notes: string[];
}

export const PEAK_SIZE = 3;
export const WEEKDAY_LABELS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'] as const;

const TOP_STORES = 10;
/** A supplier needs this many orders at peak and the rest of the day to be compared. */
const STORE_MIN = 2;
/** The rules' thresholds [Derived]. */
const CONCENTRATED = 40;
const LATE_GAP = 10;
const CANCEL_GAP = 5;
const SLOW_RATIO = 1.25;
const STORE_SLOWER = 10;

/** The rules the notes follow, as the page lists them. */
export const PEAK_NOTE_RULES = [
  'أكتر يوم شغل في الفترة',
  `${CONCENTRATED}٪ أو أكتر من الطلبات في ساعات الذروة (أكتر ${PEAK_SIZE} ساعات)`,
  `التأخير في الذروة أعلى من باقي اليوم بـ ${LATE_GAP} نقط أو أكتر`,
  `الإلغاء في الذروة أعلى من باقي اليوم بـ ${CANCEL_GAP} نقط أو أكتر`,
  `التوصيل في الذروة أبطأ من باقي اليوم بـ ${Math.round((SLOW_RATIO - 1) * 100)}٪ أو أكتر`,
  `مورد بيتأخر ${STORE_SLOWER} دقايق أو أكتر زيادة في القبول والتجهيز وقت الذروة`,
] as const;

const cents = (n: number) => Math.round(n * 100) / 100;
const percent = (part: number, whole: number) => (whole ? Math.round((part / whole) * 1000) / 10 : 0);
const avg = (list: number[]) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : null);
const minutes = (list: (number | null)[]) => {
  const a = avg(list.filter((n): n is number => n !== null));
  return a === null ? null : Math.round(a);
};
const isStopped = (s: OrderStatus) => s === 'cancelled' || s === 'rejected';
const weekdayOf = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay();

/** Late: delivered after the time a later delivery was set for, or after the store's minutes from placing. */
export function isLateDelivery(o: { placedAt: Date; scheduledFor: Date | null; deliveredAt: Date; promisedMinutes: number }): boolean {
  const due = o.scheduledFor ?? new Date(o.placedAt.getTime() + o.promisedMinutes * 60_000);
  return o.deliveredAt.getTime() > due.getTime();
}

/** How many of each weekday (Sunday first) the period has. */
export function weekdaysIn(period: ReportPeriod): number[] {
  const counts = Array.from({ length: 7 }, () => 0);
  const [y, m, d] = period.from.split('-').map(Number) as [number, number, number];
  for (let i = 0; ; i++) {
    const day = new Date(Date.UTC(y, m - 1, d + i)).toISOString().slice(0, 10);
    if (day > period.to) return counts;
    counts[weekdayOf(day)]! += 1;
  }
}

function side(list: PeakOrder[]) {
  const delivered = list.filter((o) => o.status === 'delivered');
  const known = list.filter((o) => o.late !== null);
  return {
    late: known.length ? percent(known.filter((o) => o.late).length, known.length) : null,
    cancelled: list.length ? percent(list.filter((o) => isStopped(o.status)).length, list.length) : null,
    deliveryMinutes: minutes(list.map((o) => o.deliveryMinutes)),
    value: delivered.length ? cents(avg(delivered.map((o) => o.value))!) : null,
  };
}

function notes(r: Omit<PeakReport, 'notes'>, perWeekday: number[]): string[] {
  const out: string[] = [];
  const { kpis, compare } = r;
  if (!kpis.orders) return out;
  if (kpis.busiestDay !== null) {
    out.push(`أكتر يوم شغل: ${WEEKDAY_LABELS[kpis.busiestDay]} (متوسط ${perWeekday[kpis.busiestDay]} طلب في اليوم).`);
  }
  if (kpis.concentration >= CONCENTRATED) {
    out.push(`${kpis.concentration}٪ من الطلبات في ساعات الذروة (${kpis.peakHours.map((h) => hourLabel(h)).join('، ')}). جهّز مندوبين أكتر في الوقت ده.`);
  }
  const { late, cancelled, deliveryMinutes } = compare;
  if (late.peak !== null && late.rest !== null && late.peak - late.rest >= LATE_GAP) {
    out.push(`التأخير في الذروة ${late.peak}٪ مقابل ${late.rest}٪ باقي اليوم. زوّد المندوبين أو زوّد وقت التوصيل للموردين المزحومين.`);
  }
  if (cancelled.peak !== null && cancelled.rest !== null && cancelled.peak - cancelled.rest >= CANCEL_GAP) {
    out.push(`الإلغاء في الذروة ${cancelled.peak}٪ مقابل ${cancelled.rest}٪ باقي اليوم. راجع تقرير الطلبات الملغية للأسباب.`);
  }
  if (deliveryMinutes.peak !== null && deliveryMinutes.rest && deliveryMinutes.peak >= deliveryMinutes.rest * SLOW_RATIO) {
    out.push(`التوصيل في الذروة بياخد ${deliveryMinutes.peak} دقيقة في المتوسط مقابل ${deliveryMinutes.rest} باقي اليوم.`);
  }
  for (const s of r.stores.filter((s) => s.slower >= STORE_SLOWER).slice(0, 3)) {
    out.push(`${s.name} بيتأخر ${s.slower} دقيقة زيادة في الذروة في القبول والتجهيز. اقترح عليه يفعّل "زحمة" أو يزوّد التجهيز.`);
  }
  return out;
}

/** The report from the orders placed in the period. */
export function peakReport(period: ReportPeriod, orders: PeakOrder[]): PeakReport {
  const counts = weekdaysIn(period);
  const dayCount = counts.reduce((a, b) => a + b, 0);
  const heat = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => 0));
  const byHour: PeakOrder[][] = Array.from({ length: 24 }, () => []);
  const hourOf = new Map<PeakOrder, number>();
  for (const o of orders) {
    const at = new Date(o.placedAt);
    const hour = cairoHour(at);
    hourOf.set(o, hour);
    heat[weekdayOf(cairoDay(at))]![hour]! += 1;
    byHour[hour]!.push(o);
  }

  const peakHours = byHour
    .map((list, hour) => ({ hour, n: list.length }))
    .filter((h) => h.n)
    .sort((a, b) => b.n - a.n || a.hour - b.hour)
    .slice(0, PEAK_SIZE)
    .map((h) => h.hour);
  const isPeak = (o: PeakOrder) => peakHours.includes(hourOf.get(o)!);
  const atPeak = orders.filter(isPeak);
  const rest = orders.filter((o) => !isPeak(o));

  // Picked before rounding: 1/3 and 1/4 both show as 0.3.
  const exact = heat.map((row, d) => (counts[d] ? row.reduce((a, b) => a + b, 0) / counts[d]! : 0));
  const perWeekday = exact.map((n) => Math.round(n * 10) / 10);
  const busiestDay = orders.length ? exact.indexOf(Math.max(...exact)) : null;

  const hours: PeakHour[] = byHour.map((list, hour) => {
    const delivered = list.filter((o) => o.status === 'delivered');
    return {
      hour,
      orders: list.length,
      avgPerDay: Math.round((list.length / dayCount) * 10) / 10,
      delivered: delivered.length,
      cancelled: list.filter((o) => isStopped(o.status)).length,
      late: list.filter((o) => o.late).length,
      deliveryMinutes: minutes(list.map((o) => o.deliveryMinutes)),
      value: delivered.length ? cents(avg(delivered.map((o) => o.value))!) : null,
      peak: peakHours.includes(hour),
    };
  });

  const p = side(atPeak);
  const q = side(rest);
  const compare = {
    late: { peak: p.late, rest: q.late },
    cancelled: { peak: p.cancelled, rest: q.cancelled },
    deliveryMinutes: { peak: p.deliveryMinutes, rest: q.deliveryMinutes },
    value: { peak: p.value, rest: q.value },
  };

  const storeIds = [...new Set(orders.map((o) => o.store.id))];
  const stores: PeakStore[] = storeIds
    .flatMap((id) => {
      const peakList = atPeak.filter((o) => o.store.id === id);
      const restList = rest.filter((o) => o.store.id === id);
      if (peakList.length < STORE_MIN || restList.length < STORE_MIN) return [];
      const accept = { peak: minutes(peakList.map((o) => o.acceptMinutes)), rest: minutes(restList.map((o) => o.acceptMinutes)) };
      const prepare = { peak: minutes(peakList.map((o) => o.prepareMinutes)), rest: minutes(restList.map((o) => o.prepareMinutes)) };
      // Compared only with timings on both sides: a missing one is not zero minutes.
      if (accept.peak === null || accept.rest === null || prepare.peak === null || prepare.rest === null) return [];
      const slower = accept.peak + prepare.peak - accept.rest - prepare.rest;
      if (slower <= 0) return [];
      return [{ id, name: peakList[0]!.store.name, peakOrders: peakList.length, accept, prepare, slower }];
    })
    .sort((a, b) => b.slower - a.slower || a.id - b.id)
    .slice(0, TOP_STORES);

  const base = {
    days: period,
    kpis: {
      orders: orders.length,
      avgPerDay: Math.round((orders.length / dayCount) * 10) / 10,
      peakHour: peakHours[0] ?? null,
      peakHours,
      busiestDay,
      concentration: percent(atPeak.length, orders.length),
    },
    compare,
    heat,
    hours,
    stores,
  };
  return { ...base, notes: notes(base, perWeekday) };
}
