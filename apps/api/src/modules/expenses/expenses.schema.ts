import { EXPENSE_CATEGORY_NAME_LIMIT, EXPENSE_NOTES_LIMIT } from '@tawsela/shared';
import { date, decimal, index, int, mysqlTable, timestamp, uniqueIndex, varchar } from 'drizzle-orm/mysql-core';
import { zones } from '../addresses/addresses.schema.js';
import { users } from '../users/users.schema.js';

const id = (name: string) => int(name, { unsigned: true });

/** المصاريف › الأقسام (D7): the Admin's own list. */
export const expenseCategories = mysqlTable(
  'expense_categories',
  {
    id: id('id').autoincrement().primaryKey(),
    name: varchar('name', { length: EXPENSE_CATEGORY_NAME_LIMIT }).notNull(),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (t) => [uniqueIndex('expense_categories_name_idx').on(t.name)],
);

/** المصاريف (D7): money the app spent, on its Cairo day. */
export const expenses = mysqlTable(
  'expenses',
  {
    id: id('id').autoincrement().primaryKey(),
    categoryId: id('category_id')
      .notNull()
      .references(() => expenseCategories.id),
    amount: decimal('amount', { precision: 12, scale: 2, mode: 'number' }).notNull(),
    /** "YYYY-MM-DD", the Cairo day it was spent. */
    day: date('day', { mode: 'string' }).notNull(),
    zoneId: id('zone_id').references(() => zones.id, { onDelete: 'set null' }),
    notes: varchar('notes', { length: EXPENSE_NOTES_LIMIT }),
    /** A photo path from /v1/admin/uploads. */
    receipt: varchar('receipt', { length: 255 }),
    byId: id('by_id').references(() => users.id),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow().onUpdateNow(),
  },
  (t) => [index('expenses_day_idx').on(t.day), index('expenses_category_idx').on(t.categoryId, t.day)],
);
