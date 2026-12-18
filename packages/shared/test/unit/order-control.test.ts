import { describe, expect, it } from 'vitest';
import { ORDER_STATUSES } from '../../src/enums.js';
import { ORDER_CONTROL_REFUSALS, orderEta, statusJump } from '../../src/order-control.js';
import { PERMISSION_DEPENDENCIES, PERMISSION_KEYS } from '../../src/permissions.js';

describe('statusJump (C2): the effects of the admin setting any status', () => {
  it('a live order moving on has no money effect', () => {
    expect(statusJump('pending_review', 'out_for_delivery')).toEqual([]);
    expect(statusJump('out_for_delivery', 'preparing')).toEqual([]);
  });

  it('delivering gives the points and the invite reward', () => {
    expect(statusJump('ready', 'delivered')).toEqual(['deliver']);
  });

  it('stopping gives back what was paid', () => {
    expect(statusJump('preparing', 'cancelled')).toEqual(['stop']);
    expect(statusJump('pending_review', 'rejected')).toEqual(['stop']);
  });

  it('back from delivered takes the rewards back first', () => {
    expect(statusJump('delivered', 'out_for_delivery')).toEqual(['undeliver']);
    expect(statusJump('delivered', 'cancelled')).toEqual(['undeliver', 'stop']);
  });

  it('back from a stop charges again first', () => {
    expect(statusJump('cancelled', 'preparing')).toEqual(['restart']);
    expect(statusJump('rejected', 'delivered')).toEqual(['restart', 'deliver']);
  });

  it('cancelled and rejected are one kind of stop: nothing moves between them', () => {
    expect(statusJump('cancelled', 'rejected')).toEqual([]);
  });

  it('the same status is no jump', () => {
    for (const s of ORDER_STATUSES) expect(statusJump(s, s)).toBeNull();
  });

  it('every refusal has its Arabic reason', () => {
    for (const code of ['POINTS_SPENT', 'INVITE_REWARD_SPENT', 'DRIVER_SETTLED', 'WALLET_SPENT', 'COUPON_USED_UP', 'DRIVER_OFF_SHIFT'] as const) {
      expect(ORDER_CONTROL_REFUSALS[code]).toMatch(/[؀-ۿ]/);
    }
  });
});

describe('orderEta: when it should reach the customer, and whether that is late', () => {
  const placedAt = new Date('2026-12-16T10:00:00Z');
  const base = { placedAt, scheduledFor: null, promisedMinutes: 40, km: 3, mode: 'delivery' as const, spotKm: null };
  const at = (minutes: number) => new Date(placedAt.getTime() + minutes * 60_000);

  it('before it leaves: the promise, unless the ride from now ends later', () => {
    expect(orderEta({ ...base, status: 'preparing' }, at(5))).toEqual({ eta: at(40).toISOString(), late: false, lateMinutes: 0 });
    // 3 km at 20 km/h is 9 minutes: from minute 35 it ends after the promise.
    expect(orderEta({ ...base, status: 'ready' }, at(35))).toEqual({ eta: at(44).toISOString(), late: true, lateMinutes: 4 });
  });

  it('on its way: from the captain\'s live spot when known, else the whole ride from now', () => {
    expect(orderEta({ ...base, status: 'out_for_delivery', spotKm: 1 }, at(20))).toEqual({ eta: at(23).toISOString(), late: false, lateMinutes: 0 });
    expect(orderEta({ ...base, status: 'out_for_delivery' }, at(20))).toEqual({ eta: at(29).toISOString(), late: false, lateMinutes: 0 });
  });

  it('a later delivery is promised at its time', () => {
    const scheduledFor = at(120);
    expect(orderEta({ ...base, scheduledFor, status: 'preparing' }, at(10))).toEqual({ eta: scheduledFor.toISOString(), late: false, lateMinutes: 0 });
  });

  it('none for a pickup or an order that is over', () => {
    expect(orderEta({ ...base, mode: 'pickup', status: 'preparing' }, at(5))).toEqual({ eta: null, late: false, lateMinutes: 0 });
    for (const status of ['delivered', 'cancelled', 'rejected'] as const) expect(orderEta({ ...base, status }, at(5))).toEqual({ eta: null, late: false, lateMinutes: 0 });
  });
});

describe('the keys', () => {
  it('orders.update and orders.status need orders.read', () => {
    expect(PERMISSION_KEYS).toContain('orders.update');
    expect(PERMISSION_KEYS).toContain('orders.status');
    expect(PERMISSION_DEPENDENCIES['orders.update']).toEqual(['orders.read']);
    expect(PERMISSION_DEPENDENCIES['orders.status']).toEqual(['orders.read']);
  });
});
