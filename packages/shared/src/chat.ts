// The live support chat and أسئلة بتتكرر (L12 #15, owner's picks 2026-11-29): customers chat with the
// Tawsela team, and so do stores (a partner, from an order card); admins answer from the dashboard and
// the admin app. One thread per account; a message
// may carry photos and one of the customer's orders. The admin closes a thread; the customer's next
// message opens it again. The questions are managed in the dashboard.
import type { OrderStatus, Role } from './enums.js';
import type { Locale } from './format.js';
import { allows, type PermissionHolder, type PermissionKey } from './permissions.js';

export const CHAT = {
  textMax: 1000,
  /** Photos in one message, as a complaint takes (L4 #13). */
  photosMax: 3,
  /** Messages per page, newest first. */
  page: 50,
  /** Inbox rows per page, the latest first (review #7: old chats stay reachable). */
  inboxPage: 50,
} as const;

export const CHAT_STATUSES = ['open', 'closed'] as const;
export type ChatStatus = (typeof CHAT_STATUSES)[number];
/** `customer` is the account's own side of the thread, whoever the account is. */
export type ChatSender = 'customer' | 'admin';

/**
 * Whose thread it is (B1, items 10 and 11): customers and stores on one side, drivers on the other.
 * The dashboard shows each side in its own tab, opened by its own keys.
 */
export const CHAT_PARTIES = ['customer', 'driver'] as const;
export type ChatParty = (typeof CHAT_PARTIES)[number];

export const CHAT_PARTY_KEYS: Readonly<Record<ChatParty, { read: PermissionKey; reply: PermissionKey }>> = {
  customer: { read: 'chats.customers.read', reply: 'chats.customers.reply' },
  driver: { read: 'chats.drivers.read', reply: 'chats.drivers.reply' },
};

/** A driver's thread is on the drivers' side; a customer's and a store's on the customers'. */
export const chatPartyOf = (role: Role): ChatParty => (role === 'driver' ? 'driver' : 'customer');

/** The sides this account may read, in tab order. */
export const chatPartiesFor = (holder: PermissionHolder): ChatParty[] => CHAT_PARTIES.filter((party) => allows(holder, [CHAT_PARTY_KEYS[party].read]));

/** POST /v1/me/support/chat/messages. */
export interface ChatMessageInput {
  text: string;
  /** Paths from POST /v1/me/uploads (customers and drivers). */
  photos?: string[];
  /** One of the customer's orders ("كلّم الدعم" on its page), or for a driver one given to him (B1). */
  orderId?: number;
}

export function chatMessageProblem(input: { text: string; photos?: string[] }): 'empty' | 'long' | 'photos' | null {
  const photos = input.photos ?? [];
  if (photos.length > CHAT.photosMax) return 'photos';
  if (input.text.length > CHAT.textMax) return 'long';
  return input.text.trim() || photos.length ? null : 'empty';
}

export interface ChatMessage {
  id: number;
  from: ChatSender;
  /** The team's automatic reply (owner 2026-12-22), sent from الإعدادات › الرد التلقائي, not by an admin. */
  auto: boolean;
  text: string;
  photos: string[];
  /** The attached order, enough for the team to see what it is about. */
  order: { id: number; code: string; store: string; status: OrderStatus; total: number } | null;
  createdAt: string;
}

/**
 * الإعدادات › الرد التلقائي (owner 2026-12-22): one text and switch per side. A side switched on answers
 * the first message of each new conversation (the thread's first message, or the first after the team
 * closed it) with its text, once. It is not the team's answer: the thread stays unread for the admins,
 * nobody is pushed, and the inbox shows the person's last words.
 */
export interface ChatAutoReply {
  enabled: boolean;
  text: string;
}

/** GET and PUT /v1/admin/support/auto-replies: both sides, always. */
export type ChatAutoReplies = Record<ChatParty, ChatAutoReply>;

/** Why a side cannot be saved: switched on with no text, or a text longer than a message. */
export function chatAutoReplyProblem(reply: ChatAutoReply): 'empty' | 'long' | null {
  if (reply.text.length > CHAT.textMax) return 'long';
  return reply.enabled && !reply.text.trim() ? 'empty' : null;
}

/** GET /v1/me/support/chat: the customer's thread, newest messages first. */
export interface CustomerChat {
  status: ChatStatus;
  /** The team's messages the customer has not opened yet. */
  unread: number;
  messages: ChatMessage[];
  /** The `before` for older messages; null at the start. */
  next: number | null;
}

/** POST /v1/admin/support/chats/:id/messages: words, photos (B1) or both. */
export interface ChatReplyInput {
  text: string;
  /** Paths from POST /v1/admin/support/chats/photos. */
  photos?: string[];
}

/**
 * GET /v1/admin/support/chats/about?user=&order=: the team writes first, about an order, to its customer,
 * its store's partner or its driver (owner's pick 2026-12-20). Their one support thread, made by the first
 * message when they never wrote (chatId null until then).
 */
export interface ChatAbout {
  chatId: number | null;
  party: ChatParty;
  person: AdminChat['customer'];
  order: NonNullable<ChatMessage['order']>;
}

/** POST /v1/admin/support/chats/about: a message carrying the order, in the person's thread. */
export interface ChatAboutInput extends ChatReplyInput {
  userId: number;
  orderId: number;
}

/** What POST /v1/admin/support/chats/about answers: the thread (new or not) and the message. */
export interface ChatAboutSent {
  chatId: number;
  message: ChatMessage;
}

/** GET /v1/admin/support/chats/unread: the threads waiting on the team, per side the account may read. */
export type ChatUnread = Partial<Record<ChatParty, number>>;

/** A row of the admin's inbox. */
export interface AdminChat {
  id: number;
  status: ChatStatus;
  /** B1: a driver's thread, or a customer's or store's. */
  party: ChatParty;
  /** Who writes: a customer, or a store's partner (`store` is then the store's name, else null). */
  customer: { id: number; name: string; phone: string; store: string | null };
  last: { from: ChatSender; text: string; photos: number; at: string };
  /** The customer's messages no admin has opened yet. */
  unread: number;
}

/** GET /v1/admin/support/chats/:id */
export interface AdminChatThread {
  chat: AdminChat;
  messages: ChatMessage[];
  next: number | null;
}

/** Live events (§12 S3): the customer hears their own thread changed; admins hear any thread changed. */
export const CHAT_SOCKET_EVENTS = { customer: 'support:message', admin: 'support:chat' } as const;

/** The demo's ready messages over the box (c17). */
export const SUPPORT_QUICK: Record<Locale, readonly string[]> = {
  ar: ['فين طلبي؟', 'عايز أغير العنوان', 'في مشكلة في الدفع', 'عايز أكلم حد'],
  en: ['Where is my order?', 'I want to change the address', 'A problem with paying', 'I want to talk to someone'],
};

/** A store's ready messages ("احصل على مساعدة" on an order card), about the order it came from. */
export const STORE_SUPPORT_QUICK: Record<Locale, readonly string[]> = {
  ar: ['المندوب اتأخر', 'العميل مش بيرد', 'صنف مش متوفر', 'عايز ألغي الطلب', 'عايز أكلم حد'],
  en: ['The courier is late', 'The customer is not answering', 'An item is out of stock', 'I want to cancel the order', 'I want to talk to someone'],
};

/** A driver's ready messages (B1), from his help section or his order. */
export const DRIVER_SUPPORT_QUICK: Record<Locale, readonly string[]> = {
  ar: ['العميل مش بيرد', 'العنوان مش واضح', 'المورد اتأخر في التجهيز', 'مشكلة في التطبيق', 'عايز أكلم حد'],
  en: ['The customer is not answering', 'The address is not clear', 'The store is late preparing', 'A problem with the app', 'I want to talk to someone'],
};

export const FAQ_LIMITS = { question: 200, answer: 1000 } as const;

/** A question as the app shows it (GET /v1/support/faqs), in the dashboard's order. */
export interface Faq {
  id: number;
  question: string;
  answer: string;
}

/** As the dashboard manages it: hidden ones too. */
export interface AdminFaq extends Faq {
  active: boolean;
}

export interface FaqInput {
  question: string;
  answer: string;
  active?: boolean;
}

export function faqProblem(input: { question: string; answer: string }): 'question' | 'answer' | null {
  const q = input.question.trim();
  const a = input.answer.trim();
  if (!q || q.length > FAQ_LIMITS.question) return 'question';
  if (!a || a.length > FAQ_LIMITS.answer) return 'answer';
  return null;
}
