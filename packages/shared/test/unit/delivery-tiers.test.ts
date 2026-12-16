import { describe, expect, it } from 'vitest';
import { driverEarning } from '../../src/driver-money.js';
import { type DeliveryTier, deliveryPrice, listFee, tierFor, tierPrice, tiersProblem } from '../../src/delivery-tiers.js';
import { PERMISSION_DEPENDENCIES, PERMISSION_KEYS } from '../../src/permissions.js';

const row = (fromKm: number, toKm: number, clientFee: number, over: Partial<DeliveryTier> = {}): DeliveryTier => ({
  fromKm,
  toKm,
  driverAmount: clientFee + 5,
  clientFee,
  serviceFee: 4.99,
  discount: null,
  ...over,
});
// The image's first rows.
const TABLE = [row(1, 2, 12, { driverAmount: 17, serviceFee: 6.99 }), row(2, 3, 15, { driverAmount: 25, serviceFee: 9.99 }), row(3, 4, 19.99, { driverAmount: 33 })];
const RULE = { baseFee: 20, baseKm: 2, perKm: 10 };

describe('tierFor (C1): the row whose range holds the distance', () => {
  it('takes "from" in and leaves "to" out, but the last row keeps its "to"', () => {
    expect(tierFor(1, TABLE)).toBe(TABLE[0]);
    expect(tierFor(1.99, TABLE)).toBe(TABLE[0]);
    expect(tierFor(2, TABLE)).toBe(TABLE[1]);
    expect(tierFor(3.5, TABLE)).toBe(TABLE[2]);
    expect(tierFor(4, TABLE)).toBe(TABLE[2]);
  });

  it('a spot nearer than the first row takes the first; farther than the last, the last', () => {
    expect(tierFor(0, TABLE)).toBe(TABLE[0]);
    expect(tierFor(0.4, TABLE)).toBe(TABLE[0]);
    expect(tierFor(40, TABLE)).toBe(TABLE[2]);
  });

  it('no table, no row', () => {
    expect(tierFor(3, [])).toBeNull();
  });

  it('finds the row whatever order the table is kept in', () => {
    expect(tierFor(2.5, [TABLE[2]!, TABLE[0]!, TABLE[1]!])).toBe(TABLE[1]);
  });
});

describe('tierPrice', () => {
  it('the discount is an amount taken off the customer\'s fee', () => {
    expect(tierPrice(row(1, 2, 12, { discount: 2.5, driverAmount: 17, serviceFee: 6.99 }))).toEqual({ usualFee: 12, fee: 9.5, serviceFee: 6.99, driverAmount: 17 });
    expect(tierPrice(row(1, 2, 12))).toMatchObject({ usualFee: 12, fee: 12 });
  });
});

describe('tiersProblem: the table saves only when it is whole', () => {
  it('takes the image\'s table and an empty one', () => {
    expect(tiersProblem(TABLE)).toBeNull();
    expect(tiersProblem([])).toBeNull();
  });

  it('names the first bad row', () => {
    expect(tiersProblem([row(2, 2, 10)])).toEqual({ row: 0, problem: 'range' });
    expect(tiersProblem([row(1, 2, 10), row(3, 4, 10)])).toEqual({ row: 1, problem: 'gap' });
    // The image's own rows 7 (7–15) and 8 (8–9).
    expect(tiersProblem([row(6, 7, 10), row(7, 15, 100), row(8, 9, 74.99)])).toEqual({ row: 2, problem: 'overlap' });
    expect(tiersProblem([row(1, 2, 10, { discount: 11 })])).toEqual({ row: 0, problem: 'discount' });
    expect(tiersProblem([row(1, 2, 10, { discount: -1 })])).toEqual({ row: 0, problem: 'discount' });
    expect(tiersProblem([row(1, 2, -1)])).toEqual({ row: 0, problem: 'amount' });
    expect(tiersProblem([row(1, 2, 10, { serviceFee: 1.005 })])).toEqual({ row: 0, problem: 'amount' });
    expect(tiersProblem([row(-1, 2, 10)])).toEqual({ row: 0, problem: 'range' });
  });
});

describe('deliveryPrice: a tier store with a table, else the old rule', () => {
  it('a tier store pays its row, with the service fee', () => {
    expect(deliveryPrice(2.5, true, RULE, TABLE)).toEqual({ usualFee: 15, fee: 15, serviceFee: 9.99, tier: TABLE[1] });
  });

  it('the old rule for a store not on the table, or with no table', () => {
    expect(deliveryPrice(3.3, false, RULE, TABLE)).toEqual({ usualFee: 40, fee: 40, serviceFee: 0, tier: null });
    expect(deliveryPrice(3.3, true, RULE, [])).toEqual({ usualFee: 40, fee: 40, serviceFee: 0, tier: null });
  });

  it('the store cards show the fee after the discount, and with no spot the nearest row\'s', () => {
    expect(listFee(2.5, true, RULE, [row(1, 2, 12), row(2, 3, 15, { discount: 5 })])).toBe(10);
    expect(listFee(null, true, RULE, TABLE)).toBe(12);
    expect(listFee(null, false, RULE, TABLE)).toBe(20);
  });
});

describe('the driver on a tier order', () => {
  it('earns the row\'s captain amount, whatever his own rule', () => {
    const order = { distanceKm: 2.5, deliveryFee: 15, deliveryDiscount: 0, tierDriverAmount: 25 };
    expect(driverEarning(order, null)).toBe(25);
    expect(driverEarning(order, { baseFee: 50, baseKm: 1, perKm: 1 })).toBe(25);
    expect(driverEarning({ ...order, tierDriverAmount: null }, null)).toBe(15);
  });
});

describe('the keys', () => {
  it('pricing.tiers.manage and pricing.tiers.stores need pricing.tiers.read', () => {
    for (const key of ['pricing.tiers.read', 'pricing.tiers.manage', 'pricing.tiers.stores']) expect(PERMISSION_KEYS).toContain(key);
    expect(PERMISSION_DEPENDENCIES['pricing.tiers.manage']).toEqual(['pricing.tiers.read']);
    expect(PERMISSION_DEPENDENCIES['pricing.tiers.stores']).toEqual(['pricing.tiers.read']);
  });
});
