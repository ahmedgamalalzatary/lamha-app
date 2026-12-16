// Ratings, complaints, suggestions and contact numbers (contract §8.8, §8.14, §11 الشكاوى والاقتراحات).
import type { Locale } from './format.js';

/** Tawsilty's problem chips for a low rating (customer/orders/rating-one-star-problem-chips-tell-more.jpg). */
export const BAD_TAGS = ['missing_item', 'wrong_order', 'not_hot', 'bad_taste', 'small_quantity', 'bad_packaging'] as const;
/** The good chips (§8.8): Tawsilty's are not captured; the words are lamha's (L4). */
export const GOOD_TAGS = ['great_taste', 'hot_food', 'fast_delivery', 'good_packaging', 'good_quantity', 'polite_driver'] as const;
export type RatingTag = (typeof BAD_TAGS)[number] | (typeof GOOD_TAGS)[number];
export const RATING_TAGS: readonly RatingTag[] = [...BAD_TAGS, ...GOOD_TAGS];

const TAG_LABELS: Record<RatingTag, Record<Locale, string>> = {
  missing_item: { ar: 'عنصر مفقود', en: 'Missing item' },
  wrong_order: { ar: 'طلب خاطئ', en: 'Wrong order' },
  not_hot: { ar: 'الطعام غير ساخن', en: 'Food not hot' },
  bad_taste: { ar: 'المذاق غير جيد', en: 'Taste not good' },
  small_quantity: { ar: 'الكمية غير كافية', en: 'Not enough' },
  bad_packaging: { ar: 'التغليف غير مناسب', en: 'Poor packaging' },
  great_taste: { ar: 'طعمه حلو', en: 'Great taste' },
  hot_food: { ar: 'سخن', en: 'Food was hot' },
  fast_delivery: { ar: 'في ميعاده', en: 'On time' },
  good_packaging: { ar: 'مغلف كويس', en: 'Great packaging' },
  good_quantity: { ar: 'الكمية كفاية', en: 'Good portion' },
  polite_driver: { ar: 'الطيار محترم', en: 'Polite rider' },
};
export const ratingTagLabel = (tag: RatingTag, locale: Locale = 'ar') => TAG_LABELS[tag][locale];

/** 1 to 3 stars asks what went wrong [Owner, 2026-11-25]. */
export const isBadRating = (stars: number) => stars <= 3;
export const ratingTags = (stars: number): readonly RatingTag[] => (isBadRating(stars) ? BAD_TAGS : GOOD_TAGS);

/** The word under the stars: 1 = "مخيبة للآمال" [Tawsilty]; 2 to 5 [Open]. */
const WORDS: Record<Locale, string[]> = {
  ar: ['مخيبة للآمال', 'سيئة', 'مقبولة', 'جيدة', 'ممتازة'],
  en: ['Disappointing', 'Bad', 'Okay', 'Good', 'Excellent'],
};
export const ratingWord = (stars: number, locale: Locale = 'ar') => WORDS[locale][stars - 1] ?? '';

export const RATING_TEXT_LIMIT = 500;

/** POST /v1/me/orders/:id/rating */
export interface RatingInput {
  stars: number;
  tags: RatingTag[];
  /** "أخبرنا المزيد", optional. */
  text: string;
}

/** What is wrong with a rating, or null: "reason" is the red "اختر سبب واحد على الأقل". */
export function ratingProblem(r: RatingInput): 'stars' | 'tags' | 'reason' | 'text' | null {
  if (!Number.isInteger(r.stars) || r.stars < 1 || r.stars > 5) return 'stars';
  const allowed = ratingTags(r.stars);
  if (new Set(r.tags).size !== r.tags.length || r.tags.some((t) => !allowed.includes(t))) return 'tags';
  if (isBadRating(r.stars) && r.tags.length === 0) return 'reason';
  if (r.text.length > RATING_TEXT_LIMIT) return 'text';
  return null;
}

/** A delivered order the app asks the customer to rate, once, when the app opens [Owner]. */
export interface RatePrompt {
  id: number;
  code: string;
  store: { name: string; logo: string | null };
}

export const TICKET_TYPES = ['complaint', 'suggestion'] as const;
export type TicketType = (typeof TICKET_TYPES)[number];
/** B2: a new ticket, taken by an admin (استلام), or closed. */
export const TICKET_STATUSES = ['open', 'taken', 'done'] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];
export const TICKET_TEXT_LIMIT = 1000;

export function ticketProblem(text: string): 'empty' | 'long' | null {
  if (!text.trim()) return 'empty';
  return text.length > TICKET_TEXT_LIMIT ? 'long' : null;
}

/** POST /v1/me/tickets: تقديم مقترح, تقديم شكوى (عامة or about a طلب سابق). */
export interface TicketInput {
  type: TicketType;
  /** A past order of the customer's (or the delivery man's), for a complaint about it. */
  orderId?: number;
  text: string;
  /** The order's problem items (L4 #13): ids of its lines; only with orderId. */
  lineIds?: number[];
  /** Up to TICKET_PHOTOS_MAX photo paths from POST /v1/me/uploads (L4 #13). */
  photos?: string[];
}

/** Photos a complaint may carry (L4 #13) [Derived]. */
export const TICKET_PHOTOS_MAX = 3;

/** A row of الشكاوى والاقتراحات: the admin reads it, calls or WhatsApps, and marks it done [Owner]. */
export interface AdminTicket {
  id: number;
  type: TicketType;
  status: TicketStatus;
  text: string;
  /** Who sent it: a customer, or a delivery man about one of his orders (§10). */
  customer: { id: number; name: string; phone: string; role: 'customer' | 'driver' };
  order: { id: number; code: string; store: string } | null;
  /** The problem items as "1 × بطاطس", kept as they were on the order (L4 #13). */
  items: string[];
  photos: string[];
  createdAt: string;
  doneAt: string | null;
  /** B2: when an admin took it, and who (or, for one closed before taking existed, who closed it). */
  takenAt: string | null;
  handler: { id: number; name: string } | null;
}

/** A rating as the dashboard lists it. */
export interface AdminRating {
  id: number;
  stars: number;
  tags: RatingTag[];
  text: string;
  customer: { id: number; name: string; phone: string };
  order: { id: number; code: string };
  store: { id: number; name: string };
  createdAt: string;
  /** S4: hidden from the store page by the admin; its stars still count. */
  hidden: boolean;
  /** S4: customers' reports on it, one each; their reasons, newest first. */
  reports: { count: number; reasons: ReviewReportReason[] };
  /** "رد وصّل": the admin's public reply under it; null until one is posted. */
  reply: string | null;
}

/**
 * "إبلاغ" on a review (store review S4, Apple 1.2): any signed-in customer may report a review once
 * (a second report changes the reason); the admin sees the reports and may hide it.
 */
export const REVIEW_REPORT_REASONS = ['abusive', 'personal', 'spam', 'fake', 'other'] as const;
export type ReviewReportReason = (typeof REVIEW_REPORT_REASONS)[number];

export const REVIEW_REPORT_LABELS: Record<ReviewReportReason, { ar: string; en: string }> = {
  abusive: { ar: 'فيه شتيمة أو إساءة', en: 'Abusive or insulting' },
  personal: { ar: 'فيه بيانات شخصية', en: 'Shares personal information' },
  spam: { ar: 'إعلان أو كلام ملوش علاقة', en: 'Advertising or off-topic' },
  fake: { ar: 'تقييم مش حقيقي', en: 'Not a genuine review' },
  other: { ar: 'سبب تاني', en: 'Something else' },
};

/** POST /v1/catalog/reviews/:id/report */
export interface ReviewReportInput {
  reason: ReviewReportReason;
}

/** PATCH /v1/admin/ratings/:id */
export interface RatingVisibilityInput {
  hidden: boolean;
}

/** GET /v1/admin/ratings?reported=true lists only the reported ones. */
export interface AdminRatingsQuery {
  reported?: boolean;
}

/** A review on the store page (L2 #5): only ratings with words are listed; every rating counts in the bars. */
export interface StoreReview {
  id: number;
  /** The customer's first name only; '' once the account is deleted. */
  name: string;
  stars: number;
  text: string;
  createdAt: string;
  /** "رد وصّل": the admin's answer, shown to everyone; null until one is posted. */
  reply: string | null;
}

/** GET /v1/catalog/stores/:id/reviews */
export interface StoreReviews {
  /** How many ratings gave 5, 4, 3, 2 and 1 stars. */
  bars: [number, number, number, number, number];
  reviews: StoreReview[];
  /** The `before` for the next page; null on the last one. */
  next: number | null;
}

export const STORE_REVIEWS_PAGE = 20;

/**
 * "رد وصّل": the admin's reply under a review, shown to everyone; 2 to 500 letters. Only the admin
 * replies; the store owner only reads its reviews [Owner, 2026-12-03].
 */
export const REVIEW_REPLY = { min: 2, max: RATING_TEXT_LIMIT } as const;

/** PUT /v1/admin/ratings/:id/reply: a new reply replaces the old one; DELETE removes it. */
export interface ReviewReplyInput {
  reply: string;
}

/** "تواصل معنا": "هاتف 1" and its number; the admin keeps the list [Owner]. */
export interface SupportPhone {
  label: string;
  phone: string;
}
