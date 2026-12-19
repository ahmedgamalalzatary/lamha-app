import type { CatalogStore, Product } from './catalog.js';

// مساعد وصّل (item 1): the customer's AI chat on the home screen, built like capellastore's "Ask Capella".
// [Owner, 2026-12-15] It recommends stores, food and offers, opens their pages and answers "where is my
// order"; it never adds to the cart or orders. Food and Wassal topics only. One chat per app session:
// the app keeps it, the server keeps only how many questions each customer asked today.

export const BOT = {
  /** Questions a customer may ask a Cairo day, until the admin changes it. */
  dailyLimit: 50,
  /** The latest turns the app sends: enough for a follow-up without a thread growing every request. */
  turnsSent: 10,
  /** The most turns a request may carry. */
  turnsMax: 20,
  /** The longest question; the bot's own replies come back as history up to replyMax. */
  questionMax: 1000,
  replyMax: 2000,
  /** One question's whole time, under nginx's 60 s. */
  deadlineMs: 55_000,
  /** The last part of the time kept for the answer, so a model still searching can't run out the clock. */
  answerReserveMs: 25_000,
  /** Cards of each kind under one answer. */
  maxCards: 6,
  maxFollowUps: 3,
  maxFollowUpLength: 100,
  /** Tool steps (searches, menus…) in one question; then the bot answers from what it found. MiMo can search 20+ times otherwise. */
  maxSteps: 8,
  /** Questions one customer may send a minute, whatever the daily limit. */
  perMinute: 10,
} as const;

/** الإعدادات › مساعد وصّل (E2): the daily questions the admin may set. */
export const BOT_DAILY_LIMIT_RANGE = { min: 1, max: 500 } as const;

/** The admin's switch and each customer's questions a Cairo day. */
export interface BotSettings {
  enabled: boolean;
  dailyLimit: number;
}

/** What the dashboard shows: the settings, whether the AI key is set on the server, and today's use. */
export interface AdminBotSettings extends BotSettings {
  /** False when the server has no AI settings: customers get BOT_OFF whatever the switch says. */
  ready: boolean;
  /** Today (Cairo): questions answered, and the customers who asked them. */
  today: { questions: number; customers: number };
}

/** The first field the admin can't save, or null. */
export function botSettingsProblem(change: Partial<BotSettings>): keyof BotSettings | null {
  if (change.enabled !== undefined && typeof change.enabled !== 'boolean') return 'enabled';
  const limit = change.dailyLimit;
  if (limit !== undefined && (!Number.isInteger(limit) || limit < BOT_DAILY_LIMIT_RANGE.min || limit > BOT_DAILY_LIMIT_RANGE.max)) return 'dailyLimit';
  return null;
}

/** The app asks for this to get the steps while it waits, one JSON object per line. */
export const BOT_STREAM_TYPE = 'application/x-ndjson';

export type BotRole = 'user' | 'assistant';

export interface BotTurn {
  role: BotRole;
  text: string;
}

/** POST /v1/me/bot: the chat so far, and where the customer wants delivery (as the store lists take it). */
export interface BotQuestion {
  messages: BotTurn[];
  addressId?: number;
  zoneId?: number;
}

/** What the bot is doing right now, shown while the customer waits ("بدوّر على بيتزا…"). */
export type BotProgress =
  | { step: 'search'; query: string }
  /** A store's menu; its name once the bot has seen it, else null. */
  | { step: 'store'; name: string | null }
  | { step: 'offers' }
  | { step: 'favorites' }
  | { step: 'orders' }
  | { step: 'order' };

export interface BotAnswer {
  reply: string;
  /** Live cards under the reply: they open the store or the product. */
  stores: CatalogStore[];
  products: Product[];
  /** Up to three questions the customer may tap next. */
  followUps: string[];
  /** The reply sends the customer to support: the app shows "كلّم الدعم" under it. */
  support: boolean;
}

/** A streamed answer's lines: steps, then the answer or an error code. */
export type BotStreamLine = ({ type: 'progress' } & BotProgress) | ({ type: 'answer' } & BotAnswer) | { type: 'error'; code: 'BOT_FAILED' };

/** The turns the AI sees: the latest BOT.turnsSent, starting with a question (a cut can leave a reply first). */
export function latestBotTurns<T extends BotTurn>(turns: readonly T[]): T[] {
  const latest = turns.slice(-BOT.turnsSent);
  while (latest[0]?.role === 'assistant') latest.shift();
  return latest;
}

/** Why a chat can't be sent: none, ends with the bot, too long, a bad message or role. */
export type BotTurnsProblem = 'empty' | 'last' | 'turns' | 'text' | 'role';

export function botTurnsProblem(turns: readonly BotTurn[]): BotTurnsProblem | null {
  if (!turns.length) return 'empty';
  if (turns.length > BOT.turnsMax) return 'turns';
  for (const turn of turns) {
    if (turn.role !== 'user' && turn.role !== 'assistant') return 'role';
    const text = typeof turn.text === 'string' ? turn.text.trim() : '';
    if (!text || text.length > (turn.role === 'user' ? BOT.questionMax : BOT.replyMax)) return 'text';
  }
  return turns.at(-1)!.role === 'user' ? null : 'last';
}

/** The support button's words in both languages: a reply naming it shows it, even if the model forgot to say so. */
const SUPPORT_WORDS = ['كلم الدعم', 'chat with support'];

const plain = (text: string) => text.toLowerCase().replace(/[\u064B-\u0652]/g, '');

export const namesBotSupport = (reply: string) => SUPPORT_WORDS.some((w) => plain(reply).includes(w));
