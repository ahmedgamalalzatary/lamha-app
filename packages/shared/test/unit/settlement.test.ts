import { describe, expect, it } from 'vitest';
import { cashGap, settledNotice, settlementBalance } from '../../src/settlement.js';

// A cash delivery: items 170, delivery 30, total 200; the app takes 10% (17).
const order = { total: 200, walletPaid: 0, pointsPaid: 0, earning: 30 };

describe('cashGap (D6): the app money a courier keeps from one delivered order', () => {
  it('option 2: he pays the store less the app share and keeps the delivery fee, so he owes the share', () => {
    expect(cashGap({ ...order, storeFromDriver: 153 })).toBe(17);
  });

  it('option 1: he pays the store everything and keeps his fee: nothing either way', () => {
    expect(cashGap({ ...order, storeFromDriver: 170 })).toBe(0);
  });

  it('option 3: he pays the store nothing, so he owes the items', () => {
    expect(cashGap({ ...order, storeFromDriver: 0 })).toBe(170);
  });

  it('a wallet or points payment means he collected less: the app owes him the gap', () => {
    expect(cashGap({ ...order, walletPaid: 50, storeFromDriver: 170 })).toBe(-50);
    expect(cashGap({ ...order, walletPaid: 20, pointsPaid: 10, storeFromDriver: 153 })).toBe(-13);
  });

  it('his own fee rule: earning more than the customer paid is owed to him, less is app money', () => {
    expect(cashGap({ ...order, earning: 25, storeFromDriver: 153 })).toBe(22);
    expect(cashGap({ ...order, earning: 40, storeFromDriver: 170 })).toBe(-10);
  });
});

describe('settlementBalance (D6)', () => {
  it('puts uncollected earnings, speed points and rewards on his side; app money and penalties on the app side', () => {
    const b = settlementBalance({ orders: 3, held: 51, uncollected: 10, points: 4, pointValue: 2.5, rewards: 20, penalties: 5 });
    expect(b).toEqual({
      orders: 3,
      owedToHim: { earnings: 10, points: 4, pointsCash: 10, rewards: 20, total: 40 },
      heHolds: { appCash: 51, penalties: 5, total: 56 },
      difference: 16,
      payer: 'driver',
    });
  });

  it('the app pays him when it owes more, and nobody pays when even', () => {
    expect(settlementBalance({ orders: 1, held: 0, uncollected: 0, points: 2, pointValue: 1.25, rewards: 30, penalties: 0 })).toMatchObject({ difference: 32.5, payer: 'app' });
    expect(settlementBalance({ orders: 1, held: 17, uncollected: 0, points: 0, pointValue: 2, rewards: 17, penalties: 0 })).toMatchObject({ difference: 0, payer: null });
  });
});

describe('settledNotice (D6)', () => {
  it('tells him who paid whom', () => {
    expect(settledNotice('app', 32.5, 'ar')).toEqual({ kind: 'driver_settled', title: 'تم التصفير', body: 'اتصفّى حسابك: التطبيق دفعلك 32.50 ج.م' });
    expect(settledNotice('driver', 16, 'ar').body).toBe('اتصفّى حسابك: دفعت للتطبيق 16.00 ج.م');
    expect(settledNotice(null, 0, 'ar').body).toBe('اتصفّى حسابك: من غير فرق');
    expect(settledNotice('driver', 16, 'en').body).toBe('Your account was settled: you paid the app 16.00 EGP');
  });
});
