import { describe, expect, it } from 'vitest';
import { ADMIN_NAV_KEYS, allows, isPermissionKey, normalizePermissions, PERMISSION_DEPENDENCIES, PERMISSION_GROUPS, PERMISSION_KEYS } from '../../src/permissions.js';

describe('the permission catalog (A1, item 19)', () => {
  it('has each key once, written area.action in lower case', () => {
    expect(new Set(PERMISSION_KEYS).size).toBe(PERMISSION_KEYS.length);
    for (const key of PERMISSION_KEYS) expect(key).toMatch(/^[a-z_]+(\.[a-z_]+)+$/);
  });

  it('shows every key exactly once in the groups, each with an Arabic label', () => {
    const shown = PERMISSION_GROUPS.flatMap((g) => g.items.map((i) => i.key));
    expect([...shown].sort()).toEqual([...PERMISSION_KEYS].sort());
    for (const group of PERMISSION_GROUPS) {
      expect(group.label).toMatch(/[؀-ۿ]/);
      for (const item of group.items) expect(item.label).toMatch(/[؀-ۿ]/);
    }
  });

  it('only depends on keys that exist, never on itself', () => {
    for (const [key, needs] of Object.entries(PERMISSION_DEPENDENCIES)) {
      expect(isPermissionKey(key)).toBe(true);
      for (const need of needs ?? []) {
        expect(isPermissionKey(need)).toBe(true);
        expect(need).not.toBe(key);
      }
    }
  });

  it('gives every sidebar page a key that exists', () => {
    for (const [href, keys] of Object.entries(ADMIN_NAV_KEYS)) {
      expect(href.startsWith('/')).toBe(true);
      for (const key of keys) expect(isPermissionKey(key)).toBe(true);
    }
  });

  it("opens the chats page with either side's key (B1)", () => {
    expect(ADMIN_NAV_KEYS['/customers/chats']).toEqual(['chats.customers.read', 'chats.drivers.read']);
    expect(normalizePermissions(['chats.drivers.reply'])).toEqual(['chats.drivers.read', 'chats.drivers.reply']);
  });
});

describe('normalizePermissions', () => {
  it('adds what a key needs, and what that needs in turn', () => {
    expect(normalizePermissions(['orders.cancel'])).toEqual(['orders.cancel', 'orders.read']);
    expect(normalizePermissions(['wallets.adjust'])).toEqual(['customers.read', 'wallets.adjust']);
  });

  it('drops unknown keys and repeats, and sorts', () => {
    expect(normalizePermissions(['orders.read', 'nope.read', 'orders.read', ''])).toEqual(['orders.read']);
  });

  it('gives the same answer when run again', () => {
    const once = normalizePermissions(['staff.permissions', 'products.delete', 'coupons.update']);
    expect(normalizePermissions(once)).toEqual(once);
  });

  it('keeps every key when given every key', () => {
    expect(normalizePermissions([...PERMISSION_KEYS])).toEqual([...PERMISSION_KEYS].sort());
  });
});

describe('allows', () => {
  it('lets the owner do everything', () => {
    expect(allows({ owner: true, keys: [] }, ['staff.permissions'])).toBe(true);
  });

  it('needs any one of the keys a route accepts', () => {
    const staff = { owner: false, keys: ['products.read'] as const };
    expect(allows(staff, ['stores.read', 'products.read'])).toBe(true);
    expect(allows(staff, ['stores.read'])).toBe(false);
  });

  it('an empty list means any staff account', () => {
    expect(allows({ owner: false, keys: [] }, [])).toBe(true);
  });
});
