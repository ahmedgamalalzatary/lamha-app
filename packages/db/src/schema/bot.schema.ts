import { boolean, date, int, mysqlTable, primaryKey, timestamp } from 'drizzle-orm/mysql-core';
import { users } from './users.schema.js';

const id = (name: string) => int(name, { unsigned: true });

/** مساعد وصّل (item 1): one row (id 1), inserted by the migration. The dashboard sets it (E2). */
export const botSettings = mysqlTable('bot_settings', {
  id: id('id').primaryKey(),
  enabled: boolean('enabled').notNull().default(true),
  /** Questions a customer may ask a Cairo day (BOT.dailyLimit). */
  dailyLimit: id('daily_limit').notNull().default(50),
  updatedAt: timestamp('updated_at').notNull().defaultNow().onUpdateNow(),
});

export type BotSettingsRow = typeof botSettings.$inferSelect;

/** How many questions each customer asked on a Cairo day: the only thing the bot keeps, never the chat. */
export const botUsage = mysqlTable(
  'bot_usage',
  {
    userId: id('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    day: date('day', { mode: 'string' }).notNull(),
    count: id('count').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.userId, t.day] })],
);
