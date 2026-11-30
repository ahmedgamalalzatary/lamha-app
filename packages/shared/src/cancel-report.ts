// تقرير الطلبات الملغية (D8, docs/phases.md "Dashboard updates"): the orders cancelled or rejected in
// the period, by when they stopped. The API reads the rows; everything else is counted here.
// [Derived] The rate is of the orders that ended in the period (stopped or delivered); "late" is
// isLateCancel; uncategorized means no reason was kept; the notes follow the fixed rules below.
import { CANCEL_PARTIES, CANCEL_PARTY_LABELS, CANCEL_REASONS, type CancelParty, type CancelReason, cancelReasonLabel, isLateCancel } from './cancel.js';
import { cairoDay } from './driver-money.js';
import { ORDER_STATUSES, type OrderStatus, orderStatusLabel } from './enums.js';
import { cairoHour, type ReportPeriod } from './report.js';

/** One stopped order. */
export interface CancelRow {
  id: number;
  code: string;
  status: 'cancelled' | 'rejected';
  placedAt: string;
  cancelledAt: string;
  store: { id: number; name: string };
  customer: { id: number; name: string; phone: string };
  courier: { id: number; name: string } | null;
  /** The status it had when it stopped; null when not known. */
  stage: OrderStatus | null;
  party: CancelParty | null;
  reason: CancelReason | null;
  note: string | null;
  /** Its total, and the app's share it would have made. */
  value: number;
  commission: number;
  /** From placed to stopped. */
  minutes: number;
}

/** A group's count and its share of all stopped orders (%, one decimal). */
export interface CancelGroup {
  key: string;
  label: string;
  count: number;
  share: number;
}

/** GET /v1/admin/reports/cancellations?from=&to= */
export interface CancelsReport {
  days: ReportPeriod;
  kpis: {
    count: number;
    /** % of the orders that ended in the period: stopped, or delivered. */
    rate: number;
    value: number;
    /** حق التطبيق not earned. */
    commission: number;
    avgMinutes: number;
    /** Stopped at قيد التجهيز or after. */
    late: number;
    /** No reason kept. */
    uncategorized: number;
  };
  byParty: CancelGroup[];
  byReason: CancelGroup[];
  byStage: CancelGroup[];
  /** Stopped in each Cairo hour, 0 to 23. */
  byHour: number[];
  /** Every day of the period, and the count so far. */
  daily: { day: string; count: number; total: number }[];
  topStores: { id: number; name: string; count: number }[];
  topCustomers: { id: number; name: string; phone: string; count: number }[];
  topCouriers: { id: number; name: string; count: number }[];
  notes: string[];
  /** Newest first. */
  rows: CancelRow[];
}

const TOP = 5;
const UNKNOWN = 'unknown';
const UNKNOWN_LABEL = 'غير محدد';

/** The rules' thresholds [Derived]. */
const HIGH_RATE = 15;
const SUPPLIER_SHARE = 40;
const LATE_SHARE = 30;
const MANY = 3;

/** The rules the notes follow, as the page lists them. */
export const CANCEL_NOTE_RULES = [
  `نسبة الإلغاء ${HIGH_RATE}٪ أو أكتر من الطلبات اللي خلصت`,
  `مورد عليه ${SUPPLIER_SHARE}٪ أو أكتر من الإلغاءات بسبب المورد (${MANY} أو أكتر)`,
  'أي طلب ملغي من غير سبب',
  `${LATE_SHARE}٪ أو أكتر من الإلغاءات بعد ما المورد بدأ يجهز (${MANY} أو أكتر)`,
  `${MANY} طلبات أو أكتر اتلغت عشان مفيش مندوب`,
  `${MANY} طلبات صيدلية أو أكتر خلصت مهلتها`,
  `عميل لغى ${MANY} طلبات أو أكتر بنفسه`,
  `مندوب عليه ${MANY} إلغاءات أو أكتر`,
] as const;

const cents = (n: number) => Math.round(n * 100) / 100;
const percent = (part: number, whole: number) => (whole ? Math.round((part / whole) * 1000) / 10 : 0);
const two = (h: number) => String(h).padStart(2, '0');

/** "من 19:00 لـ 20:00". */
export const hourLabel = (h: number) => `من ${two(h)}:00 لـ ${two((h + 1) % 24)}:00`;

/** "1 طلب", "3 طلبات", "11 طلب". */
const ordersText = (n: number) => (n >= 3 && n <= 10 ? `${n} طلبات` : `${n} طلب`);

function groups<K extends string>(rows: CancelRow[], keyOf: (r: CancelRow) => K | null, order: readonly K[], label: (k: K) => string, unknown = UNKNOWN_LABEL): CancelGroup[] {
  const counts = new Map<string, number>();
  for (const r of rows) {
    const k = keyOf(r) ?? UNKNOWN;
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const rank = (k: string) => (k === UNKNOWN ? order.length : order.indexOf(k as K));
  return [...counts]
    .sort(([a, x], [b, y]) => y - x || rank(a) - rank(b))
    .map(([key, count]) => ({ key, label: key === UNKNOWN ? unknown : label(key as K), count, share: percent(count, rows.length) }));
}

function top<T extends { id: number }>(items: T[]): (T & { count: number })[] {
  const found = new Map<number, T & { count: number }>();
  for (const item of items) {
    const seen = found.get(item.id);
    if (seen) seen.count += 1;
    else found.set(item.id, { ...item, count: 1 });
  }
  return [...found.values()].sort((a, b) => b.count - a.count || a.id - b.id);
}

function days(period: ReportPeriod): string[] {
  const [y, m, d] = period.from.split('-').map(Number) as [number, number, number];
  const list: string[] = [];
  for (let i = 0; ; i++) {
    const day = new Date(Date.UTC(y, m - 1, d + i)).toISOString().slice(0, 10);
    if (day > period.to) return list;
    list.push(day);
  }
}

/** part / whole reaches `pct`%, before any rounding (the shown percentages are rounded). */
const atLeast = (part: number, whole: number, pct: number) => whole > 0 && part * 100 >= pct * whole;

function notes(rows: CancelRow[], kpis: CancelsReport['kpis'], ended: number): string[] {
  const out: string[] = [];
  if (!rows.length) return out;
  if (atLeast(kpis.count, ended, HIGH_RATE)) {
    out.push(`نسبة الإلغاء ${kpis.rate}٪ من الطلبات اللي خلصت في الفترة، أعلى من ${HIGH_RATE}٪. راجع أكتر الأسباب تحت.`);
  }
  const bySupplier = rows.filter((r) => r.party === 'supplier');
  const [worst] = top(bySupplier.map((r) => r.store));
  if (worst && bySupplier.length >= MANY && worst.count >= MANY && atLeast(worst.count, bySupplier.length, SUPPLIER_SHARE)) {
    out.push(
      `${worst.name} عليه ${worst.count} من ${bySupplier.length} إلغاءات بسبب المورد (${percent(worst.count, bySupplier.length)}٪). راجع معاه توفر الأصناف ومواعيد الشغل.`,
    );
  }
  if (kpis.uncategorized) {
    out.push(`${ordersText(kpis.uncategorized)} ملغي من غير سبب: اترفض من نسخة قديمة من التطبيق أو اتلغى قبل ما الأسباب تتسجل.`);
  }
  if (kpis.late >= MANY && atLeast(kpis.late, kpis.count, LATE_SHARE)) {
    out.push(`${percent(kpis.late, kpis.count)}٪ من الإلغاءات حصلت بعد ما المورد بدأ يجهز (${ordersText(kpis.late)}). دي أغلى إلغاءات: راجع السبب مع المورد والمندوب.`);
  }
  const noCourier = rows.filter((r) => r.reason === 'no_courier');
  if (noCourier.length >= MANY) {
    const hours = Array.from({ length: 24 }, () => 0);
    for (const r of noCourier) hours[cairoHour(new Date(r.cancelledAt))]! += 1;
    const peak = hours.indexOf(Math.max(...hours));
    out.push(`${ordersText(noCourier.length)} اتلغت عشان مفيش مندوب، أغلبها ${hourLabel(peak)}. زوّد المندوبين في الوقت ده.`);
  }
  const expired = rows.filter((r) => r.reason === 'approval_expired').length;
  if (expired >= MANY) out.push(`${ordersText(expired)} صيدلية خلصت مهلتها من غير رد. راجع مع الصيدليات سرعة التسعير.`);
  for (const c of top(rows.filter((r) => r.party === 'customer').map((r) => r.customer))) {
    if (c.count >= MANY) out.push(`العميل ${c.name} (${c.phone}) لغى ${ordersText(c.count)} بنفسه. راجع حسابه.`);
  }
  for (const c of top(rows.filter((r) => r.party === 'courier' && r.courier).map((r) => r.courier!))) {
    if (c.count >= MANY) out.push(`المندوب ${c.name} عليه ${c.count} إلغاءات. راجع معاه السبب.`);
  }
  return out;
}

/** The report from the period's stopped orders and how many were delivered in it. */
export function cancelsReport(period: ReportPeriod, rows: CancelRow[], delivered: number): CancelsReport {
  const count = rows.length;
  const sum = (f: (r: CancelRow) => number) => rows.reduce((n, r) => n + f(r), 0);
  const kpis: CancelsReport['kpis'] = {
    count,
    rate: percent(count, count + delivered),
    value: cents(sum((r) => r.value)),
    commission: cents(sum((r) => r.commission)),
    avgMinutes: count ? Math.round(sum((r) => r.minutes) / count) : 0,
    late: rows.filter((r) => r.stage !== null && isLateCancel(r.stage)).length,
    uncategorized: rows.filter((r) => r.reason === null).length,
  };

  const byHour = Array.from({ length: 24 }, () => 0);
  const perDay = new Map<string, number>();
  for (const r of rows) {
    const at = new Date(r.cancelledAt);
    byHour[cairoHour(at)]! += 1;
    perDay.set(cairoDay(at), (perDay.get(cairoDay(at)) ?? 0) + 1);
  }
  let total = 0;
  const daily = days(period).map((day) => {
    const n = perDay.get(day) ?? 0;
    total += n;
    return { day, count: n, total };
  });

  return {
    days: period,
    kpis,
    byParty: groups(rows, (r) => r.party, CANCEL_PARTIES, (k) => CANCEL_PARTY_LABELS[k]),
    byReason: groups(rows, (r) => r.reason, CANCEL_REASONS, (k) => cancelReasonLabel(k), cancelReasonLabel(null)),
    byStage: groups(rows, (r) => r.stage, ORDER_STATUSES, (k) => orderStatusLabel(k)),
    byHour,
    daily,
    topStores: top(rows.map((r) => r.store)).slice(0, TOP),
    topCustomers: top(rows.map((r) => r.customer)).slice(0, TOP),
    topCouriers: top(rows.flatMap((r) => (r.courier ? [r.courier] : []))).slice(0, TOP),
    notes: notes(rows, kpis, count + delivered),
    rows: [...rows].sort((a, b) => b.cancelledAt.localeCompare(a.cancelledAt) || b.id - a.id),
  };
}
