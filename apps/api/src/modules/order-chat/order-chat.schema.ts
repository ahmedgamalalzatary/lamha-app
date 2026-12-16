import { CHAT, ORDER_CHAT_SENDERS, type OrderChatQuick } from '@tawsela/shared';
import { datetime, index, int, json, mysqlEnum, mysqlTable, varchar } from 'drizzle-orm/mysql-core';
import { orders } from '../orders/orders.schema.js';
import { users } from '../users/users.schema.js';

const id = (name: string) => int(name, { unsigned: true });

/**
 * محادثة المندوب والعميل (B3, item 20): one thread per order, between its customer and whoever is its
 * driver now. `sender_id` keeps which driver wrote, since the admin may hand the order to another (C2).
 */
export const orderMessages = mysqlTable(
  'order_messages',
  {
    id: id('id').autoincrement().primaryKey(),
    orderId: id('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    sender: mysqlEnum('sender', ORDER_CHAT_SENDERS).notNull(),
    senderId: id('sender_id').references(() => users.id, { onDelete: 'set null' }),
    text: varchar('text', { length: CHAT.textMax }).notNull().default(''),
    /** Paths from POST /v1/me/uploads. */
    photos: json('photos').$type<string[]>().notNull().default([]),
    /** An ORDER_CHAT_QUICK key; a varchar so the list can grow without a migration. */
    quick: varchar('quick', { length: 32 }).$type<OrderChatQuick>(),
    createdAt: datetime('created_at').notNull(),
    /** When the other side opened it. */
    readAt: datetime('read_at'),
  },
  (t) => [index('order_messages_order_idx').on(t.orderId, t.id)],
);

export type OrderMessageRow = typeof orderMessages.$inferSelect;
