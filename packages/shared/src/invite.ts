// ادعُ أصدقاءك (contract §8.17): the rewards, their limits and expiry, and how the wallet spends them.
import type { Vertical } from './enums.js';

const cents = (n: number) => Math.round(n * 100) / 100;
const DAY = 24 * 60 * 60_000;

/**
 * متى يحصل كل طرف على مكافأته؟ (item 18): both at the friend's sign-up; the friend at sign-up and the
 * inviter after the friend's first delivered order (Tawsilty's, the default); or both after that order.
 */
export const INVITE_TIMINGS = ['both_signup', 'friend_signup_inviter_first', 'both_first'] as const;
export type InviteTiming = (typeof INVITE_TIMINGS)[number];

/** The inviter's reward as wallet money or as points (item 18); the friend's credit is always wallet money. */
export const INVITE_REWARD_FORMS = ['wallet', 'points'] as const;
export type InviteRewardForm = (typeof INVITE_REWARD_FORMS)[number];

/** The inviter's amount: fixed, or a percent of the friend's first order's items (item 18). */
export const INVITE_REWARD_KINDS = ['fixed', 'percent'] as const;
export type InviteRewardKind = (typeof INVITE_REWARD_KINDS)[number];

/**
 * The texts the app shows (item 18, النصوص التي تظهر في التطبيق): the card's title and line, and the
 * share message. Empty: the app's own text built from the numbers.
 */
export interface InviteTexts {
  title: string;
  subtitle: string;
  share: string;
}

export const INVITE_TEXT_LIMIT = 300;

/**
 * التسويق والعروض › مكافآت الدعوة (§11 A17). Tawsilty's rules as admin settings [Owner, 2026-11-26];
 * the monthly cap is in ج.م [Owner]; expiry is a switch [Owner].
 */
export interface InviteSettings {
  /** What the inviter earns once the friend's first order is delivered. */
  reward: number;
  /** The most of the reward one order may use. */
  rewardPerOrder: number;
  /** Days the reward stays usable. */
  rewardDays: number;
  /** What the friend gets on signing up. */
  friendReward: number;
  /** Days the friend's money stays usable. */
  friendDays: number;
  /** The friend's first order must be delivered within this many days of signing up. */
  firstOrderDays: number;
  /** The most one customer earns from invites in a calendar month, ج.م. */
  monthlyCap: number;
  /** Off: invite money never expires. */
  expires: boolean;
  /** When each side is paid (item 18). */
  timing: InviteTiming;
  /** The inviter's reward as wallet money or points (item 18). */
  rewardForm: InviteRewardForm;
  /** The inviter's amount: `reward`, or `rewardPercent` of the friend's first order's items (item 18). */
  rewardKind: InviteRewardKind;
  rewardPercent: number;
  /** The least items total an order needs to use the friend's credit; 0 for any (item 18). */
  friendMinOrder: number;
  /** The same for the inviter's reward. */
  rewardMinOrder: number;
  texts: InviteTexts;
}

/** What an invite keeps from the settings when the friend signs up: later changes never touch it (item 18). */
export type InviteRules = Omit<InviteSettings, 'texts'>;

export function inviteRulesOf(settings: InviteSettings): InviteRules {
  const { texts: _texts, ...rules } = settings;
  return rules;
}

export const INVITE_DEFAULTS: InviteSettings = {
  reward: 300,
  rewardPerOrder: 30,
  rewardDays: 30,
  friendReward: 25,
  friendDays: 30,
  firstOrderDays: 30,
  monthlyCap: 1000,
  expires: true,
  timing: 'friend_signup_inviter_first',
  rewardForm: 'wallet',
  rewardKind: 'fixed',
  rewardPercent: 10,
  friendMinOrder: 0,
  rewardMinOrder: 0,
  texts: { title: '', subtitle: '', share: '' },
};

/** Who is paid at the friend's sign-up, and who at the friend's first delivered order. */
export function inviteGrants(timing: InviteTiming, moment: 'signup' | 'first_order'): { friend: boolean; inviter: boolean } {
  if (timing === 'both_signup') return { friend: moment === 'signup', inviter: moment === 'signup' };
  if (timing === 'both_first') return { friend: moment === 'first_order', inviter: moment === 'first_order' };
  return { friend: moment === 'signup', inviter: moment === 'first_order' };
}

/** The inviter's amount before the month's cap: fixed, or the percent of the order's items (none without one). */
export function inviterAmount(rules: Pick<InviteRules, 'reward' | 'rewardKind' | 'rewardPercent'>, itemsTotal: number | null): number {
  if (rules.rewardKind === 'fixed') return rules.reward;
  return itemsTotal === null ? 0 : cents((itemsTotal * rules.rewardPercent) / 100);
}

/** A reward in ج.م as whole points at the point value (the cap stays in ج.م). */
export function inviteRewardPoints(amount: number, pointValue: number): number {
  if (!(pointValue > 0) || !(amount > 0)) return 0;
  return Math.floor(amount / pointValue + 1e-9);
}

/** Invite money pays only restaurant and market orders, never pharmacy or send-anything [Tawsilty]. */
export const INVITE_VERTICALS: readonly Vertical[] = ['restaurant', 'market'];

/** A piece of invite money still in the wallet. */
export interface InviteCredit {
  id: number;
  left: number;
  /** The most one order may use of it (the inviter's reward); null for none. */
  perOrder: number | null;
  expiresAt: string | null;
  /** The least items total an order needs to use it (item 18); null or 0 for any. */
  minOrder?: number | null;
}

export interface WalletPlan {
  paid: number;
  /** From the regular balance. */
  regular: number;
  /** From each piece of invite money. */
  credits: { id: number; amount: number }[];
}

/**
 * What "رصيد المحفظة" pays of an order: invite money first, the soonest to expire first, each piece
 * within its per-order limit, only on restaurant and market orders [Derived: it expires, the regular
 * balance does not] and only when the items reach its minimum order (item 18); then the regular
 * balance; never more than the total.
 */
export function walletPlan(regular: number, credits: InviteCredit[], vertical: Vertical, total: number, itemsTotal = Number.POSITIVE_INFINITY): WalletPlan {
  let left = total;
  const used: { id: number; amount: number }[] = [];
  if (INVITE_VERTICALS.includes(vertical)) {
    const order = [...credits].sort((a, b) => (a.expiresAt ?? '9999').localeCompare(b.expiresAt ?? '9999'));
    for (const c of order) {
      if (left <= 0) break;
      if ((c.minOrder ?? 0) > itemsTotal) continue;
      const amount = cents(Math.min(c.left, c.perOrder ?? Number.POSITIVE_INFINITY, left));
      if (amount <= 0) continue;
      used.push({ id: c.id, amount });
      left = cents(left - amount);
    }
  }
  const fromRegular = cents(Math.max(0, Math.min(regular, left)));
  const paid = cents(used.reduce((n, c) => n + c.amount, 0) + fromRegular);
  return { paid, regular: fromRegular, credits: used };
}

/** The reward the month still allows [Owner: the cap is in ج.م]. */
export function inviteRewardFor(reward: number, earnedThisMonth: number, monthlyCap: number): number {
  return cents(Math.max(0, Math.min(reward, monthlyCap - earnedThisMonth)));
}

/** Whether the friend's first order came within the days after signing up. */
export function firstOrderInTime(signedUpAt: Date, deliveredAt: Date, days: number): boolean {
  return deliveredAt.getTime() - signedUpAt.getTime() <= days * DAY;
}

/** When invite money given at `at` stops working, or null with expiry switched off. */
export function inviteExpiry(at: Date, days: number, expires: boolean): Date | null {
  return expires ? new Date(at.getTime() + days * DAY) : null;
}

/** The field that is wrong, or null. */
export function inviteSettingsProblem(s: InviteSettings): keyof InviteSettings | null {
  const money = (n: number) => Number.isFinite(n) && n >= 0 && n <= 100_000;
  const days = (n: number) => Number.isInteger(n) && n >= 1 && n <= 3650;
  if (!money(s.reward)) return 'reward';
  // A percent reward has no fixed amount for the per-order limit to stay under.
  if (!money(s.rewardPerOrder) || (s.rewardKind === 'fixed' && s.rewardPerOrder > s.reward)) return 'rewardPerOrder';
  if (!days(s.rewardDays)) return 'rewardDays';
  if (!money(s.friendReward)) return 'friendReward';
  if (!days(s.friendDays)) return 'friendDays';
  if (!days(s.firstOrderDays)) return 'firstOrderDays';
  if (!money(s.monthlyCap)) return 'monthlyCap';
  if (!INVITE_TIMINGS.includes(s.timing)) return 'timing';
  if (!INVITE_REWARD_FORMS.includes(s.rewardForm)) return 'rewardForm';
  if (!INVITE_REWARD_KINDS.includes(s.rewardKind)) return 'rewardKind';
  if (!(Number.isFinite(s.rewardPercent) && s.rewardPercent > 0 && s.rewardPercent <= 100)) return 'rewardPercent';
  // With both paid at sign-up there is no order yet to take a percent of.
  if (s.rewardKind === 'percent' && s.timing === 'both_signup') return 'rewardKind';
  if (!money(s.friendMinOrder)) return 'friendMinOrder';
  if (!money(s.rewardMinOrder)) return 'rewardMinOrder';
  const texts = s.texts as Partial<InviteTexts> | undefined;
  if (!texts || (['title', 'subtitle', 'share'] as const).some((k) => typeof texts[k] !== 'string' || texts[k].length > INVITE_TEXT_LIMIT)) return 'texts';
  return null;
}

/** A friend who signed up with the code: waiting for a first order, rewarded, or too late. */
export type InviteStatus = 'waiting' | 'rewarded' | 'missed';

export interface InvitedFriend {
  /** First name only [Derived: the friend's privacy]. */
  name: string;
  joinedAt: string;
  status: InviteStatus;
  /** What the inviter got for them (0 while waiting, or when the month's cap was reached), in ج.م. */
  reward: number;
  /** The same as points, when the reward was given as points (item 18); 0 otherwise. */
  rewardPoints: number;
}

/** GET /v1/me/invite: ادعُ أصدقاءك. */
export interface InviteOverview {
  code: string;
  settings: InviteSettings;
  /** ربحت: every reward earned. */
  earned: number;
  /** رصيدك المتاح: invite money still usable. */
  available: number;
  /** "متبقٍ لك <n> مكافآت هذا الشهر". */
  leftThisMonth: number;
  friends: InvitedFriend[];
}
