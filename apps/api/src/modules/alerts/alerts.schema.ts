import { ADMIN_ALERT_KINDS, DEFAULT_ALERT_SETTINGS } from '@tawsela/shared';
import { index, int, mysqlEnum, mysqlTable, primaryKey, smallint, timestamp, varchar } from 'drizzle-orm/mysql-core';
import { users } from '../users/users.schema.js';

const id = (name: string) => int(name, { unsigned: true });

/** The admin bell (A2): one row per event, shown to every admin whose keys can see its kind. */
export const adminAlerts = mysqlTable(
  'admin_alerts',
  {
    id: id('id').autoincrement().primaryKey(),
    kind: mysqlEnum('kind', ADMIN_ALERT_KINDS).notNull(),
    title: varchar('title', { length: 160 }).notNull(),
    body: varchar('body', { length: 300 }).notNull().default(''),
    link: varchar('link', { length: 255 }),
    /** The order, chat or ticket it is about. */
    subjectId: id('subject_id'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (t) => [index('admin_alerts_created_idx').on(t.createdAt), index('admin_alerts_kind_idx').on(t.kind, t.id)],
);

export type AdminAlertRow = typeof adminAlerts.$inferSelect;

/** Who read which alert: each admin has their own read marks. */
export const adminAlertReads = mysqlTable(
  'admin_alert_reads',
  {
    userId: id('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    alertId: id('alert_id')
      .notNull()
      .references(() => adminAlerts.id, { onDelete: 'cascade' }),
  },
  (t) => [primaryKey({ columns: [t.userId, t.alertId] })],
);

/** الإعدادات › التنبيهات: one row (id 1); the migration inserts it. */
export const alertSettings = mysqlTable('alert_settings', {
  id: id('id').primaryKey(),
  storeAcceptMinutes: smallint('store_accept_minutes', { unsigned: true }).notNull().default(DEFAULT_ALERT_SETTINGS.storeAcceptMinutes),
  driverWaitMinutes: smallint('driver_wait_minutes', { unsigned: true }).notNull().default(DEFAULT_ALERT_SETTINGS.driverWaitMinutes),
  updatedAt: timestamp('updated_at').notNull().defaultNow().onUpdateNow(),
});
