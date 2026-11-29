import { CHAT, CHAT_STATUSES, FAQ_LIMITS } from '@tawsela/shared';
import { boolean, datetime, index, int, json, mysqlEnum, mysqlTable, smallint, timestamp, varchar } from 'drizzle-orm/mysql-core';
import { orders } from '../orders/orders.schema.js';
import { users } from '../users/users.schema.js';

const id = (name: string) => int(name, { unsigned: true });

/** The live support chat (L12 #15): one thread per customer, opened by their first message. */
export const supportChats = mysqlTable(
  'support_chats',
  {
    id: id('id').autoincrement().primaryKey(),
    customerId: id('customer_id')
      .notNull()
      .unique()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** An admin closes it; the customer's next message opens it again. */
    status: mysqlEnum('status', CHAT_STATUSES).notNull().default('open'),
    /** The team's messages the customer has not opened. */
    customerUnread: smallint('customer_unread', { unsigned: true }).notNull().default(0),
    /** The customer's messages no admin has opened. */
    adminUnread: smallint('admin_unread', { unsigned: true }).notNull().default(0),
    lastMessageAt: datetime('last_message_at').notNull(),
    closedAt: datetime('closed_at'),
    closedById: id('closed_by_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (t) => [index('support_chats_inbox_idx').on(t.status, t.lastMessageAt)],
);

export const supportMessages = mysqlTable(
  'support_messages',
  {
    id: id('id').autoincrement().primaryKey(),
    chatId: id('chat_id')
      .notNull()
      .references(() => supportChats.id, { onDelete: 'cascade' }),
    sender: mysqlEnum('sender', ['customer', 'admin']).notNull(),
    /** The admin who answered (null for the customer's own messages, or once that admin is deleted). */
    adminId: id('admin_id').references(() => users.id, { onDelete: 'set null' }),
    text: varchar('text', { length: CHAT.textMax }).notNull().default(''),
    /** Paths from POST /v1/me/uploads. */
    photos: json('photos').$type<string[]>().notNull().default([]),
    /** One of the customer's orders, from "كلّم الدعم" on its page. */
    orderId: id('order_id').references(() => orders.id, { onDelete: 'set null' }),
    createdAt: datetime('created_at').notNull(),
  },
  (t) => [index('support_messages_chat_idx').on(t.chatId, t.id)],
);

/** أسئلة بتتكرر, managed in the dashboard; the app lists the active ones by sort_order. */
export const faqs = mysqlTable('faqs', {
  id: id('id').autoincrement().primaryKey(),
  question: varchar('question', { length: FAQ_LIMITS.question }).notNull(),
  answer: varchar('answer', { length: FAQ_LIMITS.answer }).notNull(),
  active: boolean('active').notNull().default(true),
  sortOrder: smallint('sort_order', { unsigned: true }).notNull(),
});

export type SupportChatRow = typeof supportChats.$inferSelect;
export type SupportMessageRow = typeof supportMessages.$inferSelect;
export type FaqRow = typeof faqs.$inferSelect;
