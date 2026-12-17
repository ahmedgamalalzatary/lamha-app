// The unified send window (D13, docs/phases.md "Dashboard updates"): a push and a الإشعارات entry to
// customers picked from a report, or a whole report, with an optional coupon; and the coupon
// reminders, which go through the same window. [Derived] A customer is left out when deleted,
// disabled, unable to get a push (no phone registered or notifications off), or already sent one
// from this window today (Cairo); the same text to the same customers twice in a day is refused, a
// coupon gets one reminder a day, and over OUTREACH_LARGE customers needs one more confirmation.
import { CAMPAIGN_BODY_LIMIT, CAMPAIGN_TITLE_LIMIT, type CampaignStatus } from './notification.js';

/** Written in the title or the text, it becomes each customer's first name. */
export const NAME_TOKEN = '{الاسم}';

export const OUTREACH_TITLE_LIMIT = CAMPAIGN_TITLE_LIMIT;
export const OUTREACH_BODY_LIMIT = CAMPAIGN_BODY_LIMIT;
/** The longest a filled-in title and text get (the الإشعارات columns). */
export const OUTREACH_FILLED_TITLE_MAX = 120;
export const OUTREACH_TEXT_MAX = 400;
/** The most customers one send takes [Derived]. */
export const OUTREACH_MAX = 5000;
/** Over this many reached, the window asks once more before sending [Derived]. */
export const OUTREACH_LARGE = 500;

/** Why a picked customer is left out, in the order they are checked. */
export const OUTREACH_SKIPS = ['deleted', 'disabled', 'no_offers', 'no_push', 'sent_today'] as const;
export type OutreachSkip = (typeof OUTREACH_SKIPS)[number];

export const OUTREACH_SKIP_LABELS: Record<OutreachSkip, string> = {
  deleted: 'حسابه اتمسح',
  disabled: 'حسابه موقوف',
  no_offers: 'مش مشترك في العروض',
  no_push: 'مالوش إشعارات',
  sent_today: 'اتبعتله النهارده',
};

/** The coupon reminder's text; the admin may change it before sending. */
export const REMINDER_TEXT = { title: 'كود الخصم لسه مستنيك', body: `يا ${NAME_TOKEN}، لسه ما استخدمتش كود الخصم بتاعك. اطلب دلوقتي ووفّر!` };

/**
 * `offers`: the customer turned on "العروض والخصومات" (S8 c, Apple 4.5.4). Everything sent from this
 * window is marketing, so it goes only to those who did.
 */
export function outreachSkip(c: { deleted: boolean; disabled: boolean; offers: boolean; canPush: boolean; sentToday: boolean }): OutreachSkip | null {
  if (c.deleted) return 'deleted';
  if (c.disabled) return 'disabled';
  if (!c.offers) return 'no_offers';
  if (!c.canPush) return 'no_push';
  if (c.sentToday) return 'sent_today';
  return null;
}

/** The field to fix first, or null. */
export function outreachProblem(input: { title: string; body: string; recipients: number }): 'title' | 'body' | 'recipients' | null {
  const title = input.title.trim();
  const body = input.body.trim();
  if (!title || title.length > OUTREACH_TITLE_LIMIT) return 'title';
  if (!body || body.length > OUTREACH_BODY_LIMIT) return 'body';
  if (input.recipients < 1 || input.recipients > OUTREACH_MAX) return 'recipients';
  return null;
}

const fill = (text: string, name: string) => text.split(NAME_TOKEN).join(name);

/** One customer's notice: the name filled in, and the coupon's code on a line of its own. */
export function outreachText(text: { title: string; body: string }, to: { name: string; code: string | null }): { title: string; body: string } {
  const name = to.name.trim() || 'عميلنا';
  const codeLine = to.code ? `\nكود الخصم: ${to.code}` : '';
  const title = fill(text.title.trim(), name).slice(0, OUTREACH_FILLED_TITLE_MAX);
  const body = fill(text.body.trim(), name).slice(0, OUTREACH_TEXT_MAX - codeLine.length) + codeLine;
  return { title, body };
}

/** POST /v1/admin/outreach and /preview: picked customers (`userIds`) or a coupon's reminder (`reminderOf`). */
export interface OutreachInput {
  userIds?: number[];
  /** A coupon: its linked customers who have not used it, the code in the notice. */
  reminderOf?: number;
  title: string;
  body: string;
  /** A coupon to give: linked to the customers when it is for specific ones, its code in the notice. */
  couponId?: number | null;
  /** The second confirmation for over OUTREACH_LARGE customers. */
  confirmed?: boolean;
  /** D1: a tap opens this store, or this product of it. */
  storeId?: number | null;
  productId?: number | null;
}

export interface OutreachSkipped {
  id: number;
  name: string;
  phone: string;
  reason: OutreachSkip;
}

/** What the window shows before sending. */
export interface OutreachPreview {
  /** Customers picked. */
  total: number;
  /** Customers who will get it. */
  reach: number;
  counts: Record<OutreachSkip, number>;
  /** Who is left out and why (picked ids with no customer count as deleted). */
  skipped: OutreachSkipped[];
  /** Over OUTREACH_LARGE: send needs `confirmed`. */
  large: boolean;
  /** This send was already made today and would be refused. */
  duplicate: boolean;
  /** The first customer's notice, as they will see it. */
  sample: { title: string; body: string } | null;
}

export interface OutreachSent {
  id: number;
  sent: number;
  skipped: number;
  /** Customers newly linked to the coupon. */
  linked: number;
  /** The background job that sends the notices and pushes; null when nobody was reached. */
  jobId: number | null;
  /** The job's state in the dashboard's words. */
  status: CampaignStatus;
}

/** A coupon's last reminder, beside it on the coupons page. */
export interface CouponReminder {
  at: string;
  count: number;
}
