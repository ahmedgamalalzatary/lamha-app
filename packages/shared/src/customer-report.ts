// تقارير العملاء (D11, docs/phases.md "Dashboard updates"): five lists of customers, each row with
// the 🔔 (can be notified, D1) and a selection box for the send window (D13). Deleted accounts are
// never listed; disabled ones are listed with the 🔔 off.
// [Owner, 2026-11-30] "Active one week after sign-up" means opened the app from day 8 onwards (the
// sign-up day is day 1; app opens are kept since D1). Inactive means ordered before but not since a
// picked date (default 30 days ago).
// [Derived] "Ordered" means placed an order, however it ended; money is from delivered orders.
import { isDayString } from './driver-money.js';
import type { OrderStatus } from './enums.js';
import type { ReportPeriod } from './report.js';

export const CUSTOMER_REPORT_TABS = [
  { key: 'inactive', label: 'العملاء غير النشطين' },
  { key: 'never', label: 'العملاء اللي لم يطلبوا' },
  { key: 'top', label: 'الأكثر طلباً' },
  { key: 'purchases', label: 'العملاء ومشترياتهم' },
  { key: 'active', label: 'النشطين بعد أسبوع' },
  /** D14 (activity-report.ts). */
  { key: 'activity', label: 'نشاط العملاء' },
] as const;
export type CustomerReportTab = (typeof CUSTOMER_REPORT_TABS)[number]['key'];

export const ACTIVE_FROM_DAY = 8;
export const INACTIVE_DEFAULT_DAYS = 30;

const parts = (day: string) => day.split('-').map(Number) as [number, number, number];
const shift = (day: string, n: number) => {
  const [y, m, d] = parts(day);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};

/** The first day that counts as "active after a week" for a sign-up on `day`. */
export const activeFrom = (signUpDay: string) => shift(signUpDay, ACTIVE_FROM_DAY - 1);

export const defaultInactiveSince = (today: string) => shift(today, -INACTIVE_DEFAULT_DAYS);

export function inactiveSinceProblem(since: string, today: string): 'date' | 'future' | null {
  if (!isDayString(since)) return 'date';
  return since > today ? 'future' : null;
}

/** Whole days from `a` to `b`. */
export function daysBetween(a: string, b: string): number {
  const [ay, am, ad] = parts(a);
  const [by, bm, bd] = parts(b);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86_400_000);
}

/** A customer in a report row. */
export interface ReportCustomer {
  id: number;
  name: string;
  phone: string;
  /** 🔔 */
  canNotify: boolean;
  disabled: boolean;
  /** "YYYY-MM-DD", Cairo. */
  signedUp: string;
}

/** GET /v1/admin/reports/customers/inactive?since= */
export interface InactiveReport {
  since: string;
  rows: (ReportCustomer & { orders: number; spent: number; lastOrder: string; daysSince: number })[];
}

/** GET /v1/admin/reports/customers/never-ordered?from=&to= */
export interface NeverOrderedReport {
  days: ReportPeriod;
  signUps: number;
  rows: (ReportCustomer & { lastOpened: string | null })[];
}

/** GET /v1/admin/reports/customers/top?from=&to= */
export interface TopCustomersReport {
  days: ReportPeriod;
  rows: (ReportCustomer & { orders: number; delivered: number; cancelled: number; spent: number; average: number; lastOrder: string })[];
}

/** GET /v1/admin/reports/customers/active-after-week?from=&to= */
export interface ActiveAfterWeekReport {
  days: ReportPeriod;
  signUps: number;
  active: number;
  /** Of the active ones, how many ever placed an order. */
  ordered: number;
  rows: (ReportCustomer & { firstActiveDay: string; openDays: number; orders: number })[];
}

/** GET /v1/admin/reports/customers/:id/purchases?from=&to= */
export interface CustomerPurchases {
  days: ReportPeriod;
  customer: ReportCustomer;
  totals: { orders: number; delivered: number; spent: number };
  orders: { id: number; code: string; at: string; store: string; status: OrderStatus; total: number }[];
  /** What the delivered orders held, most bought first. */
  items: { name: string; quantity: number; spent: number }[];
}
