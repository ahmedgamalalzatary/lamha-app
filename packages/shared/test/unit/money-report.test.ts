import { describe, expect, it } from 'vitest';
import { canRedeem, pointsDraftProblems, pointsPreview, WALLET_REASON_LABELS } from '../../src/money-report.js';

const ok = { earnEvery: '10', pointValue: '0.1', minimum: '100' };

describe('pointsDraftProblems (D17): the settings page checks each value', () => {
  it('passes good values', () => {
    expect(pointsDraftProblems(ok)).toEqual({ earnEvery: null, pointValue: null, minimum: null });
    expect(pointsDraftProblems({ ...ok, pointValue: '0', minimum: '0' })).toEqual({ earnEvery: null, pointValue: null, minimum: null });
  });

  it('needs an amount over 0 with two decimals at most, up to the cap', () => {
    expect(pointsDraftProblems({ ...ok, earnEvery: '0' }).earnEvery).toBe('اكتب مبلغ أكبر من صفر، برقمين عشريين على الأكتر');
    expect(pointsDraftProblems({ ...ok, earnEvery: '1.234' }).earnEvery).not.toBeNull();
    expect(pointsDraftProblems({ ...ok, earnEvery: '' }).earnEvery).not.toBeNull();
    expect(pointsDraftProblems({ ...ok, earnEvery: '100001' }).earnEvery).toBe('أقصى حاجة 100,000 ج.م');
  });

  it("will not let a point pay what earned it or more", () => {
    expect(pointsDraftProblems({ ...ok, pointValue: '10' }).pointValue).toBe('قيمة النقطة لازم تكون أقل من المبلغ اللي بيكسبها، وإلا العميل ياخد أكتر من اللي دفعه');
    expect(pointsDraftProblems({ ...ok, pointValue: '0.12345' }).pointValue).not.toBeNull();
    expect(pointsDraftProblems({ ...ok, pointValue: '-1' }).pointValue).not.toBeNull();
  });

  it('needs whole points for the minimum', () => {
    expect(pointsDraftProblems({ ...ok, minimum: '2.5' }).minimum).toBe('اكتب عدد نقاط صحيح، صفر أو أكتر');
    expect(pointsDraftProblems({ ...ok, minimum: '1000001' }).minimum).not.toBeNull();
  });
});

describe('pointsPreview (D17)', () => {
  it('says the rule in words, with the share back and when they can redeem', () => {
    expect(pointsPreview({ earnEvery: 10, pointValue: 0.1, minimum: 100 })).toEqual({
      lines: [
        'طلب بـ 200.00 ج.م يكسب 20 نقطة، قيمتها 2.00 ج.م',
        'كل 10.00 ج.م من المنتجات = نقطة، والنقطة بـ 0.10 ج.م: يرجع للعميل 1٪ من مشترياته',
        'يستبدل من 100 نقطة (10.00 ج.م)، يعني بعد مشتريات 1000.00 ج.م تقريباً',
      ],
      returnPercent: 1,
      high: false,
    });
  });

  it('warns at a high rate, and says any amount with no minimum', () => {
    const p = pointsPreview({ earnEvery: 10, pointValue: 1.5, minimum: 0 });
    expect(p).toMatchObject({ returnPercent: 15, high: true });
    expect(p.lines[2]).toBe('يستبدل أي عدد نقاط');
  });
});

describe('canRedeem (D17)', () => {
  it('is a balance at or over the minimum, above 0', () => {
    expect(canRedeem(100, 100)).toBe(true);
    expect(canRedeem(99, 100)).toBe(false);
    expect(canRedeem(0, 0)).toBe(false);
    expect(canRedeem(5, 0)).toBe(true);
    expect(WALLET_REASON_LABELS.refund).toBe('رجوع فلوس طلب');
  });
});
