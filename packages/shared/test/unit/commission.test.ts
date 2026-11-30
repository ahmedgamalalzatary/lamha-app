import { describe, expect, it } from 'vitest';
import { commissionHint, isAppPercent, linesPayout, resolvePercent } from '../../src/commission.js';
import { payout } from '../../src/order.js';

describe('resolvePercent (D3: the most specific one wins)', () => {
  const none = { product: null, category: null, mainCategory: null, store: null, global: 10 };

  it('takes the product, then its category, then the main category, then the supplier, then the global percent', () => {
    expect(resolvePercent({ ...none, product: 20, category: 15, store: 12 })).toEqual({ percent: 20, from: 'product' });
    expect(resolvePercent({ ...none, category: 15, mainCategory: 14, store: 12 })).toEqual({ percent: 15, from: 'category' });
    expect(resolvePercent({ ...none, mainCategory: 14, store: 12 })).toEqual({ percent: 14, from: 'main_category' });
    expect(resolvePercent({ ...none, store: 12 })).toEqual({ percent: 12, from: 'store' });
    expect(resolvePercent(none)).toEqual({ percent: 10, from: 'global' });
  });

  it('keeps 0 as a percent of its own, not "inherit"', () => {
    expect(resolvePercent({ ...none, product: 0, store: 12 })).toEqual({ percent: 0, from: 'product' });
  });
});

describe('commissionHint', () => {
  it('says what an empty field follows, with its percent', () => {
    expect(commissionHint({ percent: 15, from: 'category' })).toBe('يتبع القسم ٪15');
    expect(commissionHint({ percent: 14, from: 'main_category' })).toBe('يتبع القسم الرئيسي ٪14');
    expect(commissionHint({ percent: 12.5, from: 'store' })).toBe('يتبع المورد ٪12.5');
    expect(commissionHint({ percent: 10, from: 'global' })).toBe('يتبع النسبة العامة ٪10');
  });
});

describe('isAppPercent', () => {
  it('takes null (inherit) or 0 to 100 with two decimals at most', () => {
    for (const v of [null, 0, 7.5, 12.25, 100]) expect(isAppPercent(v)).toBe(true);
    for (const v of [-1, 100.01, 7.555, '10', undefined, Number.NaN]) expect(isAppPercent(v)).toBe(false);
  });
});

describe('linesPayout (D3: per line, fixed when placed)', () => {
  it('is exactly the old payout when every line has the same percent', () => {
    const lines = [
      { gross: 170, percent: 10 },
      { gross: 25, percent: 10 },
    ];
    for (const option of ['app_share', 'fee_only', 'nothing'] as const) {
      expect(linesPayout(lines, 195, option).payout).toEqual(payout(195, option, 10));
    }
  });

  it('works each line out with its own percent; the order\'s share is their sum', () => {
    const r = linesPayout(
      [
        { gross: 100, percent: 20 },
        { gross: 50, percent: 10 },
      ],
      150,
      'app_share',
    );
    expect(r.lines).toEqual([
      { base: 100, appShare: 20 },
      { base: 50, appShare: 5 },
    ]);
    expect(r.payout).toEqual({ appShare: 25, storeGets: 125, storeFromDriver: 125 });
  });

  it('shares a discount the store pays across the lines by their size', () => {
    // A 30 coupon the store pays, on 100 + 50: the lines count as 80 and 40.
    const r = linesPayout(
      [
        { gross: 100, percent: 20 },
        { gross: 50, percent: 10 },
      ],
      120,
      'app_share',
    );
    expect(r.lines).toEqual([
      { base: 80, appShare: 16 },
      { base: 40, appShare: 4 },
    ]);
    expect(r.payout.appShare).toBe(20);
  });

  it('keeps the lines adding up to the order\'s share after rounding', () => {
    const r = linesPayout(
      [
        { gross: 33.33, percent: 12.5 },
        { gross: 33.33, percent: 12.5 },
        { gross: 33.34, percent: 7.5 },
      ],
      100,
      'app_share',
    );
    const sum = Math.round(r.lines.reduce((n, l) => n + l.appShare, 0) * 100) / 100;
    expect(sum).toBe(r.payout.appShare);
    expect(r.payout.appShare).toBe(10.83);
  });

  it('takes nothing on "fee only", and nothing from free lines', () => {
    expect(linesPayout([{ gross: 100, percent: 20 }], 100, 'fee_only')).toEqual({
      lines: [{ base: 100, appShare: 0 }],
      payout: { appShare: 0, storeGets: 100, storeFromDriver: 100 },
    });
    expect(linesPayout([{ gross: 0, percent: 20 }], 0, 'app_share').payout).toEqual({ appShare: 0, storeGets: 0, storeFromDriver: 0 });
  });
});
