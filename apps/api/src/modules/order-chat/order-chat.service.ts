import { BadRequestException, HttpStatus, Injectable } from '@nestjs/common';
import {
  type AdminOrderChat,
  CHAT,
  notice,
  ORDER_CHAT_SOCKET_EVENT,
  type OrderChat,
  type OrderChatInput,
  type OrderChatMessage,
  orderChatOpen,
  orderChatProblem,
  type OrderChatQuick,
  type OrderChatSender,
  quickText,
} from '@tawsela/shared';
import { and, count, desc, eq, isNull, lt } from 'drizzle-orm';
import { ApiException } from '../../common/api-exception.js';
import { type Db, InjectDb } from '../../core/db/db.module.js';
import { nameOf } from '../audit/audit.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { OrdersGateway } from '../orders/orders.gateway.js';
import { orders } from '../orders/orders.schema.js';
import { signedFiles } from '../uploads/private-files.js';
import { users } from '../users/users.schema.js';
import { otherOf, orderChatUnread } from './order-chat-unread.js';
import { type OrderMessageRow, orderMessages } from './order-chat.schema.js';

const codeOf = (id: number) => String(100000 + id);
const noOrder = () => new ApiException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'You have no order with this id');
/** A push shows the start of a long message. */
const PUSH_TEXT = 120;

type OrderBits = { id: number; customerId: number; driverId: number | null; status: (typeof orders.$inferSelect)['status'] };
const BITS = { id: orders.id, customerId: orders.customerId, driverId: orders.driverId, status: orders.status };

/**
 * محادثة المندوب والعميل (B3, item 20). Only the order's customer and its current driver; writable
 * while orderChatOpen. Each change is told live to both; the other side is pushed when this side's
 * message is the first it has not opened, so a burst rings once.
 */
@Injectable()
export class OrderChatService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly live: OrdersGateway,
    private readonly notices: NotificationsService,
  ) {}

  async thread(side: OrderChatSender, userId: number, orderId: number, before?: number): Promise<OrderChat> {
    const order = await this.orderOf(side, userId, orderId);
    return { open: orderChatOpen(order), unread: await orderChatUnread(this.db, orderId, side), ...(await this.page(orderId, before)) };
  }

  async send(side: OrderChatSender, userId: number, orderId: number, input: OrderChatInput): Promise<OrderChatMessage> {
    const text = input.text.trim();
    const photos = input.photos ?? [];
    const quick = input.quick ?? null;
    const problem = orderChatProblem({ text, photos, quick: quick ?? undefined });
    if (problem) throw new BadRequestException(problem === 'empty' ? 'Write a message, add a photo or pick a ready message' : `Invalid message (${problem})`);
    const { order, messageId, wasQuiet } = await this.db.transaction(async (tx) => {
      // The order's row is locked so two messages at once never both ring.
      const [order] = await tx.select(BITS).from(orders).where(and(eq(orders.id, orderId), this.mine(side, userId))).for('update');
      if (!order) throw noOrder();
      if (!orderChatOpen(order)) throw new ApiException(HttpStatus.CONFLICT, 'ORDER_CHAT_CLOSED', 'The chat opens when a driver takes the order and closes when it ends');
      const [waiting] = await tx
        .select({ n: count() })
        .from(orderMessages)
        .where(and(eq(orderMessages.orderId, orderId), eq(orderMessages.sender, side), isNull(orderMessages.readAt)));
      const [res] = await tx.insert(orderMessages).values({ orderId, sender: side, senderId: userId, text, photos, quick, createdAt: new Date() });
      return { order, messageId: res.insertId, wasQuiet: !waiting?.n };
    });
    this.tellBoth(order);
    const to = side === 'customer' ? order.driverId : order.customerId;
    if (wasQuiet && to !== null) {
      const code = codeOf(orderId);
      this.notices.tell(
        [to],
        (locale) => {
          const words = text || (quick ? quickText(quick, locale) : photos.length ? '📷' : '');
          const from = side === 'customer' ? (locale === 'ar' ? 'العميل' : 'the customer') : locale === 'ar' ? 'المندوب' : 'the courier';
          return notice('order_chat', locale, { from, code, text: words.length > PUSH_TEXT ? `${words.slice(0, PUSH_TEXT)}…` : words });
        },
        { path: side === 'customer' ? `/driver-order/${orderId}` : `/order/${orderId}`, keep: false },
      );
    }
    const [row] = await this.db.select().from(orderMessages).where(eq(orderMessages.id, messageId));
    return toMessage(row!);
  }

  /** This side opened the thread: the other side's messages are read. */
  async read(side: OrderChatSender, userId: number, orderId: number): Promise<void> {
    const order = await this.orderOf(side, userId, orderId);
    await this.db
      .update(orderMessages)
      .set({ readAt: new Date() })
      .where(and(eq(orderMessages.orderId, orderId), eq(orderMessages.sender, otherOf(side)), isNull(orderMessages.readAt)));
    this.tellBoth(order);
  }

  /** The dashboard's read-only view (orders.chat.read); reading it marks nothing read. */
  async admin(orderId: number, before?: number): Promise<AdminOrderChat> {
    const [order] = await this.db.select(BITS).from(orders).where(eq(orders.id, orderId));
    if (!order) throw new ApiException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'No order has this id');
    const rows = await this.db
      .select({ message: orderMessages, writer: { firstName: users.firstName, lastName: users.lastName } })
      .from(orderMessages)
      .leftJoin(users, eq(users.id, orderMessages.senderId))
      .where(and(eq(orderMessages.orderId, orderId), before === undefined ? undefined : lt(orderMessages.id, before)))
      .orderBy(desc(orderMessages.id))
      .limit(CHAT.page + 1);
    const page = rows.slice(0, CHAT.page);
    return {
      open: orderChatOpen(order),
      // A deleted account leaves its messages without a name.
      messages: page.map((r) => ({ ...toMessage(r.message), name: r.writer ? nameOf(r.writer) : '' })),
      next: rows.length > CHAT.page ? page[page.length - 1]!.message.id : null,
    };
  }

  private mine(side: OrderChatSender, userId: number) {
    return side === 'customer' ? eq(orders.customerId, userId) : eq(orders.driverId, userId);
  }

  /** The order, when it is this customer's or this driver's now: 404 otherwise. */
  private async orderOf(side: OrderChatSender, userId: number, orderId: number): Promise<OrderBits> {
    const [order] = await this.db.select(BITS).from(orders).where(and(eq(orders.id, orderId), this.mine(side, userId)));
    if (!order) throw noOrder();
    return order;
  }

  private tellBoth(order: OrderBits): void {
    const payload = { orderId: order.id };
    this.live.toCustomer(order.customerId, ORDER_CHAT_SOCKET_EVENT, payload);
    if (order.driverId !== null) this.live.toDriver(order.driverId, ORDER_CHAT_SOCKET_EVENT, payload);
  }

  private async page(orderId: number, before?: number): Promise<{ messages: OrderChatMessage[]; next: number | null }> {
    const rows = await this.db
      .select()
      .from(orderMessages)
      .where(and(eq(orderMessages.orderId, orderId), before === undefined ? undefined : lt(orderMessages.id, before)))
      .orderBy(desc(orderMessages.id))
      .limit(CHAT.page + 1);
    const page = rows.slice(0, CHAT.page);
    return { messages: page.map(toMessage), next: rows.length > CHAT.page ? page[page.length - 1]!.id : null };
  }
}

function toMessage(m: OrderMessageRow): OrderChatMessage {
  return {
    id: m.id,
    from: m.sender,
    text: m.text,
    // S8 a: signed links, never the stored paths.
    photos: signedFiles(m.photos),
    quick: (m.quick as OrderChatQuick | null) ?? null,
    createdAt: m.createdAt.toISOString(),
    readAt: m.readAt?.toISOString() ?? null,
  };
}
