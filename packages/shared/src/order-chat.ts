// محادثة المندوب والعميل (B3, item 20): the customer and the order's driver write to each other from
// the moment he accepts until the order is delivered or cancelled; then the thread is read-only.
// Only the order's customer and its current driver write; a new driver (C2) sees the history.
// Admins with orders.chat.read read it from the order's details.
import { CHAT } from './chat.js';
import type { OrderStatus } from './enums.js';
import type { Locale } from './format.js';

export const ORDER_CHAT_SENDERS = ['customer', 'driver'] as const;
export type OrderChatSender = (typeof ORDER_CHAT_SENDERS)[number];

/** Ready messages over the box, stored by key so each side reads them in its own language. */
export const ORDER_CHAT_QUICK = ['at_store', 'downstairs', 'running_late', 'come_down', 'where_exactly'] as const;
export type OrderChatQuick = (typeof ORDER_CHAT_QUICK)[number];

const QUICK_TEXT: Record<OrderChatQuick, Record<Locale, string>> = {
  at_store: { ar: 'أنا عند المطعم', en: "I'm at the restaurant" },
  downstairs: { ar: 'أنا تحت البيت', en: "I'm downstairs" },
  running_late: { ar: 'اتأخرت شوية', en: "I'm running a bit late" },
  come_down: { ar: 'انزل استلم', en: 'Please come down to collect' },
  where_exactly: { ar: 'فين بالظبط؟', en: 'Where exactly?' },
};

export const quickText = (quick: OrderChatQuick, locale: Locale): string => QUICK_TEXT[quick][locale];

const OPEN_STATUSES: readonly OrderStatus[] = ['preparing', 'ready', 'out_for_delivery'];

/** Writable while a driver holds the order and it is still on its way to the customer. */
export function orderChatOpen(order: { status: OrderStatus; driverId: number | null }): boolean {
  return order.driverId !== null && OPEN_STATUSES.includes(order.status);
}

/** POST /v1/me/orders/:id/chat and /v1/driver/orders/:id/chat: words, photos, a quick reply, or a mix. */
export interface OrderChatInput {
  text: string;
  /** Paths from POST /v1/me/uploads. */
  photos?: string[];
  quick?: OrderChatQuick;
}

export function orderChatProblem(input: { text: string; photos?: string[]; quick?: OrderChatQuick }): 'empty' | 'long' | 'photos' | 'quick' | null {
  const photos = input.photos ?? [];
  if (input.quick !== undefined && !ORDER_CHAT_QUICK.includes(input.quick)) return 'quick';
  if (photos.length > CHAT.photosMax) return 'photos';
  if (input.text.length > CHAT.textMax) return 'long';
  return input.text.trim() || photos.length || input.quick ? null : 'empty';
}

export interface OrderChatMessage {
  id: number;
  from: OrderChatSender;
  text: string;
  /** Signed links. */
  photos: string[];
  quick: OrderChatQuick | null;
  createdAt: string;
  /** When the other side opened it. */
  readAt: string | null;
}

/** GET /v1/me/orders/:id/chat and /v1/driver/orders/:id/chat: newest messages first. */
export interface OrderChat {
  /** False before a driver takes it and after it ends: read-only then. */
  open: boolean;
  /** The other side's messages this side has not opened. */
  unread: number;
  messages: OrderChatMessage[];
  /** The `before` for older messages; null at the start. */
  next: number | null;
}

/** GET /v1/admin/orders/:id/chat (orders.chat.read): read-only, each message with its writer. */
export interface AdminOrderChat {
  open: boolean;
  messages: (OrderChatMessage & { name: string })[];
  next: number | null;
}

/** Live: to the customer's and the driver's rooms, { orderId }, when the thread changed. */
export const ORDER_CHAT_SOCKET_EVENT = 'order:chat';
