// "ابعت أي حاجة" (L7 #18): a rider picks something up in one place and drops it in another. The
// customer picks each place's zone and writes it out; the price is the admin's for that pair of zones
// plus the size's extra. The sender pays it in cash at pickup.
import type { Locale } from './format.js';

type Labels<T extends string> = Record<T, Record<Locale, string>>;

/** "بتبعت إيه؟": lamha's five chips. */
export const SEND_WHATS = ['documents', 'home_food', 'keys', 'parcel', 'other'] as const;
export type SendWhat = (typeof SEND_WHATS)[number];

/** "الحجم": the three sizes, each with a fixed extra (owner, 2026-11-28). */
export const SEND_SIZES = ['small', 'medium', 'large'] as const;
export type SendSize = (typeof SEND_SIZES)[number];

const SIZE_EXTRAS: Record<SendSize, number> = { small: 0, medium: 10, large: 25 };

const WHAT_LABELS: Labels<SendWhat> = {
  documents: { ar: 'مستندات', en: 'Documents' },
  home_food: { ar: 'أكل بيتي', en: 'Home food' },
  keys: { ar: 'مفاتيح', en: 'Keys' },
  parcel: { ar: 'طرد', en: 'Parcel' },
  other: { ar: 'حاجة تانية', en: 'Something else' },
};

const SIZE_LABELS: Labels<SendSize> = {
  small: { ar: 'صغير', en: 'Small' },
  medium: { ar: 'متوسط', en: 'Medium' },
  large: { ar: 'كبير', en: 'Large' },
};

export const sendWhatLabel = (v: SendWhat, locale: Locale = 'ar') => WHAT_LABELS[v][locale];
export const sendSizeLabel = (v: SendSize, locale: Locale = 'ar') => SIZE_LABELS[v][locale];
export const sendSizeExtra = (v: SendSize) => SIZE_EXTRAS[v];

/** Each place's written part: the street, building and person, so the rider finds it. */
export const SEND_TEXT_MIN = 3;
export const SEND_TEXT_MAX = 200;
/** The most a pair of zones may cost [Derived]. */
export const SEND_PRICE_MAX = 10_000;

/** One price per pair of zones, the same both ways: zoneA is the smaller id (a zone with itself too). */
export interface SendPrice {
  zoneA: number;
  zoneB: number;
  price: number;
}

export const pairOf = (from: number, to: number) => ({ zoneA: Math.min(from, to), zoneB: Math.max(from, to) });

/** The admin's price between two zones, or null when that pair has none (it cannot be ordered). */
export function sendPriceFor(prices: readonly SendPrice[], from: number, to: number): number | null {
  const { zoneA, zoneB } = pairOf(from, to);
  return prices.find((p) => p.zoneA === zoneA && p.zoneB === zoneB)?.price ?? null;
}

/** "الإجمالي": the pair's price plus the size's extra; null without a price for the pair. */
export function sendTotal(prices: readonly SendPrice[], from: number, to: number, size: SendSize): number | null {
  const price = sendPriceFor(prices, from, to);
  return price === null ? null : Math.round((price + sendSizeExtra(size)) * 100) / 100;
}

export interface SendPlace {
  zoneId: number;
  /** "الشارع والعمارة واسم الشخص" / "الشارع والعمارة والدور". */
  text: string;
}

/** Which place is not written out yet ("اكتب تفاصيل العنوانين"), or null when both are. */
export function sendProblem(input: { from: SendPlace; to: SendPlace }): 'from' | 'to' | null {
  if (input.from.text.trim().length < SEND_TEXT_MIN) return 'from';
  if (input.to.text.trim().length < SEND_TEXT_MIN) return 'to';
  return null;
}

/** GET /v1/send/options: what the form needs, so the price follows each choice at once. */
export interface SendOptions {
  /** False while the service is off or closed: the form says so and cannot be sent. */
  open: boolean;
  /** The switched-on zones. */
  zones: { id: number; name: string }[];
  prices: SendPrice[];
}

/** POST /v1/me/send: placed at the price the customer saw (409 CHECKOUT_TOTAL_CHANGED otherwise). */
export interface SendInput {
  /** The tap of "اطلب طيار": the same request twice places one order. */
  requestId: string;
  from: SendPlace;
  to: SendPlace;
  what: SendWhat;
  size: SendSize;
  expectedTotal: number;
}

/** A send order's places and item, for the customer, the rider and the dashboard. */
export interface SendDetails {
  from: { zone: string; text: string };
  to: { zone: string; text: string };
  what: SendWhat;
  size: SendSize;
}

/** الإعدادات › أسعار ابعت أي حاجة (GET /v1/admin/send-prices): every zone, on or off, and the prices. */
export interface AdminSendPrices {
  zones: { id: number; name: string; active: boolean }[];
  prices: SendPrice[];
}

/** PUT /v1/admin/send-prices: one pair's price; null takes it off. */
export interface SendPriceInput {
  zoneA: number;
  zoneB: number;
  price: number | null;
}
