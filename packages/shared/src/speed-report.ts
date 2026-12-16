// تقرير سرعة القبول والتجهيز (D10, docs/phases.md "Dashboard updates"): for the orders placed in the
// period, each store's minutes to accept (placed → its answer: قيد التجهيز, or the price of a pharmacy
// request) and to prepare (قيد التجهيز → تم التجهيز), and each courier's minutes from the offer
// (the order reaching قيد التجهيز, or تم التجهيز for "ابعت أي حاجة") to taking it. Every store flow
// passes through تم التجهيز (nextStatus); the app's courier may leave before it (driverStep, B4), and
// then preparing ends when he leaves. [Derived] An order the admin gave a courier (🛵 in
// الطلبات) is not his taking; ranking needs SPEED_MIN_ORDERS orders.
import type { ReportPeriod } from './report.js';

/** One order placed in the period; null where it never got there. */
export interface SpeedOrder {
  store: { id: number; name: string };
  /** The courier who took it himself. */
  courier: { id: number; name: string } | null;
  acceptMinutes: number | null;
  prepareMinutes: number | null;
  takeMinutes: number | null;
}

export interface StoreSpeed {
  id: number;
  name: string;
  /** Orders it answered. */
  orders: number;
  accept: number | null;
  prepare: number | null;
  /** accept + prepare. */
  total: number;
}

export interface CourierSpeed {
  id: number;
  name: string;
  orders: number;
  take: number;
}

type Ranked = { id: number; name: string; minutes: number } | null;

/** GET /v1/admin/reports/speed?from=&to= */
export interface SpeedReport {
  days: ReportPeriod;
  /** Average minutes; how many orders were answered by a store and taken by a courier. */
  kpis: { accept: number | null; prepare: number | null; take: number | null; accepted: number; taken: number };
  /** Fastest first. */
  stores: StoreSpeed[];
  couriers: CourierSpeed[];
  fastest: { store: Ranked; courier: Ranked };
  slowest: { store: Ranked; courier: Ranked };
}

/** A store or courier is ranked fastest or slowest with this many orders [Derived]. */
export const SPEED_MIN_ORDERS = 3;

const avg = (list: (number | null)[]) => {
  const known = list.filter((n): n is number => n !== null);
  return known.length ? Math.round((known.reduce((a, b) => a + b, 0) / known.length) * 10) / 10 : null;
};
const round = (n: number) => Math.round(n * 10) / 10;

function groupBy<T>(items: T[], key: (item: T) => number): T[][] {
  const groups = new Map<number, T[]>();
  for (const item of items) {
    const list = groups.get(key(item));
    if (list) list.push(item);
    else groups.set(key(item), [item]);
  }
  return [...groups.values()];
}

function ends<T extends { id: number; name: string; orders: number }>(list: T[], minutes: (row: T) => number): { fastest: Ranked; slowest: Ranked } {
  const ranked = list.filter((r) => r.orders >= SPEED_MIN_ORDERS);
  const pick = (row: T | undefined): Ranked => (row ? { id: row.id, name: row.name, minutes: minutes(row) } : null);
  return { fastest: pick(ranked[0]), slowest: pick(ranked.length > 1 ? ranked.at(-1) : undefined) };
}

/** The report from the orders placed in the period. */
export function speedReport(period: ReportPeriod, orders: SpeedOrder[]): SpeedReport {
  const answered = orders.filter((o) => o.acceptMinutes !== null);
  const taken = orders.filter((o) => o.courier !== null && o.takeMinutes !== null);

  const stores: StoreSpeed[] = groupBy(answered, (o) => o.store.id)
    .map((list) => {
      const accept = avg(list.map((o) => o.acceptMinutes));
      const prepare = avg(list.map((o) => o.prepareMinutes));
      return { id: list[0]!.store.id, name: list[0]!.store.name, orders: list.length, accept, prepare, total: round((accept ?? 0) + (prepare ?? 0)) };
    })
    .sort((a, b) => a.total - b.total || a.id - b.id);
  const couriers: CourierSpeed[] = groupBy(taken, (o) => o.courier!.id)
    .map((list) => ({ id: list[0]!.courier!.id, name: list[0]!.courier!.name, orders: list.length, take: avg(list.map((o) => o.takeMinutes))! }))
    .sort((a, b) => a.take - b.take || a.id - b.id);

  const s = ends(stores, (r) => r.total);
  const c = ends(couriers, (r) => r.take);
  return {
    days: period,
    kpis: {
      accept: avg(answered.map((o) => o.acceptMinutes)),
      prepare: avg(answered.map((o) => o.prepareMinutes)),
      take: avg(taken.map((o) => o.takeMinutes)),
      accepted: answered.length,
      taken: taken.length,
    },
    stores,
    couriers,
    fastest: { store: s.fastest, courier: c.fastest },
    slowest: { store: s.slowest, courier: c.slowest },
  };
}
