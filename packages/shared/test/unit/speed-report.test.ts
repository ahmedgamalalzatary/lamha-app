import { describe, expect, it } from 'vitest';
import { CART_MODES } from '../../src/cart.js';
import { DELIVERED_BY } from '../../src/catalog.js';
import { driverStep } from '../../src/driver.js';
import { ORDER_STATUSES } from '../../src/enums.js';
import { nextStatus, PARTNER_ACTIONS } from '../../src/order.js';
import { SPEED_MIN_ORDERS, type SpeedOrder, speedReport } from '../../src/speed-report.js';

describe('every store flow passes through تم التجهيز (D10)', () => {
  it('a store moves an accepted order only to تم التجهيز, whatever the mode and who delivers', () => {
    for (const mode of CART_MODES) {
      for (const by of DELIVERED_BY) {
        const moves = PARTNER_ACTIONS.map((a) => nextStatus('preparing', a, mode, by)).filter((s) => s !== null);
        expect(moves).toEqual(['ready']);
      }
    }
  });

  it('no store action reaches خارج للتوصيل or تم التوصيل from قيد التجهيز; only the app\'s driver may leave from it (B4)', () => {
    for (const status of ORDER_STATUSES.filter((s) => s !== 'ready' && s !== 'out_for_delivery')) {
      for (const mode of CART_MODES) {
        for (const by of DELIVERED_BY) {
          for (const a of PARTNER_ACTIONS) expect(['out_for_delivery', 'delivered']).not.toContain(nextStatus(status, a, mode, by));
        }
      }
      if (status !== 'preparing') expect(driverStep({ status, atStore: true }, 'out')).toBeNull();
    }
    expect(driverStep({ status: 'preparing', atStore: true }, 'out')).toEqual({ status: 'out_for_delivery' });
    expect(driverStep({ status: 'ready', atStore: true }, 'out')).toEqual({ status: 'out_for_delivery' });
  });
});

const PERIOD = { from: '2026-11-10', to: '2026-11-12' };
const shawarma = { id: 1, name: 'شاورما الساقية' };
const koshary = { id: 2, name: 'كشري الحادقة' };
const mahmoud = { id: 30, name: 'محمود' };
const ali = { id: 31, name: 'علي' };

function order(over: Partial<SpeedOrder> = {}): SpeedOrder {
  return { store: shawarma, courier: null, acceptMinutes: 4, prepareMinutes: 16, takeMinutes: null, ...over };
}
const many = (n: number, over: Partial<SpeedOrder> = {}) => Array.from({ length: n }, () => order(over));

describe('speedReport (D10)', () => {
  it('averages the times to accept, prepare and take', () => {
    const r = speedReport(PERIOD, [
      order({ acceptMinutes: 2, prepareMinutes: 10, courier: mahmoud, takeMinutes: 1 }),
      order({ acceptMinutes: 5, prepareMinutes: 15, courier: mahmoud, takeMinutes: 4 }),
      order({ acceptMinutes: 3.5, prepareMinutes: null }),
      order({ acceptMinutes: null, prepareMinutes: null }),
    ]);
    expect(r.kpis).toEqual({ accept: 3.5, prepare: 12.5, take: 2.5, accepted: 3, taken: 2 });
  });

  it('has a row per store and per courier, fastest first', () => {
    const r = speedReport(PERIOD, [
      ...many(2, { acceptMinutes: 10, prepareMinutes: 30 }),
      order({ store: koshary, acceptMinutes: 1, prepareMinutes: 5, courier: ali, takeMinutes: 6 }),
      order({ store: koshary, acceptMinutes: 3, prepareMinutes: null, courier: mahmoud, takeMinutes: 2 }),
    ]);
    expect(r.stores).toEqual([
      { id: 2, name: 'كشري الحادقة', orders: 2, accept: 2, prepare: 5, total: 7 },
      { id: 1, name: 'شاورما الساقية', orders: 2, accept: 10, prepare: 30, total: 40 },
    ]);
    expect(r.couriers).toEqual([
      { id: 30, name: 'محمود', orders: 1, take: 2 },
      { id: 31, name: 'علي', orders: 1, take: 6 },
    ]);
  });

  it(`names the fastest and slowest with ${SPEED_MIN_ORDERS} orders or more`, () => {
    const r = speedReport(PERIOD, [
      ...many(3, { acceptMinutes: 10, prepareMinutes: 30, courier: mahmoud, takeMinutes: 5 }),
      ...many(3, { store: koshary, acceptMinutes: 2, prepareMinutes: 8, courier: ali, takeMinutes: 1 }),
      // Faster, but too few to rank.
      order({ store: { id: 3, name: 'بيتزا إيطالي' }, acceptMinutes: 1, prepareMinutes: 1, courier: { id: 32, name: 'سيد' }, takeMinutes: 0.5 }),
    ]);
    expect(r.fastest).toEqual({ store: { id: 2, name: 'كشري الحادقة', minutes: 10 }, courier: { id: 31, name: 'علي', minutes: 1 } });
    expect(r.slowest).toEqual({ store: { id: 1, name: 'شاورما الساقية', minutes: 40 }, courier: { id: 30, name: 'محمود', minutes: 5 } });
  });

  it('has nothing to rank without orders', () => {
    const r = speedReport(PERIOD, []);
    expect(r.kpis).toEqual({ accept: null, prepare: null, take: null, accepted: 0, taken: 0 });
    expect(r.fastest).toEqual({ store: null, courier: null });
    expect(r.stores).toEqual([]);
  });
});
