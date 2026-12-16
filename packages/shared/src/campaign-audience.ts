// D1 (item 15): who a الإشعارات التفاعلية campaign goes to, and the page its tap opens. Every
// audience is filtered to live customers who turned on "العروض والخصومات".
import { isDayString } from './driver-money.js';

export const CAMPAIGN_AUDIENCE_KINDS = ['all', 'zone', 'picked', 'ordered_from_store', 'inactive', 'top'] as const;
export type CampaignAudienceKind = (typeof CAMPAIGN_AUDIENCE_KINDS)[number];

export const TOP_BY = ['orders', 'spent'] as const;
export type TopBy = (typeof TOP_BY)[number];

export type CampaignAudience =
  | { kind: 'all' }
  /** Customers with an address in the zone. */
  | { kind: 'zone'; zoneId: number }
  | { kind: 'picked'; userIds: number[] }
  /** Customers with a delivered order from the store. */
  | { kind: 'ordered_from_store'; storeId: number }
  /** Customers who ordered before (one delivered) but placed nothing in the last `days` days. */
  | { kind: 'inactive'; days: number }
  /** The top customers by delivered orders or by what they spent, between two Cairo days (both included). */
  | { kind: 'top'; by: TopBy; from: string; to: string; limit: number };

export const CAMPAIGN_LIMITS = { picked: 500, days: 365, top: 1000 } as const;

export type AudienceProblem = 'kind' | 'picked' | 'days' | 'top';

const whole = (n: number, max: number) => Number.isInteger(n) && n >= 1 && n <= max;

/** The first thing wrong with an audience, or null. */
export function audienceProblem(a: CampaignAudience): AudienceProblem | null {
  switch (a.kind) {
    case 'all':
      return null;
    case 'zone':
      return Number.isInteger(a.zoneId) && a.zoneId > 0 ? null : 'kind';
    case 'ordered_from_store':
      return Number.isInteger(a.storeId) && a.storeId > 0 ? null : 'kind';
    case 'picked':
      return a.userIds.length >= 1 && a.userIds.length <= CAMPAIGN_LIMITS.picked && new Set(a.userIds).size === a.userIds.length && a.userIds.every((id) => Number.isInteger(id) && id > 0)
        ? null
        : 'picked';
    case 'inactive':
      return whole(a.days, CAMPAIGN_LIMITS.days) ? null : 'days';
    case 'top':
      return TOP_BY.includes(a.by) && isDayString(a.from) && isDayString(a.to) && a.from <= a.to && whole(a.limit, CAMPAIGN_LIMITS.top) ? null : 'top';
    default:
      return 'kind';
  }
}

/** The page a tap opens: the store, or the product inside it (the app's existing deep links). */
export function campaignPath(storeId: number | null, productId: number | null): string | null {
  if (storeId === null) return null;
  return productId === null ? `/store/${storeId}` : `/store/${storeId}?product=${productId}`;
}

/** Who it went to, for the campaigns list. */
export function audienceLabel(a: CampaignAudience, names: { zone?: string; store?: string }): string {
  switch (a.kind) {
    case 'all':
      return 'كل العملاء';
    case 'zone':
      return `منطقة ${names.zone ?? ''}`.trim();
    case 'picked':
      return `${a.userIds.length} عملاء مختارين`;
    case 'ordered_from_store':
      return `طلبوا من ${names.store ?? ''}`.trim();
    case 'inactive':
      return `مطلبوش من ${a.days} يوم`;
    case 'top':
      return `أعلى ${a.limit} عميل في ${a.by === 'spent' ? 'الصرف' : 'عدد الطلبات'} (${a.from} – ${a.to})`;
  }
}

/** POST /v1/admin/campaigns/preview: how many customers it would reach now. */
export interface CampaignPreview {
  recipients: number;
}
