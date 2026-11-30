import { describe, expect, it } from 'vitest';
import { LOYALTY_RULES, LOYALTY_SEGMENT_LABELS, LOYALTY_SEGMENTS, type LoyaltyFacts, loyaltySegments } from '../../src/loyalty-report.js';

const END = '2026-11-30';
const base: LoyaltyFacts = { firstOrder: '2026-01-01', lastOrder: '2026-11-20', orders: 1, delivered: 1, spent: 100, cancelled: 0, complaints: 0, lowestStars: null };
const one = (over: Partial<LoyaltyFacts>, others: LoyaltyFacts[] = []) => loyaltySegments([{ ...base, ...over }, ...others], END)[0];

describe('loyaltySegments (D15)', () => {
  it('جديد: the first order with the supplier in the last 30 days, ending on the period\'s last day', () => {
    expect(one({ firstOrder: '2026-11-01' })).toContain('new');
    expect(one({ firstOrder: '2026-10-31' })).not.toContain('new');
  });

  it('متكرر: three or more delivered', () => {
    expect(one({ orders: 3, delivered: 3 })).toContain('repeat');
    expect(one({ orders: 3, delivered: 2 })).not.toContain('repeat');
  });

  it('VIP: in the top 10% by spend with five or more orders', () => {
    const small = Array.from({ length: 19 }, () => ({ ...base, spent: 50 }));
    // 20 spenders: the top 2.
    expect(one({ orders: 5, spent: 500 }, small)).toContain('vip');
    expect(one({ orders: 4, spent: 500 }, small)).not.toContain('vip');
    const big = [{ ...base, spent: 900 }, { ...base, spent: 800 }, ...small.slice(2)];
    expect(one({ orders: 6, spent: 500 }, big)).not.toContain('vip');
    // Few customers: the top one at least.
    expect(one({ orders: 5, spent: 10 })).toContain('vip');
    expect(one({ orders: 5, spent: 0, delivered: 0 })).not.toContain('vip');
  });

  it('متعثر: a cancelled order, a complaint, or two stars or fewer', () => {
    expect(one({})).not.toContain('troubled');
    expect(one({ cancelled: 1 })).toContain('troubled');
    expect(one({ complaints: 1 })).toContain('troubled');
    expect(one({ lowestStars: 2 })).toContain('troubled');
    expect(one({ lowestStars: 3 })).not.toContain('troubled');
  });

  it('متسرب: ordered before, nothing in the last 60 days', () => {
    expect(one({ lastOrder: '2026-10-01', orders: 0, delivered: 0, spent: 0 })).toEqual(['lapsed']);
    expect(one({ lastOrder: '2026-10-02' })).not.toContain('lapsed');
  });

  it('may give several, in the fixed order; a rule line and label for each', () => {
    expect(one({ firstOrder: '2026-11-10', orders: 5, delivered: 4, spent: 400, cancelled: 1 })).toEqual(['new', 'repeat', 'vip', 'troubled']);
    expect(LOYALTY_SEGMENTS.every((s) => LOYALTY_RULES[s].startsWith(LOYALTY_SEGMENT_LABELS[s]))).toBe(true);
  });
});
