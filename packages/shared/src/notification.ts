// الإشعارات and push (contract §8.14, §9, §10, §11 الإشعارات التفاعلية). Push goes through Expo's
// HTTP API (§15.1 #7). Which events push [Owner, 2026-11-25]: the customer's order status, the
// store's new order, a delivery man's new offer, his order ready, and the skip warning and block.
import type { CampaignAudience } from './campaign-audience.js';
import type { JobStatus } from './jobs.js';
import type { CartMode } from './cart.js';
import type { OrderStatus } from './enums.js';
import { formatMoney, type Locale } from './format.js';
import { APPROVAL_MINUTES } from './pharmacy.js';

export const NOTICE_KINDS = [
  'order_accepted',
  'order_rejected',
  'order_ready',
  'order_on_way',
  'order_delivered',
  'order_picked_up',
  'new_order',
  'offer',
  'skip_warning',
  'skip_block',
  'driver_fine',
  'campaign',
  // L7 #19: a priced pharmacy request, its lapse, and the customer's answer to the pharmacy.
  'order_priced',
  'order_expired',
  'order_approved',
  'order_declined',
  // L12 #15: the team answered the customer's chat; a customer wrote to an idle chat (to admins).
  'support_reply',
  'support_message',
  // D1: an order cancelled by the admin or the customer, to the customer, the store and its courier.
  'order_cancelled',
  'order_cancelled_store',
  'order_cancelled_driver',
  // D5: a reward to a courier (his penalty is driver_fine), and a store's reward or penalty to its partners.
  'driver_reward',
  'store_reward',
  'store_penalty',
  // D6: the admin settled his account (التصفير).
  'driver_settled',
  // B4: the courier left with an order the store had not marked تم التجهيز.
  'order_out_store',
  // B3: a message from the other side of an order's chat (the customer or its driver).
  'order_chat',
  // C2: the admin gave an order to a captain (with a ring), and told the one who had it.
  'order_assigned',
  'order_moved',
  // C2: the admin edited an order: its customer and captain hear the new total, its store the new items.
  'order_edited',
  'order_edited_store',
  // The driver took more than the order's cash: the extra went to the customer's wallet (owner, 2026-12-20).
  'wallet_change',
] as const;
export type NoticeKind = (typeof NOTICE_KINDS)[number];

export interface Notice {
  kind: NoticeKind;
  title: string;
  body: string;
}

type Texts = Record<Exclude<NoticeKind, 'campaign'>, Record<Locale, { title: string; body: string }>>;

/** [Open] Tawsilty's notification wording is not captured. {code}, {store}, {count}, {time} are filled in. */
const TEXTS: Texts = {
  order_accepted: { ar: { title: 'تم قبول طلبك', body: 'طلبك #{code} قيد التجهيز الآن' }, en: { title: 'Your order was accepted', body: 'Order #{code} is being prepared' } },
  order_rejected: { ar: { title: 'تم رفض طلبك', body: 'نعتذر، لم يتمكن المتجر من قبول طلبك #{code}' }, en: { title: 'Your order was declined', body: 'Sorry, the store could not accept order #{code}' } },
  order_ready: { ar: { title: 'الطلب جاهز', body: 'الطلب #{code} جاهز للاستلام من المتجر' }, en: { title: 'Order ready', body: 'Order #{code} is ready at the store' } },
  order_on_way: { ar: { title: 'طلبك في الطريق', body: 'طلبك #{code} خرج للتوصيل' }, en: { title: 'Your order is on its way', body: 'Order #{code} is out for delivery' } },
  order_delivered: { ar: { title: 'تم توصيل طلبك', body: 'بالهنا والشفا! كيف كان طلبك #{code}؟' }, en: { title: 'Your order was delivered', body: 'Enjoy! How was order #{code}?' } },
  order_picked_up: { ar: { title: 'تم استلام طلبك', body: 'بالهنا والشفا! كيف كان طلبك #{code}؟' }, en: { title: 'Order picked up', body: 'Enjoy! How was order #{code}?' } },
  new_order: { ar: { title: 'طلب جديد', body: 'وصلك طلب جديد #{code}' }, en: { title: 'New order', body: 'You have a new order #{code}' } },
  offer: { ar: { title: 'طلب جديد متاح', body: 'طلب #{code} من {store} متاح الآن' }, en: { title: 'New order available', body: 'Order #{code} from {store} is available' } },
  skip_warning: { ar: { title: 'تنبيه', body: 'لم تقبل {count} طلبات متتالية. مرة أخرى ويتوقف استقبالك للطلبات مؤقتاً' }, en: { title: 'Warning', body: 'You turned down {count} orders in a row. One more pauses new orders for a while' } },
  skip_block: { ar: { title: 'تم إيقافك مؤقتاً', body: 'لن تصلك طلبات حتى {time}' }, en: { title: 'Paused', body: 'No offers until {time}' } },
  driver_fine: { ar: { title: 'خصم جديد', body: 'تم خصم {amount}: {reason}' }, en: { title: 'New deduction', body: '{amount} deducted: {reason}' } },
  // Filled by requestPricedNotice; kept here so every kind has words.
  order_priced: { ar: { title: 'الصيدلية سعّرت طلبك', body: 'طلبك #{code} مستني موافقتك' }, en: { title: 'The pharmacy priced your order', body: 'Order #{code} is waiting for your OK' } },
  order_expired: {
    ar: { title: 'اتلغى طلبك', body: 'عدّت 30 دقيقة من غير موافقة على سعر طلبك #{code}. تقدر تبعته لصيدلية تانية' },
    en: { title: 'Your order was cancelled', body: '30 minutes passed without approving the price of order #{code}. You can send it to another pharmacy' },
  },
  order_approved: { ar: { title: 'العميل وافق', body: 'العميل وافق على سعر الطلب #{code}، جهّزه' }, en: { title: 'The customer approved', body: 'The customer approved the price of order #{code}; prepare it' } },
  support_reply: { ar: { title: 'دعم وصّل', body: '{text}' }, en: { title: 'Wassal support', body: '{text}' } },
  support_message: { ar: { title: 'رسالة جديدة للدعم', body: '{name}: {text}' }, en: { title: 'New support message', body: '{name}: {text}' } },
  order_declined: { ar: { title: 'اتلغى الطلب', body: 'اتلغى الطلب #{code} من غير موافقة العميل على السعر' }, en: { title: 'Order cancelled', body: 'Order #{code} was cancelled without the customer approving the price' } },
  order_cancelled: {
    ar: { title: 'اتلغى طلبك', body: 'اتلغى طلبك #{code}. أي فلوس دفعتها من المحفظة أو بالنقاط رجعتلك' },
    en: { title: 'Your order was cancelled', body: 'Order #{code} was cancelled. Any wallet money or points you paid are back' },
  },
  order_cancelled_store: { ar: { title: 'اتلغى الطلب', body: 'اتلغى الطلب #{code}: {reason}' }, en: { title: 'Order cancelled', body: 'Order #{code} was cancelled: {reason}' } },
  order_cancelled_driver: {
    ar: { title: 'اتلغى الطلب', body: 'الطلب #{code} اتلغى، متكملش فيه' },
    en: { title: 'Order cancelled', body: 'Order #{code} was cancelled; do not carry on with it' },
  },
  driver_reward: { ar: { title: 'مكافأة جديدة', body: 'اتضافلك {amount}: {reason}' }, en: { title: 'New reward', body: '{amount} added: {reason}' } },
  store_reward: { ar: { title: 'مكافأة جديدة', body: 'اتضاف لحساب المتجر {amount}: {reason}' }, en: { title: 'New reward', body: "{amount} added to the store's account: {reason}" } },
  driver_settled: { ar: { title: 'تم التصفير', body: 'اتصفّى حسابك: {what}' }, en: { title: 'Account settled', body: 'Your account was settled: {what}' } },
  order_out_store: { ar: { title: 'المندوب خرج بالطلب', body: 'المندوب خرج بالطلب #{code} للتوصيل' }, en: { title: 'The courier left', body: 'The courier left with order #{code}' } },
  order_chat: { ar: { title: 'رسالة من {from}', body: 'طلب #{code}: {text}' }, en: { title: 'Message from {from}', body: 'Order #{code}: {text}' } },
  order_assigned: { ar: { title: 'طلب جديد ليك', body: 'الإدارة عيّنتلك الطلب #{code}' }, en: { title: 'A new order for you', body: 'The team gave you order #{code}' } },
  order_moved: { ar: { title: 'الطلب اتنقل لمندوب تاني', body: 'الطلب #{code} مبقاش معاك' }, en: { title: 'The order moved to another courier', body: 'Order #{code} is no longer yours' } },
  wallet_change: { ar: { title: 'باقي فلوسك في المحفظة', body: '{amount} باقي الطلب #{code} اتضافت لمحفظتك' }, en: { title: 'Your change is in your wallet', body: '{amount} change from order #{code} was added to your wallet' } },
  order_edited: { ar: { title: 'الطلب اتعدل', body: 'الطلب #{code} اتعدل، الإجمالي الجديد {total}' }, en: { title: 'The order was changed', body: 'Order #{code} was changed; the new total is {total}' } },
  order_edited_store: { ar: { title: 'الطلب اتعدل', body: 'أصناف الطلب #{code} اتغيرت، راجعها' }, en: { title: 'The order was changed', body: "Order #{code}'s items changed; check them" } },
  store_penalty: {
    ar: { title: 'مخالفة جديدة', body: 'اتخصم من حساب المتجر {amount}: {reason}' },
    en: { title: 'New penalty', body: "{amount} deducted from the store's account: {reason}" },
  },
};

export function notice(kind: Exclude<NoticeKind, 'campaign'>, locale: Locale, params: Record<string, string> = {}): Notice {
  const fill = (s: string) => s.replace(/\{(\w+)\}/g, (_, k: string) => params[k] ?? '');
  const t = TEXTS[kind][locale];
  return { kind, title: fill(t.title), body: fill(t.body) };
}

/** The customer's push for a new status, or null for the steps that send none. */
export function customerStatusNotice(status: OrderStatus, mode: CartMode, code: string, locale: Locale): Notice | null {
  const kind: Exclude<NoticeKind, 'campaign'> | null =
    status === 'preparing'
      ? 'order_accepted'
      : status === 'rejected'
        ? 'order_rejected'
        : status === 'out_for_delivery'
          ? 'order_on_way'
          : status === 'delivered'
            ? mode === 'pickup'
              ? 'order_picked_up'
              : 'order_delivered'
            : status === 'ready' && mode === 'pickup'
              ? 'order_ready'
              : null;
  if (!kind) return null;
  const n = notice(kind, locale, { code });
  // A pickup's "ready" speaks to the customer, not to a delivery man [Derived].
  return kind === 'order_ready' ? { ...n, title: locale === 'ar' ? 'طلبك جاهز للاستلام' : 'Your order is ready', body: locale === 'ar' ? `طلبك #${code} جاهز، تفضل باستلامه` : `Order #${code} is ready to pick up` } : n;
}

/**
 * A pharmacy priced a request (§8.11, L7 #19): the price, the total with the delivery, and the
 * 30 minutes the customer has to approve it [Open: Tawsilty's wording is not captured].
 */
export function requestPricedNotice(code: string, price: number, total: number, locale: Locale): Notice {
  const money = (n: number) => formatMoney(n, locale);
  return locale === 'ar'
    ? { kind: 'order_priced', title: 'الصيدلية سعّرت طلبك', body: `طلبك #${code} بـ ${money(price)}، والإجمالي مع التوصيل ${money(total)}. وافق عليه خلال ${APPROVAL_MINUTES} دقيقة` }
    : { kind: 'order_priced', title: 'The pharmacy priced your order', body: `Order #${code} is ${money(price)}; ${money(total)} with the delivery. Approve it within ${APPROVAL_MINUTES} minutes` };
}

export const isExpoPushToken = (token: string) => /^Expo(nent)?PushToken\[.+\]$/.test(token);

/**
 * The Android channels a phone made, which it names when it registers its token. A push names a
 * channel the phone has, or Android drops it: a phone that never named "silent" (an older build)
 * gets "default" even with the sound off. "orders" rings a store's new order with its own tone and a
 * long vibration; "ringing" does it with the long tone (NEW_ORDER_RING), on builds from 2026-12-21.
 */
export const PUSH_CHANNELS = ['default', 'silent', 'orders', 'ringing'] as const;
export type PushChannel = (typeof PUSH_CHANNELS)[number];

/** The new-order tone, bundled in the app (Android res/raw, iOS bundle); a push names it to play it. */
export const NEW_ORDER_SOUND = 'new_order.wav';
/** The same tone for 28 seconds (iOS plays 30 at most), so a push sent again every RING_AGAIN_SECONDS sounds nearly without a stop. */
export const NEW_ORDER_RING = 'new_order_ring.wav';
export const RING_AGAIN_SECONDS = 30;

/** POST /v1/me/push-tokens and DELETE /v1/me/push-tokens */
export interface PushTokenInput {
  token: string;
}

/** A row of الإشعارات. `path` is where tapping it goes in the app ("/order/12"). */
export interface AppNotification {
  id: number;
  kind: NoticeKind;
  title: string;
  body: string;
  path: string | null;
  read: boolean;
  createdAt: string;
}

export interface NotificationsPage {
  items: AppNotification[];
  unread: number;
}

export const CAMPAIGN_TITLE_LIMIT = 80;
export const CAMPAIGN_BODY_LIMIT = 300;

/** POST /v1/admin/campaigns: sent now, to every customer or those with an address in one zone [Owner]. */
export interface CampaignInput {
  title: string;
  body: string;
  /** Before D1: a zone, or null for everyone. Used when `audience` is not sent. */
  zoneId?: number | null;
  /** D1: who it goes to (always only customers with "العروض والخصومات" on). */
  audience?: CampaignAudience;
  /** D1: a tap opens this store, or this product of it. */
  storeId?: number | null;
  productId?: number | null;
}

/** A campaign or outreach send, as the background job's state shows it. */
export const CAMPAIGN_STATUSES = ['queued', 'sending', 'sent', 'failed'] as const;
export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number];

/** The job's state in words the dashboard uses; a send from before jobs (no job) is sent. */
export function campaignStatusOf(jobStatus: JobStatus | null): CampaignStatus {
  if (jobStatus === 'queued') return 'queued';
  if (jobStatus === 'running') return 'sending';
  if (jobStatus === 'failed') return 'failed';
  return 'sent';
}

export interface Campaign {
  id: number;
  title: string;
  body: string;
  zone: { id: number; name: string } | null;
  /** D1: who it went to, in words ("طلبوا من بيتزا"). */
  audience: string;
  /** D1: what a tap opens; null for nothing. */
  opens: { store: { id: number; name: string }; product: { id: number; name: string } | null } | null;
  recipients: number;
  /** The background job's state; a send with no job (before jobs, or 0 recipients) is sent. */
  status: CampaignStatus;
  /** Customers the job has done so far (recipients when there is no job). */
  delivered: number;
  sentBy: string;
  createdAt: string;
}
