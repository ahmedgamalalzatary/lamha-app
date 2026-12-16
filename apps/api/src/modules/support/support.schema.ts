import { RATING_TEXT_LIMIT, type RatingTag, REVIEW_REPORT_REASONS, TICKET_MEASURES, TICKET_STATUSES, TICKET_TEXT_LIMIT, TICKET_TYPES } from '@tawsela/shared';
import { datetime, index, int, json, mysqlEnum, mysqlTable, smallint, timestamp, tinyint, uniqueIndex, varchar } from 'drizzle-orm/mysql-core';
import { stores } from '../catalog/catalog.schema.js';
import { orders } from '../orders/orders.schema.js';
import { users } from '../users/users.schema.js';

const id = (name: string) => int(name, { unsigned: true });

/** The customer's rating of a delivered order (§8.8): one per order. The store's average comes from these. */
export const ratings = mysqlTable(
  'ratings',
  {
    id: id('id').autoincrement().primaryKey(),
    orderId: id('order_id')
      .notNull()
      .unique()
      .references(() => orders.id, { onDelete: 'cascade' }),
    customerId: id('customer_id').notNull().references(() => users.id),
    storeId: id('store_id').notNull().references(() => stores.id),
    stars: tinyint('stars', { unsigned: true }).notNull(),
    tags: json('tags').$type<RatingTag[]>().notNull(),
    text: varchar('text', { length: RATING_TEXT_LIMIT }).notNull().default(''),
    /** The store's answer on its reviews (L2 #5 shows it; the partner writes it in L10 #23). */
    reply: varchar('reply', { length: RATING_TEXT_LIMIT }),
    repliedAt: timestamp('replied_at'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    /** S4: hidden from the store page by the admin (after reports); null while shown. */
    hiddenAt: datetime('hidden_at'),
  },
  (t) => [index('ratings_store_idx').on(t.storeId), index('ratings_created_idx').on(t.createdAt)],
);

/** A customer blocked a reviewer (store review S8 g): that customer's reviews no longer show to them. */
export const reviewBlocks = mysqlTable(
  'review_blocks',
  {
    id: id('id').autoincrement().primaryKey(),
    blockerId: id('blocker_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    blockedId: id('blocked_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (t) => [uniqueIndex('review_blocks_once').on(t.blockerId, t.blockedId)],
);

/** "إبلاغ" on a review (store review S4): one per customer and review; a second report changes the reason. */
export const reviewReports = mysqlTable(
  'review_reports',
  {
    id: id('id').autoincrement().primaryKey(),
    ratingId: id('rating_id')
      .notNull()
      .references(() => ratings.id, { onDelete: 'cascade' }),
    reporterId: id('reporter_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    reason: mysqlEnum('reason', REVIEW_REPORT_REASONS).notNull(),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (t) => [uniqueIndex('review_reports_once').on(t.ratingId, t.reporterId)],
);

/** تقديم شكوى and تقديم مقترح (§8.14): the admin reads them, calls or WhatsApps, and marks them done [Owner]. */
export const tickets = mysqlTable(
  'tickets',
  {
    id: id('id').autoincrement().primaryKey(),
    customerId: id('customer_id').notNull().references(() => users.id),
    type: mysqlEnum('type', TICKET_TYPES).notNull(),
    /** A complaint about a past order (طلب سابق); null for عامة and suggestions. */
    orderId: id('order_id').references(() => orders.id, { onDelete: 'set null' }),
    text: varchar('text', { length: TICKET_TEXT_LIMIT }).notNull(),
    /** The order's problem items as "1 × بطاطس", copied from its lines (L4 #13). */
    items: json('items').$type<string[]>().notNull().default([]),
    /** Photo paths from POST /v1/me/uploads (L4 #13). */
    photos: json('photos').$type<string[]>().notNull().default([]),
    status: mysqlEnum('status', TICKET_STATUSES).notNull().default('open'),
    /** B2: "استلام" by an admin with tickets.take; null on tickets closed before taking existed. */
    takenAt: datetime('taken_at'),
    /** Who took it (backfilled with the closer for tickets closed before B2). */
    takenById: id('taken_by_id').references(() => users.id),
    doneAt: datetime('done_at'),
    doneById: id('done_by_id').references(() => users.id),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (t) => [index('tickets_status_idx').on(t.status, t.createdAt)],
);

/** B2: the tickets report's band of minutes per measure (accept, resolve, total), set in the report. */
export const ticketReportBands = mysqlTable('ticket_report_bands', {
  measure: mysqlEnum('measure', TICKET_MEASURES).primaryKey(),
  minMinutes: smallint('min_minutes', { unsigned: true }).notNull(),
  maxMinutes: smallint('max_minutes', { unsigned: true }).notNull(),
});

/** "تواصل معنا": the numbers the admin lists, in order [Owner]. */
export const supportPhones = mysqlTable('support_phones', {
  id: id('id').autoincrement().primaryKey(),
  label: varchar('label', { length: 40 }).notNull(),
  phone: varchar('phone', { length: 20 }).notNull(),
  sortOrder: smallint('sort_order', { unsigned: true }).notNull(),
});

export type TicketRow = typeof tickets.$inferSelect;
