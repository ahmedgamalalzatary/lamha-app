import { describe, expect, it } from 'vitest';
import { ORDER_EDIT_REFUSALS, orderEditProblem, recalculateOrder, type RecalcInput } from '../../src/order-edit.js';
import { NOTICE_KINDS, notice } from '../../src/notification.js';

/** A delivery by the app's captains: two lines (100 + 2×25), fee 20, nothing paid ahead. */
const base = (over: Partial<RecalcInput> = {}): RecalcInput => ({
  lines: [
    { unitPrice: 100, quantity: 1, appSaving: 0, percent: 10 },
    { unitPrice: 25, quantity: 2, appSaving: 0, percent: 20 },
  ],
  itemsTotal: 0,
  mode: 'delivery',
  deliveredBy: 'platform',
  fee: 20,
  feeOverride: null,
  serviceFee: 0,
  freeDelivery: { from: null, paidBy: 'store' },
  coupon: null,
  adminDiscount: 0,
  payoutOption: 'commission_and_fee',
  appPercent: 10,
  paid: { wallet: 0, pointsSpent: 0, pointsPaid: 0 },
  earnEvery: 10,
  ...over,
});

describe('recalculateOrder (C2): an order edited by the admin', () => {
  it('rebuilds the items, the total and each line share', () => {
    const r = recalculateOrder(base());
    expect(r.itemsTotal).toBe(150);
    expect(r.deliveryFee).toBe(20);
    expect(r.total).toBe(170);
    expect(r.lineShares).toEqual([10, 10]);
    expect(r.appShare).toBe(20);
    expect(r.storeGets).toBe(130);
    expect(r.storeFromDriver).toBe(130);
    expect(r.pointsEarned).toBe(15);
  });

  it('a quantity change moves every money figure', () => {
    const r = recalculateOrder(base({ lines: [{ unitPrice: 100, quantity: 3, appSaving: 0, percent: 10 }] }));
    expect(r.itemsTotal).toBe(300);
    expect(r.total).toBe(320);
    expect(r.appShare).toBe(30);
    expect(r.storeGets).toBe(270);
  });

  it('the app-paid product saving is paid to the store and counted in the shares', () => {
    const r = recalculateOrder(base({ lines: [{ unitPrice: 80, quantity: 2, appSaving: 20, percent: 10 }] }));
    expect(r.itemsTotal).toBe(160);
    expect(r.appProductSaving).toBe(40);
    // The store is paid on 200 (its full price), less 10%.
    expect(r.appShare).toBe(20);
    expect(r.storeGets).toBe(180);
  });

  it('a percent coupon is worked out again on the new items', () => {
    const coupon = { terms: { kind: 'percent' as const, value: 10, maxDiscount: null }, discount: 15, paidBy: 'app' as const };
    const r = recalculateOrder(base({ coupon, lines: [{ unitPrice: 100, quantity: 2, appSaving: 0, percent: 10 }] }));
    expect(r.couponDiscount).toBe(20);
    expect(r.total).toBe(200);
    // The app pays it: the store is still paid on 200.
    expect(r.storeGets).toBe(180);
  });

  it('a store-paid coupon comes off the store', () => {
    const coupon = { terms: { kind: 'amount' as const, value: 30, maxDiscount: null }, discount: 30, paidBy: 'store' as const };
    const r = recalculateOrder(base({ coupon }));
    expect(r.couponDiscount).toBe(30);
    expect(r.total).toBe(140);
    expect(r.storeGets + r.appShare).toBe(120);
  });

  it('a coupon stays on the order even when the items drop under its minimum, capped at the items', () => {
    const coupon = { terms: { kind: 'amount' as const, value: 50, maxDiscount: null }, discount: 50, paidBy: 'app' as const };
    const r = recalculateOrder(base({ coupon, lines: [{ unitPrice: 30, quantity: 1, appSaving: 0, percent: 10 }] }));
    expect(r.couponDiscount).toBe(30);
    expect(r.total).toBe(20);
  });

  it('a deleted coupon keeps its old amount, capped at the items', () => {
    const coupon = { terms: null, discount: 40, paidBy: 'app' as const };
    expect(recalculateOrder(base({ coupon })).couponDiscount).toBe(40);
    expect(recalculateOrder(base({ coupon, lines: [{ unitPrice: 25, quantity: 1, appSaving: 0, percent: 10 }] })).couponDiscount).toBe(25);
  });

  it('a free delivery is worked out again on the new items', () => {
    const freeDelivery = { from: 200, paidBy: 'store' as const };
    const under = recalculateOrder(base({ freeDelivery }));
    expect(under.deliveryFee).toBe(20);
    expect(under.deliveryDiscount).toBe(0);
    expect(under.deliveryPaidBy).toBeNull();
    const over = recalculateOrder(base({ freeDelivery, lines: [{ unitPrice: 100, quantity: 2, appSaving: 0, percent: 10 }] }));
    expect(over.deliveryFee).toBe(0);
    expect(over.deliveryDiscount).toBe(20);
    expect(over.deliveryPaidBy).toBe('store');
    expect(over.total).toBe(200);
    // The store pays the waived fee out of its items.
    expect(over.storeGets + over.appShare).toBe(180);
  });

  it("the admin's fee replaces the computed one and no free delivery applies", () => {
    const r = recalculateOrder(base({ feeOverride: 5, freeDelivery: { from: 100, paidBy: 'store' } }));
    expect(r.deliveryFee).toBe(5);
    expect(r.deliveryDiscount).toBe(0);
    expect(r.total).toBe(155);
  });

  it('the service fee is in the total', () => {
    expect(recalculateOrder(base({ serviceFee: 3 })).total).toBe(173);
  });

  it('a pickup has no fee and no service fee', () => {
    const r = recalculateOrder(base({ mode: 'pickup', serviceFee: 3 }));
    expect(r.deliveryFee).toBe(0);
    expect(r.serviceFee).toBe(0);
    expect(r.total).toBe(150);
  });

  it("the admin's discount is the app's: the customer pays less, the store is paid the same", () => {
    const r = recalculateOrder(base({ adminDiscount: 25 }));
    expect(r.adminDiscount).toBe(25);
    expect(r.total).toBe(145);
    expect(r.storeGets).toBe(130);
    expect(r.overDiscount).toBe(false);
    // Points are earned on what the items cost the customer.
    expect(r.pointsEarned).toBe(12);
  });

  it('a discount above the whole bill is flagged', () => {
    const r = recalculateOrder(base({ adminDiscount: 171 }));
    expect(r.overDiscount).toBe(true);
    expect(r.total).toBe(0);
  });

  it('a store keeping only the fee pays no share; one paying nothing is not paid by the captain', () => {
    expect(recalculateOrder(base({ payoutOption: 'fee_only' })).appShare).toBe(0);
    expect(recalculateOrder(base({ payoutOption: 'nothing' })).storeFromDriver).toBe(0);
  });

  it('a pharmacy request has no lines: its items price is used', () => {
    const r = recalculateOrder(base({ lines: null, itemsTotal: 90 }));
    expect(r.itemsTotal).toBe(90);
    expect(r.lineShares).toEqual([]);
    expect(r.appShare).toBe(9);
    expect(r.total).toBe(110);
  });

  describe('what was paid ahead, against the new total (the wallet first, then the points)', () => {
    it('nothing goes back while the new total still covers it', () => {
      const r = recalculateOrder(base({ paid: { wallet: 50, pointsSpent: 100, pointsPaid: 50 } }));
      expect(r.walletPaid).toBe(50);
      expect(r.pointsSpent).toBe(100);
      expect(r.pointsPaid).toBe(50);
      expect(r.back).toEqual({ wallet: 0, points: 0 });
    });

    it('the points go back first, as points, at the rate they were spent', () => {
      // Total 70 (one line of 50 + fee 20): the wallet's 50 stays, 20 is left for the points (40 of 100).
      const r = recalculateOrder(base({ lines: [{ unitPrice: 50, quantity: 1, appSaving: 0, percent: 10 }], paid: { wallet: 50, pointsSpent: 100, pointsPaid: 50 } }));
      expect(r.total).toBe(70);
      expect(r.walletPaid).toBe(50);
      expect(r.pointsSpent).toBe(40);
      expect(r.pointsPaid).toBe(20);
      expect(r.back).toEqual({ wallet: 0, points: 60 });
    });

    it('then the wallet money, once no points are left on it', () => {
      const r = recalculateOrder(base({ lines: [{ unitPrice: 10, quantity: 1, appSaving: 0, percent: 10 }], paid: { wallet: 50, pointsSpent: 100, pointsPaid: 50 } }));
      expect(r.total).toBe(30);
      expect(r.walletPaid).toBe(30);
      expect(r.pointsSpent).toBe(0);
      expect(r.pointsPaid).toBe(0);
      expect(r.back).toEqual({ wallet: 20, points: 100 });
    });

    it('only whole points stay: a part-point of the total is left to cash', () => {
      // 1 point = 0.5; 21.25 due after the wallet keeps 42 points (21), 0.25 in cash.
      const r = recalculateOrder(base({ lines: [{ unitPrice: 1.25, quantity: 1, appSaving: 0, percent: 10 }], paid: { wallet: 0, pointsSpent: 100, pointsPaid: 50 } }));
      expect(r.total).toBe(21.25);
      expect(r.pointsSpent).toBe(42);
      expect(r.pointsPaid).toBe(21);
      expect(r.back.points).toBe(58);
    });

    it('a higher total is left to cash: nothing more is taken', () => {
      const r = recalculateOrder(base({ lines: [{ unitPrice: 500, quantity: 1, appSaving: 0, percent: 10 }], paid: { wallet: 50, pointsSpent: 100, pointsPaid: 50 } }));
      expect(r.walletPaid).toBe(50);
      expect(r.pointsSpent).toBe(100);
      expect(r.back).toEqual({ wallet: 0, points: 0 });
    });

    it('points paying nothing earn nothing', () => {
      const r = recalculateOrder(base({ paid: { wallet: 0, pointsSpent: 100, pointsPaid: 50 } }));
      expect(r.pointsEarned).toBe(10);
    });
  });
});

describe('orderEditProblem (C2): what the admin sent', () => {
  it('an edit that changes nothing is refused', () => {
    expect(orderEditProblem({})).toBe('empty');
  });

  it('an order of products needs at least one line', () => {
    expect(orderEditProblem({ lines: [] })).toBe('lines');
  });

  it('each line is an existing one or a product, with a quantity from 1 to 99', () => {
    expect(orderEditProblem({ lines: [{ lineId: 1, quantity: 2 }] })).toBeNull();
    expect(orderEditProblem({ lines: [{ productId: 5, quantity: 1, optionIds: [], removedIngredientIds: [] }] })).toBeNull();
    expect(orderEditProblem({ lines: [{ quantity: 1 }] })).toBe('lines');
    expect(orderEditProblem({ lines: [{ lineId: 1, productId: 5, quantity: 1 }] })).toBe('lines');
    expect(orderEditProblem({ lines: [{ lineId: 1, quantity: 0 }] })).toBe('quantity');
    expect(orderEditProblem({ lines: [{ lineId: 1, quantity: 100 }] })).toBe('quantity');
    expect(orderEditProblem({ lines: [{ lineId: 1, quantity: 1.5 }] })).toBe('quantity');
  });

  it('an existing line is listed once', () => {
    expect(orderEditProblem({ lines: [{ lineId: 1, quantity: 1 }, { lineId: 1, quantity: 2 }] })).toBe('lines');
  });

  it('money is whole piasters, never below 0', () => {
    expect(orderEditProblem({ adminDiscount: -1 })).toBe('money');
    expect(orderEditProblem({ adminDiscount: 1.005 })).toBe('money');
    expect(orderEditProblem({ deliveryFee: -5 })).toBe('money');
    expect(orderEditProblem({ deliveryFee: null })).toBeNull();
    expect(orderEditProblem({ adminDiscount: 12.5 })).toBeNull();
  });

  it('an address needs its spot and its phone', () => {
    expect(orderEditProblem({ address: { text: 'شارع 9', phone: '01000000000', lat: 30.1, lng: 31.2 } })).toBeNull();
    expect(orderEditProblem({ address: { text: ' ', phone: '01000000000', lat: 30.1, lng: 31.2 } })).toBe('address');
    expect(orderEditProblem({ address: { text: 'شارع 9', phone: '', lat: 30.1, lng: 31.2 } })).toBe('address');
    expect(orderEditProblem({ address: { text: 'شارع 9', phone: '01000000000', lat: 91, lng: 31.2 } })).toBe('address');
  });

  it('the tip follows the tip rule', () => {
    expect(orderEditProblem({ tip: 10 })).toBeNull();
    expect(orderEditProblem({ tip: 501 })).toBe('tip');
  });

  it('the refusals read in Arabic', () => {
    expect(ORDER_EDIT_REFUSALS.ORDER_EDIT_CLOSED).toMatch(/[؀-ۿ]/);
    expect(ORDER_EDIT_REFUSALS.ORDER_EDIT_DISCOUNT).toMatch(/[؀-ۿ]/);
  });
});

describe('order edit notices (C2)', () => {
  it('the customer and the captain hear of the new total, the store of the new items', () => {
    expect(NOTICE_KINDS).toContain('order_edited');
    expect(NOTICE_KINDS).toContain('order_edited_store');
    expect(notice('order_edited', 'ar', { code: 'A1', total: '120 ج.م' }).body).toContain('120 ج.م');
    expect(notice('order_edited_store', 'ar', { code: 'A1' }).body).toContain('A1');
  });
});
