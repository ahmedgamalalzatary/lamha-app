import { POPUP_FREQUENCIES, POPUP_TARGETS } from '@tawsela/shared';
import { boolean, date, int, json, mysqlEnum, mysqlTable, timestamp, varchar } from 'drizzle-orm/mysql-core';
import { products, stores } from './catalog.schema.js';

const id = (name: string) => int(name, { unsigned: true });

/**
 * الإعلانات المنبثقة [Owner, 2026-12-20]: an image over the customer's home when the app opens. A deleted store
 * or product takes its pop-ups with it. Days and hours are Cairo's; no zones: every zone.
 */
export const popups = mysqlTable('popups', {
  id: id('id').autoincrement().primaryKey(),
  title: varchar('title', { length: 80 }).notNull(),
  image: varchar('image', { length: 255 }).notNull(),
  target: mysqlEnum('target', POPUP_TARGETS).notNull().default('none'),
  storeId: id('store_id').references(() => stores.id, { onDelete: 'cascade' }),
  productId: id('product_id').references(() => products.id, { onDelete: 'cascade' }),
  url: varchar('url', { length: 500 }),
  frequency: mysqlEnum('frequency', POPUP_FREQUENCIES).notNull().default('daily'),
  active: boolean('active').notNull().default(true),
  startsOn: date('starts_on', { mode: 'string' }),
  endsOn: date('ends_on', { mode: 'string' }),
  /** "HH:MM"; both or neither. A start after the end runs past midnight. */
  dailyFrom: varchar('daily_from', { length: 5 }),
  dailyTo: varchar('daily_to', { length: 5 }),
  zoneIds: json('zone_ids').$type<number[]>().notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow().onUpdateNow(),
});

export type PopupRow = typeof popups.$inferSelect;
