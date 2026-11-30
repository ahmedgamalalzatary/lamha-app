import { APP_PLATFORMS, CRASH_REPORT_LIMITS, type CrashDevice } from '@tawsela/shared';
import { boolean, datetime, index, int, json, mysqlEnum, mysqlTable, text, varchar } from 'drizzle-orm/mysql-core';
import { users } from '../users/users.schema.js';

/**
 * تقارير الأعطال (owner 2026-11-30): what failed in the app, on which phone and build, and the account
 * that was signed in. Deleted 90 days after it arrived (RetentionService).
 */
export const crashReports = mysqlTable(
  'crash_reports',
  {
    id: int('id', { unsigned: true }).autoincrement().primaryKey(),
    /** From the sender's sign-in; none when signed out. Kept when the account goes, without it. */
    userId: int('user_id', { unsigned: true }).references(() => users.id, { onDelete: 'set null' }),
    name: varchar('name', { length: CRASH_REPORT_LIMITS.short }).notNull(),
    message: varchar('message', { length: CRASH_REPORT_LIMITS.message }).notNull(),
    stack: text('stack'),
    componentStack: text('component_stack'),
    screen: varchar('screen', { length: CRASH_REPORT_LIMITS.screen }),
    fatal: boolean('fatal').notNull(),
    platform: mysqlEnum('platform', APP_PLATFORMS).notNull(),
    build: int('build', { unsigned: true }).notNull(),
    version: varchar('version', { length: CRASH_REPORT_LIMITS.short }),
    happenedAt: datetime('happened_at').notNull(),
    device: json('device').$type<CrashDevice>().notNull(),
    receivedAt: datetime('received_at').notNull(),
  },
  (t) => [index('crash_reports_received_idx').on(t.receivedAt)],
);

export type CrashReportRow = typeof crashReports.$inferSelect;
