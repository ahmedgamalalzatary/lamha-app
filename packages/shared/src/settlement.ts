// التصفير (D6). Owner's answers (2026-11-30): on a payout-option-2 store the courier already has his
// delivery money and owes the app its percentage; one tap records who pays whom the difference and
// zeroes both; it replaces "تم الصرف"; the first one counts everything he did before.
//
// [Derived] Every option the same way, from the cash: what he kept from an order (collected, less
// what he paid the store and the tip, which is his) against what he earned on it. More is app money
// in his hand; less (the wallet or points paid part of it) the app owes him.

import { formatMoney, type Locale } from './format.js';
import { notice } from './notification.js';

const cents = (n: number) => Math.round(n * 100) / 100;

/**
 * The app money he kept from one delivered order; negative when the app owes him. `extra`: what he took
 * over the cash due (owner, 2026-12-20), now in the customer's wallet, so app money in his hand.
 */
export function cashGap(o: { total: number; walletPaid: number; pointsPaid: number; storeFromDriver: number; earning: number; extra?: number }): number {
  return cents(o.total - o.walletPaid - o.pointsPaid - o.storeFromDriver - o.earning + (o.extra ?? 0));
}

export interface SettlementBalance {
  /** Delivered orders not yet settled. */
  orders: number;
  /** ليه: what the app owes him. */
  owedToHim: {
    /** His earnings the cash he collected did not cover. */
    earnings: number;
    points: number;
    /** The points at today's value. */
    pointsCash: number;
    rewards: number;
    total: number;
  };
  /** عليه: what he owes the app. */
  heHolds: {
    /** App money kept from his orders' cash. */
    appCash: number;
    penalties: number;
    total: number;
  };
  /** How much changes hands. */
  difference: number;
  /** Who pays it; null when even. */
  payer: 'app' | 'driver' | null;
}

export function settlementBalance(p: {
  orders: number;
  /** Σ of the positive cash gaps. */
  held: number;
  /** Σ of the negative cash gaps, as a positive number. */
  uncollected: number;
  points: number;
  pointValue: number;
  rewards: number;
  penalties: number;
}): SettlementBalance {
  const pointsCash = cents(p.points * p.pointValue);
  const owed = cents(p.uncollected + pointsCash + p.rewards);
  const holds = cents(p.held + p.penalties);
  const net = cents(owed - holds);
  return {
    orders: p.orders,
    owedToHim: { earnings: cents(p.uncollected), points: p.points, pointsCash, rewards: cents(p.rewards), total: owed },
    heHolds: { appCash: cents(p.held), penalties: cents(p.penalties), total: holds },
    difference: Math.abs(net),
    payer: net > 0 ? 'app' : net < 0 ? 'driver' : null,
  };
}

/** A past تصفير. */
export interface DriverSettlement {
  id: number;
  orders: number;
  owedToHim: number;
  heHolds: number;
  difference: number;
  payer: 'app' | 'driver' | null;
  by: { id: number; name: string } | null;
  createdAt: string;
}

/** POST /v1/admin/drivers/:id/settlements: the difference and payer the admin saw. */
export interface SettleInput {
  difference: number;
  payer: 'app' | 'driver' | null;
}

/** The courier's "تم التصفير" notice: who paid whom, and how much. */
export function settledNotice(payer: 'app' | 'driver' | null, difference: number, locale: Locale) {
  const amount = formatMoney(difference, locale);
  const what =
    payer === 'app'
      ? { ar: `التطبيق دفعلك ${amount}`, en: `the app paid you ${amount}` }
      : payer === 'driver'
        ? { ar: `دفعت للتطبيق ${amount}`, en: `you paid the app ${amount}` }
        : { ar: 'من غير فرق', en: 'nothing to pay' };
  return notice('driver_settled', locale, { what: what[locale] });
}
