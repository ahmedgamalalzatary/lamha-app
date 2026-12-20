// الإعلانات المنبثقة (pop-up ads) [Owner, 2026-12-20, after Rabbito's]: an image over the customer's home when
// the app opens, with an X. The admin sets per pop-up what a tap opens, how often one phone sees it, its
// days, its daily hours (they may run past midnight: "5 PM to 3 AM"), its zones and an on/off switch.
import { cairoDay, isDayString } from './driver-money.js';

export const POPUP_TARGETS = ['none', 'store', 'product', 'link'] as const;
export type PopupTarget = (typeof POPUP_TARGETS)[number];

export const POPUP_TARGET_LABELS: Record<PopupTarget, string> = {
  none: 'ولا حاجة (صورة بس)',
  store: 'صفحة متجر',
  product: 'منتج',
  link: 'رابط',
};

export const POPUP_FREQUENCIES = ['once', 'daily', 'every_open'] as const;
export type PopupFrequency = (typeof POPUP_FREQUENCIES)[number];

export const POPUP_FREQUENCY_LABELS: Record<PopupFrequency, string> = {
  once: 'مرة واحدة بس لكل عميل',
  daily: 'مرة كل يوم',
  every_open: 'كل مرة يفتح التطبيق',
};

export const POPUP_TITLE_MAX = 80;
export const POPUP_URL_MAX = 500;

/** When and where a pop-up shows. Days are Cairo "YYYY-MM-DD", hours Cairo "HH:MM"; no zones: every zone. */
export interface PopupWhen {
  active: boolean;
  startsOn: string | null;
  endsOn: string | null;
  dailyFrom: string | null;
  dailyTo: string | null;
  zoneIds: number[];
}

/** POST /v1/admin/popups; PATCH sends any part. */
export interface PopupInput extends PopupWhen {
  /** The admin's own name for it; customers never see it. */
  title: string;
  image: string;
  target: PopupTarget;
  storeId: number | null;
  productId: number | null;
  url: string | null;
  frequency: PopupFrequency;
}

export interface AdminPopup extends PopupInput {
  id: number;
  storeName: string | null;
  productName: string | null;
  createdAt: string;
}

/** GET /v1/catalog/popups: what the app needs, newest first. */
export interface AppPopup {
  id: number;
  image: string;
  target: PopupTarget;
  /** A store's id, or a product's store. */
  storeId: number | null;
  productId: number | null;
  url: string | null;
  frequency: PopupFrequency;
}

const CAIRO_TIME = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;
const minutesOf = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const dayBefore = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

/**
 * Whether the pop-up shows at `now` to a customer in `zoneId` (none: no address or zone picked yet, who
 * sees only pop-ups for every zone). Hours past midnight belong to the evening they started: with 5 PM to
 * 3 AM, 2 AM on the 23rd is the 22nd's, so the 22nd's last day still runs then.
 */
export function popupLive(p: PopupWhen, now: Date, zoneId?: number): boolean {
  if (!p.active) return false;
  if (p.zoneIds.length && (zoneId === undefined || !p.zoneIds.includes(zoneId))) return false;
  let day = cairoDay(now);
  if (p.dailyFrom && p.dailyTo) {
    const at = minutesOf(CAIRO_TIME.format(now).replace(/^24/, '00'));
    const from = minutesOf(p.dailyFrom);
    const to = minutesOf(p.dailyTo);
    if (from < to) {
      if (at < from || at >= to) return false;
    } else {
      if (at < from && at >= to) return false;
      if (at < to) day = dayBefore(day);
    }
  }
  if (p.startsOn && day < p.startsOn) return false;
  if (p.endsOn && day > p.endsOn) return false;
  return true;
}

/** Whether this phone shows it now: `lastSeen` is the Cairo day it last showed here, null for never. */
export function popupDue(frequency: PopupFrequency, lastSeen: string | null, today: string): boolean {
  if (frequency === 'every_open') return true;
  if (frequency === 'once') return lastSeen === null;
  return lastSeen !== today;
}

/** What is wrong with a pop-up, or null: its tap's target, its days or its daily hours. */
export function popupProblem(p: PopupInput): 'target' | 'dates' | 'hours' | null {
  if (p.target === 'store' && !p.storeId) return 'target';
  if (p.target === 'product' && !p.productId) return 'target';
  if (p.target === 'link' && !(p.url && /^https:\/\/[^\s]+$/i.test(p.url) && p.url.length <= POPUP_URL_MAX)) return 'target';
  if ((p.startsOn && !isDayString(p.startsOn)) || (p.endsOn && !isDayString(p.endsOn))) return 'dates';
  if (p.startsOn && p.endsOn && p.startsOn > p.endsOn) return 'dates';
  if (!p.dailyFrom !== !p.dailyTo) return 'hours';
  if (p.dailyFrom && p.dailyTo && (!HHMM.test(p.dailyFrom) || !HHMM.test(p.dailyTo) || p.dailyFrom === p.dailyTo)) return 'hours';
  return null;
}

/** The dashboard's words for each problem. */
export const POPUP_PROBLEM_TEXT: Record<'target' | 'dates' | 'hours', string> = {
  target: 'اختار المتجر أو المنتج أو اكتب رابط يبدأ بـ https://',
  dates: 'تاريخ البداية لازم يكون قبل تاريخ النهاية',
  hours: 'اكتب وقت البداية ووقت النهاية الاتنين، ومينفعش يكونوا نفس الوقت',
};
