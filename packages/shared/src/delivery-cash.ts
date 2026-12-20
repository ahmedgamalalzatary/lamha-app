// The cash collected on delivery (owner, 2026-12-20). On "تم التوصيل" the driver says what he took:
// the exact cash due, or another amount, more than it and at most CASH_EXTRA_MAX more (less is refused;
// he confirms the amount first). The extra goes to the customer's wallet and is app money in his hand
// until the تصفير. Only an order whose cash he collects at the door asks. Moving the order back takes
// the extra out of the wallet; when the customer already spent it the move is refused until the admin
// confirms, and then the wallet gives what it holds and the rest is written off.
import type { CartMode } from './cart.js';

const cents = (n: number) => Math.round(n * 100) / 100;

/** The most he may take over the cash due, against a slip like 11200 for 1120. */
export const CASH_EXTRA_MAX = 1000;

/** A delivery he collects cash for at the door: not "ابعت أي حاجة" (paid at pickup), not fully paid already. */
export function asksCollected(o: { mode: CartMode; sendWhat: string | null; due: number }): boolean {
  return o.mode === 'delivery' && o.sendWhat === null && o.due > 0;
}

/** Why "another amount" is refused: not more than the cash due, or more than CASH_EXTRA_MAX over it. */
export function collectedProblem(collected: number, due: number): 'not_more' | 'too_much' | null {
  if (!Number.isFinite(collected) || cents(collected) <= cents(due)) return 'not_more';
  return cents(collected - due) > CASH_EXTRA_MAX ? 'too_much' : null;
}

/** What he took over the cash due; 0 when he took the exact amount (null). */
export function cashExtra(collected: number | null, due: number): number {
  return collected === null ? 0 : Math.max(0, cents(collected - due));
}

/**
 * Moving a delivered order back: the extra out of the wallet. All of it when the wallet holds it;
 * otherwise 'spent' until the admin confirms, then what the wallet holds, the rest written off.
 */
export function takeBackPlan(extra: number, balance: number, confirmed: boolean): { take: number; writtenOff: number } | 'spent' {
  const held = Math.max(0, cents(balance));
  if (held >= extra) return { take: cents(extra), writtenOff: 0 };
  if (!confirmed) return 'spent';
  return { take: held, writtenOff: cents(extra - held) };
}

/** POST /v1/driver/orders/:id/delivered: what he took; without it, the exact cash due. */
export interface DeliveredInput {
  collected?: number;
}
