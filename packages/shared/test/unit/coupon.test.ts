import { describe, expect, it } from 'vitest';
import { COUPON_PHONES_MAX, COUPON_STATUS_LABELS, couponStatus, couponSummary, couponWarnings, parsePhones } from '../../src/coupon.js';

const now = new Date('2026-11-26T12:00:00.000Z');
const base = { active: true, startsAt: null, endsAt: '2026-11-30T21:59:59.000Z', totalLimit: 100, used: 3 };

describe('couponStatus (D12)', () => {
  it('is switched off, not started, ended, used up or active, in that order', () => {
    expect(couponStatus(base, now)).toBe('active');
    expect(couponStatus({ ...base, active: false, used: 100 }, now)).toBe('off');
    expect(couponStatus({ ...base, startsAt: '2026-11-27T00:00:00.000Z' }, now)).toBe('scheduled');
    expect(couponStatus({ ...base, endsAt: '2026-11-25T00:00:00.000Z', used: 100 }, now)).toBe('ended');
    expect(couponStatus({ ...base, used: 100 }, now)).toBe('used_up');
    expect(couponStatus({ ...base, endsAt: null, totalLimit: null }, now)).toBe('active');
    expect(COUPON_STATUS_LABELS.used_up).toBe('مستنفد');
  });
});

describe('couponWarnings (D12): what an incomplete code is missing', () => {
  const full = { kind: 'percent' as const, maxDiscount: 50, endsAt: '2026-11-30T21:59:59.000Z', audience: 'listed' as const, customers: 3 };
  it('flags no end date, a percentage with no cap, and a customer list with nobody on it', () => {
    expect(couponWarnings(full)).toEqual([]);
    expect(couponWarnings({ ...full, endsAt: null, maxDiscount: null, customers: 0 })).toEqual(['من غير تاريخ انتهاء', 'نسبة من غير حد أقصى للخصم', 'لعملاء محددين ومفيش عملاء مربوطين']);
    expect(couponWarnings({ ...full, kind: 'amount', maxDiscount: null, audience: 'all', customers: 0 })).toEqual([]);
  });
});

describe('parsePhones (D12): numbers pasted from Excel or WhatsApp', () => {
  it('finds each number once, however it is written', () => {
    const text = '01554459196\n+20 100 000 0001, 01554459196\tأحمد: ٠١٢٠٠٠٠٠٠٠٢\n0020150000000 3; 01000000004 01000000005';
    expect(parsePhones(text)).toEqual({
      phones: ['01554459196', '01000000001', '01200000002', '01500000003', '01000000004', '01000000005'],
      invalid: [],
    });
  });

  it('lists what looks like a number but is not a mobile', () => {
    expect(parsePhones('0155445\nمحمد\n0225551234')).toEqual({ phones: [], invalid: ['0155445', '0225551234'] });
  });

  it('allows up to the limit', () => {
    expect(COUPON_PHONES_MAX).toBe(2000);
  });
});

describe('couponSummary (D12): the side summary on the add / edit page', () => {
  it('says the discount, the minimum, the uses, the audience and the end', () => {
    expect(
      couponSummary({
        kind: 'percent',
        value: 20,
        maxDiscount: 50,
        minOrder: 150,
        perCustomer: 1,
        totalLimit: 100,
        audience: 'new',
        storeName: null,
        paidBy: 'app',
        endsOn: '2026-11-30',
      }),
    ).toEqual(['خصم 20٪ بحد أقصى 50 ج.م', 'على طلبات من 150 ج.م', 'في كل المتاجر', 'للعملاء الجدد (لسه ما استلموش طلب)', 'مرة لكل عميل، و100 مرة في الإجمالي', 'التطبيق يتحمل الخصم', 'صالح حتى 2026-11-30']);
    expect(
      couponSummary({ kind: 'amount', value: 30, maxDiscount: null, minOrder: 0, perCustomer: 2, totalLimit: null, audience: 'all', storeName: 'كشري', paidBy: 'store', endsOn: '' }),
    ).toEqual(['خصم 30 ج.م', 'على أي طلب', 'في كشري بس', 'لكل العملاء', '2 مرات لكل عميل، من غير حد إجمالي', 'المورد يتحمل الخصم', 'من غير تاريخ انتهاء']);
  });
});
