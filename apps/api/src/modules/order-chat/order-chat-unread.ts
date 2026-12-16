import type { OrderChatSender } from '@tawsela/shared';
import { and, count, eq, isNull } from 'drizzle-orm';
import type { Db } from '../../core/db/db.module.js';
import { orderMessages } from './order-chat.schema.js';

export const otherOf = (side: OrderChatSender): OrderChatSender => (side === 'customer' ? 'driver' : 'customer');

/** The other side's messages this side has not opened (the badge on the order's details). */
export async function orderChatUnread(db: Db, orderId: number, side: OrderChatSender): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(orderMessages)
    .where(and(eq(orderMessages.orderId, orderId), eq(orderMessages.sender, otherOf(side)), isNull(orderMessages.readAt)));
  return row?.n ?? 0;
}
