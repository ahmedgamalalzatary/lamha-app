import { RECORD_AUDIENCES, RECORD_KINDS, RECORD_NOTES_LIMIT, RECORD_REASON_LIMIT, REGULATION_NAME_LIMIT } from '@tawsela/shared';
import { boolean, decimal, index, int, mysqlEnum, mysqlTable, timestamp, varchar } from 'drizzle-orm/mysql-core';
import { stores } from '../catalog/catalog.schema.js';
import { driverSettlements } from '../drivers/drivers.schema.js';
import { orders } from '../orders/orders.schema.js';
import { tickets } from '../support/support.schema.js';
import { users } from '../users/users.schema.js';

const id = (name: string) => int(name, { unsigned: true });
const money = (name: string) => decimal(name, { precision: 10, scale: 2, mode: 'number' });

/** اللوائح (D5): a reward or a penalty for couriers or suppliers, with its default amount. */
export const regulations = mysqlTable('regulations', {
  id: id('id').autoincrement().primaryKey(),
  name: varchar('name', { length: REGULATION_NAME_LIMIT }).notNull(),
  kind: mysqlEnum('kind', RECORD_KINDS).notNull(),
  audience: mysqlEnum('audience', RECORD_AUDIENCES).notNull(),
  /** 0: none, the admin types the amount each time. */
  amount: money('amount').notNull().default(0),
  /** false is موقوفة: not offered for new records. */
  active: boolean('active').notNull().default(true),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

/**
 * المكافآت والمخالفات (D5): one reward or penalty on a courier (driver_id) or a supplier (store_id).
 * The kind and audience are copied from the regulation when added, so the money stays as it was.
 * Phase 24's driver_fines moved here as penalties (migration 0043).
 */
export const rewardRecords = mysqlTable(
  'reward_records',
  {
    id: id('id').autoincrement().primaryKey(),
    regulationId: id('regulation_id')
      .notNull()
      .references(() => regulations.id),
    kind: mysqlEnum('kind', RECORD_KINDS).notNull(),
    audience: mysqlEnum('audience', RECORD_AUDIENCES).notNull(),
    driverId: id('driver_id').references(() => users.id),
    storeId: id('store_id').references(() => stores.id),
    amount: money('amount').notNull(),
    reason: varchar('reason', { length: RECORD_REASON_LIMIT }).notNull(),
    notes: varchar('notes', { length: RECORD_NOTES_LIMIT }),
    orderId: id('order_id').references(() => orders.id, { onDelete: 'set null' }),
    ticketId: id('ticket_id').references(() => tickets.id, { onDelete: 'set null' }),
    /** D6: the courier's التصفير that settled it; a supplier's stays null. */
    settlementId: id('settlement_id').references(() => driverSettlements.id),
    byId: id('by_id').references(() => users.id),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow().onUpdateNow(),
  },
  (t) => [
    index('reward_records_driver_idx').on(t.driverId, t.createdAt),
    index('reward_records_store_idx').on(t.storeId, t.createdAt),
    index('reward_records_created_idx').on(t.createdAt),
  ],
);
