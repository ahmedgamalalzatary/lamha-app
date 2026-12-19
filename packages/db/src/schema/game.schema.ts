import type { GamePrize } from '@tawsela/shared';
import { GAME_PRIZE_KINDS } from '@tawsela/shared';
import { boolean, date, index, int, json, mysqlEnum, mysqlTable, primaryKey, timestamp } from 'drizzle-orm/mysql-core';
import { users } from './users.schema.js';

const id = (name: string) => int(name, { unsigned: true });

/** وصّلها (item 3): one row (id 1), inserted by the migration; the dashboard sets it. */
export const gameSettings = mysqlTable('game_settings', {
  id: id('id').primaryKey(),
  /** Off until the admin turns it on (prizes are money). */
  enabled: boolean('enabled').notNull().default(false),
  stampsNeeded: id('stamps_needed').notNull().default(5),
  needsOrder: boolean('needs_order').notNull().default(false),
  /** The bag's prizes; null for GAME_DEFAULTS.prizes. */
  prizes: json('prizes').$type<GamePrize[]>(),
  updatedAt: timestamp('updated_at').notNull().defaultNow().onUpdateNow(),
});

export type GameSettingsRow = typeof gameSettings.$inferSelect;

/** A solved day: one stamp a customer a Cairo day. */
export const gameStamps = mysqlTable(
  'game_stamps',
  {
    userId: id('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    day: date('day', { mode: 'string' }).notNull(),
    seconds: id('seconds').notNull(),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.day] }), index('game_stamps_day_idx').on(t.day)],
);

/** An opened bag: one a customer a week (the Saturday it starts on), with what it gave. */
export const gameBags = mysqlTable(
  'game_bags',
  {
    userId: id('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    week: date('week', { mode: 'string' }).notNull(),
    kind: mysqlEnum('kind', GAME_PRIZE_KINDS).notNull(),
    amount: id('amount').notNull(),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.week] }), index('game_bags_week_idx').on(t.week)],
);
