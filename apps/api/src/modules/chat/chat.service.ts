import { BadRequestException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import {
  type AdminChat,
  type AdminChatThread,
  type AdminFaq,
  CHAT,
  CHAT_PARTY_KEYS,
  type ChatMessage,
  type ChatMessageInput,
  chatMessageProblem,
  type ChatParty,
  chatPartiesFor,
  chatPartyOf,
  type ChatReplyInput,
  type ChatStatus,
  type ChatUnread,
  type CustomerChat,
  type Faq,
  type FaqInput,
  notice,
  type OrderStatus,
  type Role,
} from '@tawsela/shared';
import { and, asc, count, desc, eq, gt, inArray, lt, max, sql } from 'drizzle-orm';
import { ApiException } from '../../common/api-exception.js';
import type { AuthUser } from '../../common/decorators/current-user.decorator.js';
import { type Db, InjectDb } from '../../core/db/db.module.js';
import { nameOf } from '../audit/audit.service.js';
import { stores } from '../catalog/catalog.schema.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { OrdersGateway } from '../orders/orders.gateway.js';
import { orders } from '../orders/orders.schema.js';
import { signedFiles } from '../uploads/private-files.js';
import { AdminAlertsService } from '../alerts/alerts.service.js';
import { UsersRepository } from '../users/users.repository.js';
import { users } from '../users/users.schema.js';
import { faqs, type FaqRow, type SupportChatRow, supportChats, type SupportMessageRow, supportMessages } from './chat.schema.js';

const codeOf = (id: number) => String(100000 + id);
const noChat = () => new ApiException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'No support chat has this id');
const noFaq = () => new ApiException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'No question has this id');
const noSide = () => new ApiException(HttpStatus.FORBIDDEN, 'NO_PERMISSION', "You may not open this side's chats");
/** A push shows the start of a long message. */
const PUSH_TEXT = 120;
const preview = (text: string, photos: number) => (text ? (text.length > PUSH_TEXT ? `${text.slice(0, PUSH_TEXT)}…` : text) : photos ? '📷' : '');

type Customer = { id: number; firstName: string; lastName: string; phone: string; store: string | null };
/** Who wrote: the account, and its store's name when it is a store's partner. */
const WRITER = { id: users.id, firstName: users.firstName, lastName: users.lastName, phone: users.phone, store: stores.name };

/**
 * The live support chat and أسئلة بتتكرر (L12 #15). One thread per account, a customer's or a store
 * partner's ("customer" in the tables and the API); every change is told live to that phone and to every
 * admin (OrdersGateway). The customer is pushed when the team
 * answers; admins are pushed when a customer writes to a thread with nothing unread, so a burst of
 * messages rings once.
 */
@Injectable()
export class ChatService {
  private readonly log = new Logger(ChatService.name);

  constructor(
    @InjectDb() private readonly db: Db,
    private readonly live: OrdersGateway,
    private readonly notifications: NotificationsService,
    private readonly accounts: UsersRepository,
    private readonly alerts: AdminAlertsService,
  ) {}

  // The customer's side.

  async customerChat(customerId: number, before?: number): Promise<CustomerChat> {
    const [chat] = await this.db.select().from(supportChats).where(eq(supportChats.customerId, customerId));
    if (!chat) return { status: 'open', unread: 0, messages: [], next: null };
    return { status: chat.status, unread: chat.customerUnread, ...(await this.page(chat.id, before)) };
  }

  async send(customer: { id: number; role: Role }, input: ChatMessageInput): Promise<ChatMessage> {
    const text = input.text.trim();
    const photos = input.photos ?? [];
    const problem = chatMessageProblem({ text, photos });
    if (problem) throw new BadRequestException(problem === 'empty' ? 'Write a message or add a photo' : `Invalid message (${problem})`);
    if (input.orderId !== undefined) {
      // A customer's own order; a store's, one placed at its store; a driver's, one he carries (B1).
      const [me] = await this.db.select({ role: users.role, storeId: users.storeId }).from(users).where(eq(users.id, customer.id));
      const owns =
        me?.role === 'partner'
          ? me.storeId === null
            ? sql`false`
            : eq(orders.storeId, me.storeId)
          : me?.role === 'driver'
            ? eq(orders.driverId, customer.id)
            : eq(orders.customerId, customer.id);
      const [order] = await this.db
        .select({ id: orders.id })
        .from(orders)
        .where(and(eq(orders.id, input.orderId), owns));
      if (!order) throw new ApiException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'You have no order with this id');
    }
    const now = new Date();
    // The thread's row is made once per account, outside the transaction and only when missing: an
    // insert on every message (the old upsert) locked other customers' threads under load (load test v5).
    const [had] = await this.db.select({ id: supportChats.id }).from(supportChats).where(eq(supportChats.customerId, customer.id));
    if (!had) await this.db.insert(supportChats).ignore().values({ customerId: customer.id, party: chatPartyOf(customer.role), lastMessageAt: now });
    const { chatId, messageId, wasQuiet, party } = await this.db.transaction(async (tx) => {
      // Locked, so two messages at once count both unread.
      const [chat] = await tx.select().from(supportChats).where(eq(supportChats.customerId, customer.id)).for('update');
      await tx
        .update(supportChats)
        .set({ status: 'open', closedAt: null, closedById: null, adminUnread: sql`${supportChats.adminUnread} + 1`, lastMessageAt: now })
        .where(eq(supportChats.id, chat!.id));
      const [res] = await tx.insert(supportMessages).values({ chatId: chat!.id, sender: 'customer', text, photos, orderId: input.orderId ?? null, createdAt: now });
      return { chatId: chat!.id, messageId: res.insertId, wasQuiet: chat!.adminUnread === 0, party: chat!.party };
    });
    this.live.toAdminsChat(chatId, party);
    this.live.toCustomerChat(customer.id);
    // In the background: a failed lookup is logged, never left to end the process.
    if (wasQuiet) this.tellAdmins(customer.id, party, text, photos.length).catch((err: unknown) => this.log.warn(`Admins not told: ${String(err)}`));
    return this.message(messageId);
  }

  async customerRead(customerId: number): Promise<void> {
    await this.db.update(supportChats).set({ customerUnread: 0 }).where(eq(supportChats.customerId, customerId));
    this.live.toCustomerChat(customerId);
  }

  // The admins' side.

  /** One side (B1), or every side the account may read (the admin app before B1 asks without one). */
  async inbox(me: AuthUser, status: ChatStatus, offset = 0, party?: ChatParty): Promise<AdminChat[]> {
    const sides = await this.sidesOf(me);
    if (party && !sides.includes(party)) throw noSide();
    const rows = await this.db
      .select({ chat: supportChats, customer: WRITER })
      .from(supportChats)
      .innerJoin(users, eq(users.id, supportChats.customerId))
      .leftJoin(stores, storeOf())
      .where(and(eq(supportChats.status, status), inArray(supportChats.party, party ? [party] : sides)))
      .orderBy(desc(supportChats.lastMessageAt), desc(supportChats.id))
      .limit(CHAT.inboxPage)
      .offset(offset);
    if (!rows.length) return [];
    const lastIds = await this.db
      .select({ id: max(supportMessages.id) })
      .from(supportMessages)
      .where(
        inArray(
          supportMessages.chatId,
          rows.map((r) => r.chat.id),
        ),
      )
      .groupBy(supportMessages.chatId);
    const ids = lastIds.map((r) => r.id).filter((id): id is number => id !== null);
    const lasts = ids.length ? await this.db.select().from(supportMessages).where(inArray(supportMessages.id, ids)) : [];
    const byChat = new Map(lasts.map((m) => [m.chatId, m]));
    return rows.map(({ chat, customer }) => toAdminChat(chat, customer, byChat.get(chat.id)));
  }

  /** The threads waiting on the team (B1 tabs' badges), per side the account may read. */
  async unread(me: AuthUser): Promise<ChatUnread> {
    const sides = await this.sidesOf(me);
    const out: ChatUnread = Object.fromEntries(sides.map((s) => [s, 0]));
    if (!sides.length) return out;
    const rows = await this.db
      .select({ party: supportChats.party, n: count() })
      .from(supportChats)
      .where(and(gt(supportChats.adminUnread, 0), inArray(supportChats.party, sides)))
      .groupBy(supportChats.party);
    for (const r of rows) out[r.party] = r.n;
    return out;
  }

  async thread(me: AuthUser, chatId: number, before?: number): Promise<AdminChatThread> {
    await this.chatFor(me, chatId, 'read');
    return { chat: await this.adminChat(chatId), ...(await this.page(chatId, before)) };
  }

  /** Words, photos (B1, private like the customer's) or both. */
  async reply(me: AuthUser, chatId: number, input: ChatReplyInput): Promise<ChatMessage> {
    const reply = input.text.trim();
    const photos = input.photos ?? [];
    const problem = chatMessageProblem({ text: reply, photos });
    if (problem) throw new BadRequestException(problem === 'empty' ? 'Write a message or add a photo' : `Invalid message (${problem})`);
    const chat = await this.chatFor(me, chatId, 'reply');
    const now = new Date();
    const messageId = await this.db.transaction(async (tx) => {
      // Answering a closed thread opens it again: the customer is waiting on it.
      await tx
        .update(supportChats)
        .set({ status: 'open', closedAt: null, closedById: null, customerUnread: sql`${supportChats.customerUnread} + 1`, lastMessageAt: now })
        .where(eq(supportChats.id, chatId));
      const [res] = await tx.insert(supportMessages).values({ chatId, sender: 'admin', adminId: me.id, text: reply, photos, createdAt: now });
      return res.insertId;
    });
    this.live.toCustomerChat(chat.customerId);
    this.live.toAdminsChat(chatId, chat.party);
    this.notifications.tell([chat.customerId], (locale) => notice('support_reply', locale, { text: preview(reply, photos.length) }), { path: '/support-chat', keep: false });
    return this.message(messageId);
  }

  async adminRead(me: AuthUser, chatId: number): Promise<void> {
    const chat = await this.chatFor(me, chatId, 'read');
    await this.db.update(supportChats).set({ adminUnread: 0 }).where(eq(supportChats.id, chatId));
    this.live.toAdminsChat(chatId, chat.party);
  }

  async setStatus(me: AuthUser, chatId: number, status: ChatStatus): Promise<AdminChat> {
    const chat = await this.chatFor(me, chatId, 'read');
    const closing = status === 'closed';
    await this.db
      .update(supportChats)
      .set({ status, closedAt: closing ? new Date() : null, closedById: closing ? me.id : null })
      .where(eq(supportChats.id, chatId));
    this.live.toCustomerChat(chat.customerId);
    this.live.toAdminsChat(chatId, chat.party);
    return this.adminChat(chatId);
  }

  // أسئلة بتتكرر.

  async faqs(): Promise<Faq[]> {
    const rows = await this.db.select().from(faqs).where(eq(faqs.active, true)).orderBy(asc(faqs.sortOrder), asc(faqs.id));
    return rows.map(({ id, question, answer }) => ({ id, question, answer }));
  }

  async adminFaqs(): Promise<AdminFaq[]> {
    const rows = await this.db.select().from(faqs).orderBy(asc(faqs.sortOrder), asc(faqs.id));
    return rows.map(toAdminFaq);
  }

  async createFaq(input: FaqInput): Promise<AdminFaq> {
    const [{ last }] = await this.db.select({ last: max(faqs.sortOrder) }).from(faqs);
    const [res] = await this.db.insert(faqs).values({ question: input.question.trim(), answer: input.answer.trim(), active: input.active ?? true, sortOrder: (last ?? 0) + 1 });
    return this.faq(res.insertId);
  }

  async updateFaq(id: number, input: Partial<FaqInput>): Promise<AdminFaq> {
    await this.faq(id);
    const set: Partial<FaqRow> = {};
    if (input.question !== undefined) set.question = input.question.trim();
    if (input.answer !== undefined) set.answer = input.answer.trim();
    if (input.active !== undefined) set.active = input.active;
    if (Object.keys(set).length) await this.db.update(faqs).set(set).where(eq(faqs.id, id));
    return this.faq(id);
  }

  async deleteFaq(id: number): Promise<AdminFaq> {
    const faq = await this.faq(id);
    await this.db.delete(faqs).where(eq(faqs.id, id));
    return faq;
  }

  /** The questions in the order given; ids not listed keep their place after them. */
  async orderFaqs(ids: number[]): Promise<AdminFaq[]> {
    await this.db.transaction(async (tx) => {
      for (const [i, id] of ids.entries()) await tx.update(faqs).set({ sortOrder: i + 1 }).where(eq(faqs.id, id));
    });
    return this.adminFaqs();
  }

  // Helpers.

  /** The sides this admin may read (B1); the owner reads both. */
  private async sidesOf(me: AuthUser): Promise<ChatParty[]> {
    return chatPartiesFor({ owner: !!me.owner, keys: me.owner ? [] : await this.accounts.permissionsOf(me.id) });
  }

  /** The thread, when this admin may read (or answer) its side: 404 for none, 403 for the other side. */
  private async chatFor(me: AuthUser, chatId: number, need: 'read' | 'reply'): Promise<SupportChatRow> {
    const [chat] = await this.db.select().from(supportChats).where(eq(supportChats.id, chatId));
    if (!chat) throw noChat();
    if (!me.owner) {
      const keys = await this.accounts.permissionsOf(me.id);
      if (!keys.includes(CHAT_PARTY_KEYS[chat.party][need])) throw noSide();
    }
    return chat;
  }

  private async faq(id: number): Promise<AdminFaq> {
    const [row] = await this.db.select().from(faqs).where(eq(faqs.id, id));
    if (!row) throw noFaq();
    return toAdminFaq(row);
  }

  private async adminChat(chatId: number): Promise<AdminChat> {
    const [row] = await this.db
      .select({ chat: supportChats, customer: WRITER })
      .from(supportChats)
      .innerJoin(users, eq(users.id, supportChats.customerId))
      .leftJoin(stores, storeOf())
      .where(eq(supportChats.id, chatId));
    if (!row) throw noChat();
    const [last] = await this.db.select().from(supportMessages).where(eq(supportMessages.chatId, chatId)).orderBy(desc(supportMessages.id)).limit(1);
    return toAdminChat(row.chat, row.customer, last);
  }

  private async page(chatId: number, before?: number): Promise<{ messages: ChatMessage[]; next: number | null }> {
    const rows = await this.db
      .select({ message: supportMessages, order: { id: orders.id, status: orders.status, total: orders.total }, store: stores.name })
      .from(supportMessages)
      .leftJoin(orders, eq(orders.id, supportMessages.orderId))
      .leftJoin(stores, eq(stores.id, orders.storeId))
      .where(and(eq(supportMessages.chatId, chatId), before === undefined ? undefined : lt(supportMessages.id, before)))
      .orderBy(desc(supportMessages.id))
      .limit(CHAT.page + 1);
    const page = rows.slice(0, CHAT.page);
    return {
      messages: page.map((r) => toMessage(r.message, r.order, r.store)),
      next: rows.length > CHAT.page ? page[page.length - 1]!.message.id : null,
    };
  }

  private async message(id: number): Promise<ChatMessage> {
    const [row] = await this.db
      .select({ message: supportMessages, order: { id: orders.id, status: orders.status, total: orders.total }, store: stores.name })
      .from(supportMessages)
      .leftJoin(orders, eq(orders.id, supportMessages.orderId))
      .leftJoin(stores, eq(stores.id, orders.storeId))
      .where(eq(supportMessages.id, id));
    return toMessage(row!.message, row!.order, row!.store);
  }

  private async tellAdmins(customerId: number, party: ChatParty, text: string, photos: number): Promise<void> {
    const [customer] = await this.db.select({ firstName: users.firstName, lastName: users.lastName, store: stores.name }).from(users).leftJoin(stores, storeOf()).where(eq(users.id, customerId));
    const [chat] = await this.db.select({ id: supportChats.id }).from(supportChats).where(eq(supportChats.customerId, customerId));
    // The dashboard bell (A2), on the same "rings once per burst" rule as the phones.
    if (chat) this.alerts.chatMessage(chat.id, customer ? (customer.store ?? nameOf(customer)) : '', preview(text, photos), party);
    // Only the admins who may read this side's chats (A1, B1).
    const admins = await this.accounts.adminIdsAllowed([CHAT_PARTY_KEYS[party].read]);
    this.notifications.tell(
      admins,
      // A store goes by its name, which the team knows better than its partner's.
      (locale) => notice('support_message', locale, { name: customer ? (customer.store ?? nameOf(customer)) : '', text: preview(text, photos) }),
      { path: chat ? `/admin-chat/${chat.id}` : null, keep: false },
    );
  }
}

type OrderBits = { id: number; status: OrderStatus; total: string | number } | null;

function toMessage(m: SupportMessageRow, order: OrderBits, store: string | null): ChatMessage {
  return {
    id: m.id,
    from: m.sender,
    text: m.text,
    // S8 a: signed links, never the stored paths.
    photos: signedFiles(m.photos),
    order: order ? { id: order.id, code: codeOf(order.id), store: store ?? '', status: order.status, total: Number(order.total) } : null,
    createdAt: m.createdAt.toISOString(),
  };
}

function toAdminChat(chat: SupportChatRow, customer: Customer, last: SupportMessageRow | undefined): AdminChat {
  return {
    id: chat.id,
    status: chat.status,
    party: chat.party,
    customer: { id: customer.id, name: nameOf(customer), phone: customer.phone, store: customer.store },
    last: { from: last?.sender ?? 'customer', text: last?.text ?? '', photos: last?.photos.length ?? 0, at: (last?.createdAt ?? chat.lastMessageAt).toISOString() },
    unread: chat.adminUnread,
  };
}

/** A store partner's store; a customer has none. */
const storeOf = () => and(eq(users.role, 'partner'), eq(stores.id, users.storeId));

const toAdminFaq = ({ id, question, answer, active }: FaqRow): AdminFaq => ({ id, question, answer, active });
