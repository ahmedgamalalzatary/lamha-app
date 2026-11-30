// The reports' shared period (D0, docs/phases.md "Dashboard updates"): Cairo days written
// "YYYY-MM-DD", both ends included. The API turns them into instants with cairoDayRange.
import { isDayString } from './driver-money.js';
import type { OrderStatus } from './enums.js';
import type { OwnRecord } from './regulation.js';

export const REPORT_PRESETS = ['today', 'yesterday', 'last7', 'last30', 'thisMonth', 'lastMonth', 'custom'] as const;
export type ReportPreset = (typeof REPORT_PRESETS)[number];

export const REPORT_PRESET_LABELS: Record<ReportPreset, string> = {
  today: 'اليوم',
  yesterday: 'أمس',
  last7: 'آخر 7 أيام',
  last30: 'آخر 30 يوم',
  thisMonth: 'الشهر ده',
  lastMonth: 'الشهر اللي فات',
  custom: 'من تاريخ لتاريخ',
};

/** A report opens on this one; it ends today [Derived]. */
export const DEFAULT_REPORT_PRESET = 'last30' satisfies ReportPreset;

/** The longest period a report takes: a year, leap day included [Derived]. */
export const REPORT_DAYS_MAX = 366;

export interface ReportPeriod {
  from: string;
  to: string;
}

const parts = (day: string) => day.split('-').map(Number) as [number, number, number];
const dayOf = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10);

/** The days a preset covers, from today ("YYYY-MM-DD" in Cairo). */
export function presetPeriod(preset: Exclude<ReportPreset, 'custom'>, today: string): ReportPeriod {
  const [y, m, d] = parts(today);
  switch (preset) {
    case 'today':
      return { from: today, to: today };
    case 'yesterday':
      return { from: dayOf(y, m, d - 1), to: dayOf(y, m, d - 1) };
    case 'last7':
      return { from: dayOf(y, m, d - 6), to: today };
    case 'last30':
      return { from: dayOf(y, m, d - 29), to: today };
    case 'thisMonth':
      return { from: dayOf(y, m, 1), to: today };
    case 'lastMonth':
      return { from: dayOf(y, m - 1, 1), to: dayOf(y, m, 0) };
  }
}

/** The first preset (in the list's order) covering exactly these days; 'custom' when none does. */
export function presetOf(period: ReportPeriod, today: string): ReportPreset {
  const found = REPORT_PRESETS.find((p) => {
    if (p === 'custom') return false;
    const days = presetPeriod(p, today);
    return days.from === period.from && days.to === period.to;
  });
  return found ?? 'custom';
}

/** How many days, both ends included. */
export function periodDays(period: ReportPeriod): number {
  const [fy, fm, fd] = parts(period.from);
  const [ty, tm, td] = parts(period.to);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86_400_000) + 1;
}

/** What is wrong with a period, or null: real days, the first not after the last, none past today, a year at most. */
export function periodProblem(period: ReportPeriod, today: string): 'date' | 'order' | 'future' | 'long' | null {
  if (!isDayString(period.from) || !isDayString(period.to)) return 'date';
  if (period.from > period.to) return 'order';
  if (period.to > today) return 'future';
  if (periodDays(period) > REPORT_DAYS_MAX) return 'long';
  return null;
}

// الرئيسية (D2).

/** The statuses of an order still going: الطلبات الحالية. */
export const CURRENT_STATUSES = ['pending_review', 'awaiting_approval', 'preparing', 'ready', 'out_for_delivery'] as const satisfies readonly OrderStatus[];
export type CurrentStatus = (typeof CURRENT_STATUSES)[number];

/** GET /v1/admin/reports/home?from=&to= */
export interface HomeReport {
  days: ReportPeriod;
  /** Going now, whatever the period: how many at each status. */
  current: Record<CurrentStatus, number>;
  /** المستلمة: delivered in the period (by when it was delivered). */
  delivered: number;
  /** What the delivered orders came to (their totals) and the app's share of them. */
  sales: number;
  commission: number;
  /** Placed in the period, however they ended. */
  orders: number;
  /** Customers who signed up in the period. */
  signUps: number;
  /** Customers whose first delivered order was delivered in the period. */
  firstOrders: number;
}

// تقرير الإيرادات and the partner's التقارير (D4). Money from the orders delivered in the period.

export interface RevenueRow {
  storeId: number;
  name: string;
  /** Delivered in the period. */
  orders: number;
  /** The items' prices (no delivery fee). */
  sales: number;
  /** حق التطبيق. */
  commission: number;
  /** What the supplier makes: sales less its own discounts and the app's share. */
  net: number;
  /** D5: its rewards and penalties added in the period. */
  rewards: number;
  penalties: number;
  /** net + rewards − penalties. */
  final: number;
}

/** GET /v1/admin/reports/revenue?from=&to= */
export interface RevenueReport {
  days: ReportPeriod;
  /** How many suppliers sold in the period. */
  suppliers: number;
  totals: Omit<RevenueRow, 'storeId' | 'name'>;
  /** Suppliers that sold or have a reward or penalty in the period, most sales first. */
  rows: RevenueRow[];
}

/** GET /v1/reports/store?from=&to= (a partner: its own store; the admin: ?storeId=). */
export interface StoreReport {
  days: ReportPeriod;
  store: { id: number; name: string };
  /** Placed in the period, and how many of those were delivered, rejected or cancelled. */
  counts: { placed: number; delivered: number; rejected: number; cancelled: number };
  /** From the orders delivered in the period. */
  statement: {
    sales: number;
    commission: number;
    net: number;
    /** Handed over in cash by the app's couriers at pickup ("استلم من المندوب"). */
    fromCouriers: number;
    /** D5: the rewards and penalties added in the period, and net + rewards − penalties. */
    rewards: number;
    penalties: number;
    final: number;
  };
  /** D5: those rewards and penalties, newest first. */
  records: OwnRecord[];
  /** The most ordered items of the delivered orders, by quantity (10 at most). */
  topItems: { name: string; quantity: number; sales: number }[];
  /** Orders placed in each Cairo hour, 0 to 23. */
  hours: number[];
}

const CAIRO_HOUR = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', hourCycle: 'h23' });

/** The hour (0 to 23) of an instant in Cairo. */
export const cairoHour = (at: Date) => Number(CAIRO_HOUR.format(at)) % 24;
