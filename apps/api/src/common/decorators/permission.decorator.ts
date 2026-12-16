import { SetMetadata } from '@nestjs/common';
import type { PermissionKey } from '@tawsela/shared';

export const PERMISSION_KEY = 'permission';

/**
 * A1 (item 19): an admin needs any one of these keys for the route (the owner always passes).
 * Partners on report routes are not checked. Every /admin route has one (PermissionsGuard refuses
 * one without, and the route catalog test fails the build).
 */
export const Permission = (...anyOf: [PermissionKey, ...PermissionKey[]]) => SetMetadata(PERMISSION_KEY, anyOf);

/** Any admin account, whatever its keys: only for harmless helpers every form uses (image upload). */
export const AnyStaff = () => SetMetadata(PERMISSION_KEY, [] as PermissionKey[]);

/**
 * Lists several pages read: each list lists the pages that show it, so a page works with its own
 * key and no list opens a page the account cannot see.
 */
export const LOOKUPS = {
  /** The stores list: الموردين and every page that picks a store (D1: الإشعارات التفاعلية too). */
  stores: ['stores.read', 'products.read', 'home.read', 'coupons.read', 'discounts.manage', 'records.read', 'reports.loyalty', 'campaigns.send'],
  /** A store's products and categories: المنتجات, the banners' product picker, خصومات المنتجات, تعديل الطلب. */
  storeProducts: ['products.read', 'home.read', 'discounts.manage', 'orders.update', 'campaigns.send'],
  /** The zones: المناطق, the store form, the campaigns, the home layout, المصاريف. */
  zones: ['zones.read', 'stores.read', 'campaigns.read', 'home.read', 'expenses.read'],
  /** The customers list: العملاء, تقارير العملاء and الإشعارات التفاعلية's picked customers (D1). */
  customers: ['customers.read', 'reports.customers', 'campaigns.send'],
  /** The delivery men list: المندوبين, assigning an order, المكافآت والمخالفات. */
  drivers: ['drivers.read', 'orders.assign', 'records.read'],
  /** The food types: أنواع الأكل and the store form. */
  cuisines: ['cuisines.read', 'stores.read'],
  /** The delivery men's rules: نوبات العمل والقواعد and المندوبين (the shift numbers). */
  driverRules: ['drivers.rules.read', 'drivers.read'],
  /** The expense categories: أقسام المصاريف and المصاريف. */
  expenseCategories: ['expenses.categories', 'expenses.read'],
  /** A customer's points history: نقاط العملاء and العملاء. */
  customerPoints: ['points.read', 'customers.read'],
} as const satisfies Record<string, readonly PermissionKey[]>;

/** A route several pages read (LOOKUPS). */
export const LookupFor = (list: keyof typeof LOOKUPS) => SetMetadata(PERMISSION_KEY, LOOKUPS[list]);
