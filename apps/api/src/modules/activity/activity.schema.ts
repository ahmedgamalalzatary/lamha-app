import { date, index, int, mysqlTable, primaryKey } from 'drizzle-orm/mysql-core';
import { users } from '../users/users.schema.js';

/**
 * D1: the Cairo days a customer opened the app, one row a day. The app sends it on launch and on
 * coming back to the front. The customer reports (D11, D14) read it; there is no history before D1.
 */
export const appOpens = mysqlTable(
  'app_opens',
  {
    userId: int('user_id', { unsigned: true })
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    day: date('day', { mode: 'string' }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.day] }), index('app_opens_day_idx').on(t.day)],
);
