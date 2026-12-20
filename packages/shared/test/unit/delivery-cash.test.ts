import { describe, expect, it } from 'vitest';
import { asksCollected, CASH_EXTRA_MAX, cashExtra, collectedProblem, takeBackPlan } from '../../src/delivery-cash.js';
import { cashGap } from '../../src/settlement.js';

describe('the cash collected on delivery (owner, 2026-12-20)', () => {
  it('asks only on a delivery whose cash he collects at the door', () => {
    expect(asksCollected({ mode: 'delivery', sendWhat: null, due: 1120 })).toBe(true);
    // "ابعت أي حاجة": the cash is taken at pickup.
    expect(asksCollected({ mode: 'delivery', sendWhat: 'documents', due: 60 })).toBe(false);
    // Fully paid from the wallet or points: nothing to collect.
    expect(asksCollected({ mode: 'delivery', sendWhat: null, due: 0 })).toBe(false);
    expect(asksCollected({ mode: 'pickup', sendWhat: null, due: 85 })).toBe(false);
  });

  it('takes only more than the cash due, and at most 1,000 more', () => {
    expect(CASH_EXTRA_MAX).toBe(1000);
    expect(collectedProblem(1200, 1120)).toBeNull();
    expect(collectedProblem(1120, 1120)).toBe('not_more');
    expect(collectedProblem(1100, 1120)).toBe('not_more');
    expect(collectedProblem(2120, 1120)).toBeNull();
    expect(collectedProblem(2120.01, 1120)).toBe('too_much');
    expect(collectedProblem(Number.NaN, 1120)).toBe('not_more');
  });

  it('the extra is what he took over the cash due; none when he took the exact amount', () => {
    expect(cashExtra(1200, 1120)).toBe(80);
    expect(cashExtra(1120.5, 1120.25)).toBe(0.25);
    expect(cashExtra(null, 1120)).toBe(0);
  });

  it("the extra is app money in his hand until the تصفير", () => {
    const order = { total: 1120, walletPaid: 0, pointsPaid: 0, storeFromDriver: 1000, earning: 30 };
    expect(cashGap(order)).toBe(90);
    expect(cashGap({ ...order, extra: 80 })).toBe(170);
  });

  it('taking it back: all of it when the wallet covers it, else what is there once the admin confirms', () => {
    expect(takeBackPlan(80, 200, false)).toEqual({ take: 80, writtenOff: 0 });
    expect(takeBackPlan(80, 80, false)).toEqual({ take: 80, writtenOff: 0 });
    expect(takeBackPlan(80, 30, false)).toBe('spent');
    expect(takeBackPlan(80, 30, true)).toEqual({ take: 30, writtenOff: 50 });
    expect(takeBackPlan(80, 0, true)).toEqual({ take: 0, writtenOff: 80 });
  });
});
