// نشاط العملاء (D14, docs/phases.md "Dashboard updates"): for a period, the customers who opened the
// app or placed an order, how many orders each placed, and a suggested action per customer.
// [Derived] A customer is in the period when they opened the app on one of its days or placed an
// order in it; "ordered" is placing one, however it ended, so a customer who ordered stays among
// those who ordered whatever they did after. The suggested action follows ACTIVITY_RULES, first match.
import type { ReportCustomer } from './customer-report.js';
import type { ReportPeriod } from './report.js';

export const ACTIVITY_ACTIONS = ['coupon', 'call', 'check_cancels', 'loyalty', 'come_back'] as const;
export type ActivityAction = (typeof ACTIVITY_ACTIONS)[number];

export const ACTIVITY_ACTION_LABELS: Record<ActivityAction, string> = {
  coupon: 'ابعتله كوبون',
  call: 'كلّمه واعرف حصل إيه',
  check_cancels: 'راجع أسباب الإلغاء',
  loyalty: 'ابعتله شكر أو عرض ولاء',
  come_back: 'ابعتله عرض علشان يطلب تاني',
};

/** The rules, as the page shows them, in the order they are checked. */
export const ACTIVITY_RULES: readonly string[] = [
  'فتح التطبيق ومطلبش: ابعتله كوبون',
  'طلب وولا طلب اتسلم (كلها اتلغت أو اترفضت): كلّمه واعرف حصل إيه',
  'اتلغله أو اترفضله طلبين أو أكتر: راجع أسباب الإلغاء',
  'استلم 3 طلبات أو أكتر: ابعتله شكر أو عرض ولاء',
  'غير كده (استلم طلب أو اتنين): ابعتله عرض علشان يطلب تاني',
];

export const LOYAL_DELIVERED = 3;
export const MANY_CANCELLED = 2;

export function activityAction(r: { orders: number; delivered: number; cancelled: number }): ActivityAction {
  if (r.orders === 0) return 'coupon';
  if (r.delivered === 0) return 'call';
  if (r.cancelled >= MANY_CANCELLED) return 'check_cancels';
  if (r.delivered >= LOYAL_DELIVERED) return 'loyalty';
  return 'come_back';
}

export const ACTIVITY_FILTERS = [
  { value: 'all', label: 'الكل' },
  { value: 'ordered', label: 'طلبوا' },
  { value: 'browsed', label: 'فتحوا ومطلبوش' },
] as const;
export type ActivityFilter = (typeof ACTIVITY_FILTERS)[number]['value'];

export interface ActivityRow extends ReportCustomer {
  /** Days in the period they opened the app on. */
  openDays: number;
  /** "YYYY-MM-DD", Cairo, in the period; null for none. */
  lastOpened: string | null;
  /** Placed in the period. */
  orders: number;
  delivered: number;
  /** Cancelled or rejected. */
  cancelled: number;
  /** From the delivered ones. */
  spent: number;
  lastOrder: string | null;
  action: ActivityAction;
}

export const isOrdered = (r: Pick<ActivityRow, 'orders'>) => r.orders > 0;

export function activityShown(rows: ActivityRow[], filter: ActivityFilter): ActivityRow[] {
  if (filter === 'ordered') return rows.filter(isOrdered);
  if (filter === 'browsed') return rows.filter((r) => !isOrdered(r));
  return rows;
}

/** GET /v1/admin/reports/customers/activity?from=&to= */
export interface ActivityReport {
  days: ReportPeriod;
  kpis: {
    /** Opened the app or ordered. */
    customers: number;
    opened: number;
    ordered: number;
    /** Opened and placed no order. */
    browsed: number;
    /** Ordered with no app open kept (app builds before D1 send none). */
    orderedUnseen: number;
    /** Of those who opened, the share who ordered, in percent (one decimal). */
    conversion: number;
    orders: number;
  };
  rows: ActivityRow[];
}

/** The KPIs of a period's rows. */
export function activityKpis(rows: Pick<ActivityRow, 'openDays' | 'orders'>[]): ActivityReport['kpis'] {
  const opened = rows.filter((r) => r.openDays > 0);
  const openedOrdered = opened.filter((r) => r.orders > 0).length;
  return {
    customers: rows.length,
    opened: opened.length,
    ordered: rows.filter((r) => r.orders > 0).length,
    browsed: opened.length - openedOrdered,
    orderedUnseen: rows.filter((r) => r.orders > 0 && r.openDays === 0).length,
    conversion: opened.length ? Math.round((openedOrdered / opened.length) * 1000) / 10 : 0,
    orders: rows.reduce((n, r) => n + r.orders, 0),
  };
}
