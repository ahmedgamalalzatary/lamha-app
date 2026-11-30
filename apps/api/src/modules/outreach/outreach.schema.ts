import { OUTREACH_BODY_LIMIT, OUTREACH_TITLE_LIMIT } from '@tawsela/shared';
import { index, int, mysqlEnum, mysqlTable, primaryKey, timestamp, varchar } from 'drizzle-orm/mysql-core';
import { coupons } from '../offers/offers.schema.js';
import { users } from '../users/users.schema.js';

const id = (name: string) => int(name, { unsigned: true });

/**
 * D13: one send from the window: to customers picked from a report, or a coupon's reminder. The text
 * is kept as written ({الاسم} unfilled). `dedupeKey` refuses the same send twice in a Cairo day.
 */
export const outreachSends = mysqlTable(
  'outreach_sends',
  {
    id: id('id').autoincrement().primaryKey(),
    kind: mysqlEnum('kind', ['message', 'reminder']).notNull(),
    title: varchar('title', { length: OUTREACH_TITLE_LIMIT }).notNull(),
    body: varchar('body', { length: OUTREACH_BODY_LIMIT }).notNull(),
    couponId: id('coupon_id').references(() => coupons.id, { onDelete: 'set null' }),
    recipients: int('recipients', { unsigned: true }).notNull(),
    skipped: int('skipped', { unsigned: true }).notNull(),
    dedupeKey: varchar('dedupe_key', { length: 64 }).notNull().unique(),
    sentById: id('sent_by_id')
      .notNull()
      .references(() => users.id),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (t) => [index('outreach_sends_coupon_idx').on(t.couponId, t.kind, t.id)],
);

/** Who got each send: "already sent today" reads it. */
export const outreachRecipients = mysqlTable(
  'outreach_recipients',
  {
    sendId: id('send_id')
      .notNull()
      .references(() => outreachSends.id, { onDelete: 'cascade' }),
    userId: id('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.sendId, t.userId] }), index('outreach_recipients_user_idx').on(t.userId, t.createdAt)],
);
