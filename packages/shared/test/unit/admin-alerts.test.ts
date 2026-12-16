import { describe, expect, it } from 'vitest';
import { ADMIN_ALERT_KEYS, ADMIN_ALERT_KINDS, alertKindsFor, alertSettingsProblem, DEFAULT_ALERT_SETTINGS } from '../../src/admin-alerts.js';
import { ADMIN_NAV_KEYS, isPermissionKey } from '../../src/permissions.js';

describe('the admin bell (A2, items 6 and 6.1)', () => {
  it('gates every kind by a key that exists', () => {
    for (const kind of ADMIN_ALERT_KINDS) expect(isPermissionKey(ADMIN_ALERT_KEYS[kind])).toBe(true);
    expect(isPermissionKey('notifications.read')).toBe(true);
    expect(isPermissionKey('notifications.settings')).toBe(true);
    expect(ADMIN_NAV_KEYS['/settings/notifications']).toEqual(['notifications.settings']);
  });

  it('shows an account only the kinds its keys can see; the owner sees them all', () => {
    expect(alertKindsFor({ owner: true, keys: [] })).toEqual([...ADMIN_ALERT_KINDS]);
    expect(alertKindsFor({ owner: false, keys: ['orders.read'] })).toEqual(['order_new', 'order_problem']);
    expect(alertKindsFor({ owner: false, keys: ['chats.customers.read', 'tickets.read'] })).toEqual(['chat_message', 'ticket_new']);
    expect(alertKindsFor({ owner: false, keys: ['stores.read'] })).toEqual([]);
    // B1: a driver's message rings only for the accounts that may read the drivers' chats.
    expect(ADMIN_ALERT_KEYS.driver_chat_message).toBe('chats.drivers.read');
    expect(alertKindsFor({ owner: false, keys: ['chats.drivers.read'] })).toEqual(['driver_chat_message']);
  });

  it('starts with 5 minutes for the store and 10 for a driver', () => {
    expect(DEFAULT_ALERT_SETTINGS).toEqual({ storeAcceptMinutes: 5, driverWaitMinutes: 10 });
  });

  it('takes whole minutes from 1 to 240', () => {
    expect(alertSettingsProblem({ storeAcceptMinutes: 1, driverWaitMinutes: 240 })).toBeNull();
    expect(alertSettingsProblem({ storeAcceptMinutes: 0 })).toBe('storeAcceptMinutes');
    expect(alertSettingsProblem({ driverWaitMinutes: 241 })).toBe('driverWaitMinutes');
    expect(alertSettingsProblem({ driverWaitMinutes: 2.5 })).toBe('driverWaitMinutes');
    expect(alertSettingsProblem({})).toBeNull();
  });
});
