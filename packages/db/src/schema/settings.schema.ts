import { PAYOUT_OPTIONS } from '@tawsela/shared';
import { decimal, int, mysqlEnum, mysqlTable, smallint, timestamp } from 'drizzle-orm/mysql-core';

const money = (name: string) => decimal(name, { precision: 10, scale: 2, mode: 'number' });

/**
 * الإعدادات › رسوم التوصيل والدفع (§8.7): one row (id 1). The delivery fee rule and who pays whom,
 * for every store without its own payment option. The migration inserts the row with these defaults.
 */
export const deliverySettings = mysqlTable('delivery_settings', {
  id: int('id', { unsigned: true }).primaryKey(),
  baseFee: money('base_fee').notNull().default(20),
  baseKm: decimal('base_km', { precision: 6, scale: 2, mode: 'number' }).notNull().default(2),
  perKm: money('per_km').notNull().default(10),
  payoutOption: mysqlEnum('payout_option', PAYOUT_OPTIONS).notNull().default('app_share'),
  appPercent: decimal('app_percent', { precision: 5, scale: 2, mode: 'number' }).notNull().default(10),
  updatedAt: timestamp('updated_at').notNull().defaultNow().onUpdateNow(),
});

export type DeliverySettingsRow = typeof deliverySettings.$inferSelect;

const km = (name: string) => decimal(name, { precision: 6, scale: 2, mode: 'number' });

/**
 * جدول مسافات التوصيل (C1, item 12): the rows in `sort` order. Saved whole (PUT replaces every row);
 * an order keeps a copy of the row it used (orders.tier_snapshot), so edits never change past orders.
 */
export const deliveryTiers = mysqlTable('delivery_tiers', {
  id: int('id', { unsigned: true }).autoincrement().primaryKey(),
  fromKm: km('from_km').notNull(),
  toKm: km('to_km').notNull(),
  driverAmount: money('driver_amount').notNull(),
  clientFee: money('client_fee').notNull(),
  serviceFee: money('service_fee').notNull().default(0),
  /** An amount off the client fee, paid by the app; null for none. */
  discount: money('discount'),
  sort: smallint('sort', { unsigned: true }).notNull(),
});

export type DeliveryTierRow = typeof deliveryTiers.$inferSelect;
