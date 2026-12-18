import { describe, expect, it } from 'vitest';
import { deliveredByOf } from '../../src/order.js';

describe('deliveredByOf: who brings an order', () => {
  it('follows the store while no captain has it', () => {
    expect(deliveredByOf({ driverId: null }, { deliveredBy: 'store' })).toBe('store');
    expect(deliveredByOf({ driverId: null }, { deliveredBy: 'platform' })).toBe('platform');
  });

  it('stays with the captain who took it, even if the store is switched to its own delivery', () => {
    expect(deliveredByOf({ driverId: 7 }, { deliveredBy: 'store' })).toBe('platform');
  });
});
