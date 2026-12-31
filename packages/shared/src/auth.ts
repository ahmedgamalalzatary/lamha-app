// Sign-up and sign-in rules and API shapes (contract §8.1), shared by the API and the apps.
import { AUTH } from './constants.js';
import type { Role } from './enums.js';
import type { Locale } from './format.js';
import type { PermissionKey } from './permissions.js';

/** 8 characters at least, any letters, numbers or symbols, no spaces (§8.1). */
export const isValidPassword = (password: string) =>
  password.length >= AUTH.passwordMinLength && !/\s/.test(password);

export const normalizeEmail = (email: string) => email.trim().toLowerCase();

const GMAIL_DOMAINS = new Set(['gmail.com', 'googlemail.com']);

/**
 * The real inbox behind an address (item 18's abuse guard): one account per inbox. Lower-case for
 * every provider; Gmail also ignores dots and anything after "+", and googlemail.com is gmail.com.
 * Migration 0066 fills users.email_key with the same rule in SQL: keep the two in step.
 */
export function emailKey(email: string): string {
  const e = normalizeEmail(email);
  const at = e.lastIndexOf('@');
  if (at < 0) return e;
  const local = e.slice(0, at);
  const domain = e.slice(at + 1);
  if (!GMAIL_DOMAINS.has(domain)) return e;
  return `${local.split('+')[0]!.replaceAll('.', '')}@gmail.com`;
}

export const isValidEmail = (email: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

/** "ahmed@gmail.com" → "a***d@gmail.com". */
export function maskEmail(email: string): string {
  const [name = '', domain = ''] = email.split('@');
  const last = name.length > 2 ? name.slice(-1) : '';
  return `${name.slice(0, 1)}***${last}@${domain}`;
}

export const GENDERS = ['male', 'female'] as const;
export type Gender = (typeof GENDERS)[number];

/**
 * Why a code is asked for: a new customer account, a forgotten password, or a customer moving the
 * account to a new number ('phone'; the code still goes to the account email), or to a new email
 * ('email'; the code goes to the new address, proving it is theirs).
 */
export type OtpPurpose = 'signup' | 'reset' | 'phone' | 'email';

/** The signed-in account, as /me returns it. */
export interface Me {
  id: number;
  role: Role;
  phone: string;
  email: string | null;
  firstName: string;
  lastName: string;
  gender: Gender | null;
  region: string | null;
  locale: Locale;
  /** The profile photo's path under /uploads, or null for the initials. */
  avatar: string | null;
  /** Customers only: the code friends type when they sign up. */
  inviteCode: string | null;
  /** "تفعيل الإشعار" (§8.14): off, no push reaches this account; الإشعارات still fills. */
  notificationsEnabled: boolean;
  /** "صوت الإشعار" (L5 #20): off, pushes arrive silent. */
  notificationSound: boolean;
  /**
   * "العروض والخصومات" (S8 c, Apple 4.5.4): the customer's own yes to marketing pushes (الإشعارات
   * التفاعلية, the send window, coupon reminders). Off until they turn it on.
   */
  offersEnabled: boolean;
  /** Admins only (A1): the owner account, which always has every permission. */
  isOwner?: boolean;
  /** Admins only (A1): what this account may see and do in the dashboard (every key for the owner). */
  permissions?: PermissionKey[];
}

export interface AuthResponse {
  user: Me;
  accessToken: string;
  refreshToken: string;
  /** Seconds until the access token expires. */
  expiresIn: number;
}

/** The phone step's answer: a registered phone goes on to the password, a new one to sign-up. */
export interface PhoneStatus {
  registered: boolean;
}

/** A code was emailed. */
export interface OtpSent {
  /** Where it went: the typed address on sign-up, masked on a password reset. */
  email: string;
  /** Seconds before another code can be asked for. */
  resendIn: number;
}

/** The code was right: the ticket finishes the sign-up or the password reset. */
export interface OtpVerified {
  ticket: string;
}

/** An account an admin manages (admins now; partners and drivers in their phases). */
export interface StaffAccount {
  id: number;
  role: Role;
  phone: string;
  firstName: string;
  lastName: string;
  disabled: boolean;
  /** ISO time. */
  createdAt: string;
  /** The signed-in admin's own account. */
  you: boolean;
  /** Admins only (A1): the owner account, which nobody can change from the dashboard. */
  owner: boolean;
}

/** A created account, or a reset, with the generated password. It is shown once and never stored in clear. */
export interface GeneratedPassword {
  password: string;
}

export interface CreatedAccount extends GeneratedPassword {
  account: StaffAccount;
}

/** Machine-readable reasons the API gives with an error, translated by the apps. */
export type ApiErrorCode =
  /** This app build is below the admin's minimum (L13): the app shows its update screen. */
  | 'UPGRADE_REQUIRED'
  | 'OWN_ACCOUNT'
  /** The owner account (A1) cannot be changed from the dashboard. */
  | 'OWNER_ACCOUNT'
  /** This staff account lacks the permission for this page or action (A1). */
  | 'NO_PERMISSION'
  /** Disabling this admin would leave no enabled admin. */
  | 'LAST_ADMIN'
  | 'ACCOUNT_NOT_FOUND'
  /** A store, category, product, cuisine or home tile that does not exist. */
  | 'NOT_FOUND'
  | 'CART_STORE_CLOSED'
  | 'ORDER_PRICE_REQUIRED'
  | 'PRESCRIPTION_CHECK'
  | 'TEXT_NOT_ALLOWED'
  | 'ORDER_APPROVAL_EXPIRED'
  | 'SEND_OFF'
  | 'SEND_NO_PRICE'
  | 'SOCIAL_TOKEN_INVALID'
  | 'SOCIAL_TAKEN'
  | 'CART_ITEM_UNAVAILABLE'
  | 'CART_PICKUP_UNAVAILABLE'
  | 'CART_MINIMUM_ORDER'
  | 'CART_QUANTITY_LIMIT'
  /** The cart changed since the checkout screen loaded (another device, or an edit). */
  | 'CHECKOUT_CART_CHANGED'
  /** The bill on the server differs from the one the customer saw; the app shows the new one. */
  | 'CHECKOUT_TOTAL_CHANGED'
  /** The delivery address is not the customer's, or is outside the store's zone. */
  | 'CHECKOUT_ADDRESS'
  /** The store has no location on the map, so a delivery cannot be priced. */
  | 'CHECKOUT_NO_STORE_LOCATION'
  /** The later-delivery slot is no longer offered. */
  | 'CHECKOUT_SLOT'
  | 'CHECKOUT_TIP'
  /** A retried "تنفيذ الطلب" changed the time or the address after the order already went. */
  | 'CHECKOUT_ALREADY_PLACED'
  /** The order already moved on (another partner, or a second tap): the store sees its status now. */
  | 'ORDER_STATUS'
  /** B3: the order's chat opens when a driver takes it and is read-only once it ends. */
  | 'ORDER_CHAT_CLOSED'
  /** C1: the distance table has a bad row (a gap, an overlap, a discount over the fee); the message names it. */
  | 'DELIVERY_TIERS'
  /** C2: an admin status change that cannot be undone, and a captain not on shift (ORDER_CONTROL_REFUSALS). */
  | 'POINTS_SPENT'
  | 'INVITE_REWARD_SPENT'
  | 'DRIVER_SETTLED'
  | 'WALLET_SPENT'
  | 'CASH_NOT_MORE'
  | 'CASH_TOO_MUCH'
  | 'CASH_NOT_ASKED'
  | 'CASH_EXTRA_SPENT'
  | 'COUPON_USED_UP'
  | 'DRIVER_OFF_SHIFT'
  /** D1: a campaign's product is not of its store. */
  | 'CAMPAIGN_PRODUCT'
  /** C2: an order edit refused (ORDER_EDIT_REFUSALS). */
  | 'ORDER_EDIT_CLOSED'
  | 'ORDER_EDIT_DISCOUNT'
  | 'ORDER_EDIT_LINES'
  | 'ORDER_EDIT_PRODUCT'
  | 'ORDER_EDIT_ADDRESS'
  /** A delivery man still on an order not yet delivered is not deleted: nobody else could finish it. */
  | 'DRIVER_HAS_ORDERS'
  /** The admin's deduction is more than the wallet holds (never below 0, §8.15). */
  | 'WALLET_BALANCE'
  /** The admin's deduction is more points than the customer has. */
  | 'POINTS_BALANCE'
  /** "وفر على طلبك" (§8.7): no such code now (unknown, switched off or out of its dates). */
  | 'COUPON_NOT_FOUND'
  /** The code is for another store. */
  | 'COUPON_STORE'
  /** مساعد وصّل (item 1): the AI is not set up or the admin turned the bot off. */
  | 'BOT_OFF'
  /** The customer asked today's limit of questions; `limit` carries it. */
  | 'BOT_DAILY_LIMIT'
  /** The chat sent is not right (BotTurnsProblem). */
  | 'BOT_MESSAGES'
  /** The AI did not answer in time or failed; the question is not counted. */
  | 'BOT_FAILED'
  /** وصّلها (item 3): the admin turned the game off. */
  | 'GAME_OFF'
  /** The route doesn't fill today's map (GamePathProblem). */
  | 'GAME_PATH'
  /** The map is not today's (Cairo): a day can only be solved on that day. */
  | 'GAME_DAY_OVER'
  /** Not enough stamps this week, or no order delivered when the bag needs one. */
  | 'GAME_BAG_LOCKED'
  /** This week's bag is already open. */
  | 'GAME_BAG_TAKEN'
  /** The items are below the code's minimum order. */
  | 'COUPON_MIN_ORDER'
  /** This customer used it as many times as it allows. */
  | 'COUPON_USED'
  /** Everyone together used it up. */
  | 'COUPON_GONE'
  /** The admin's new code matches another one, however it is typed. */
  | 'COUPON_CODE_TAKEN'
  /** D12: the code is for new customers (no delivered order yet) or for its linked customers only. */
  | 'COUPON_AUDIENCE'
  /** D12: more numbers pasted than one link takes (COUPON_PHONES_MAX). */
  | 'COUPON_PHONES_MAX'
  /** D13: the same text to the same customers was already sent today. */
  | 'OUTREACH_DUPLICATE'
  /** D13: over OUTREACH_LARGE customers; send again with `confirmed`. */
  | 'OUTREACH_CONFIRM'
  /** D13: nobody picked can get it. */
  | 'OUTREACH_EMPTY'
  /** D13: the coupon does not work now. */
  | 'OUTREACH_COUPON'
  /** D13: this coupon already had its reminder today. */
  | 'REMINDER_TODAY'
  /** Another delivery man took the offer first, or the admin assigned it. */
  | 'OFFER_TAKEN'
  /** "بدء نوبة العمل" outside its window (30 min before to 15 min after), or no shift to start. */
  | 'SHIFT_NOT_OPEN'
  /** Offers and extensions need a shift running now. */
  | 'NOT_ON_SHIFT'
  /** Blocked for skipping; offers return when the block ends. */
  | 'DRIVER_BLOCKED'
  /** No extensions left this shift. */
  | 'EXTEND_LIMIT'
  /** The order already has the customer's rating (one per order). */
  | 'ALREADY_RATED'
  /** A category that still holds products or sub-categories cannot be deleted. */
  | 'CATEGORY_NOT_EMPTY'
  /** A product's category, or a sub-category's main category, belongs to another store. */
  | 'CATEGORY_OTHER_STORE'
  /** Sub-categories are one level deep (§8.4). */
  | 'CATEGORY_DEPTH'
  /** An option group asks for more choices than it has rows (§8.5). */
  | 'OPTION_GROUP'
  /** Item 16: an uploaded store file has problems (listed by sheet and row in `problems`); nothing was saved. */
  | 'STORE_FILE_INVALID'
  /** Item 16: the store changed after the file's preview; preview it again. */
  | 'STORE_FILE_CHANGED'
  /** Item 16: another file is being saved to the store now. */
  | 'STORE_IMPORT_RUNNING'
  /** A partner account with no store (contract §2). */
  | 'NO_STORE'
  /** D1: a cancel or reject reason not on its list, or "غير ذلك" without what it was. */
  | 'CANCEL_REASON'
  /** D0: a report's days are not real, run backwards, pass today or cover more than a year. */
  | 'REPORT_PERIOD'
  /** A pop-up whose tap target, days or daily hours do not fit together (popupProblem). */
  | 'POPUP_INVALID'
  /** A pop-up's store or product is not there. */
  | 'POPUP_TARGET'
  /** B2: another admin took the ticket, or it is closed. */
  | 'TICKET_TAKEN'
  /** B2: a ticket is closed only after an admin took it. */
  | 'TICKET_NOT_TAKEN'
  /** D5: a record names no courier or supplier, or one the regulation is not for. */
  | 'RECORD_WHO'
  /** D5: a suspended regulation is not used for a new record. */
  | 'REGULATION_SUSPENDED'
  /** D5: a regulation with records keeps its kind and who it is for. */
  | 'REGULATION_USED'
  /** D6: the courier's balance changed after the admin looked: look again before التصفير. */
  | 'SETTLEMENT_CHANGED'
  /** D6: nothing to settle: no orders, records or points since the last تصفير. */
  | 'NOTHING_TO_SETTLE'
  /** D6: a courier's reward or penalty already settled by التصفير stays as it was. */
  | 'RECORD_SETTLED'
  /** D7: an expense category with expenses is not deleted. */
  | 'EXPENSE_CATEGORY_USED'
  /** D7: another expense category has this name. */
  | 'EXPENSE_CATEGORY_TAKEN'
  /** The delivery man has no speed points to pay out (§10). */
  | 'NO_POINTS'
  /** He has fewer speed points than the admin confirmed paying out: the balance changed (§10). */
  | 'POINTS_CHANGED'
  /** The upload is not an image the server can read. */
  | 'IMAGE_INVALID'
  /** A home tile must open exactly one vertical or one store. */
  | 'TILE_TARGET'
  /** An order the admin gave him: only the admin takes it back. */
  | 'ORDER_ASSIGNED'
  /** A home tile's picked stores must all be of the type it opens. */
  | 'TILE_STORES'
  /** H2: a home layout must list every block exactly once (someone added or deleted one meanwhile). */
  | 'LAYOUT_BLOCKS'
  /** The address's spot is in no delivery zone (§8.9). */
  | 'OUT_OF_ZONE'
  /** A zone outline with repeated corners, no area or crossing edges (shared `zoneShapeError`). */
  | 'ZONE_SHAPE'
  /** Two writes clashed at the same moment (a row deleted meanwhile, a deadlock): try again. */
  | 'CONFLICT'
  | 'PHONE_TAKEN'
  | 'EMAIL_TAKEN'
  | 'PHONE_NOT_FOUND'
  | 'STAFF_RESET_BY_ADMIN'
  | 'OTP_TOO_SOON'
  | 'OTP_WRONG'
  | 'OTP_EXPIRED'
  | 'OTP_LOCKED'
  | 'TICKET_INVALID'
  | 'INVITE_CODE_INVALID'
  | 'BAD_CREDENTIALS'
  | 'ACCOUNT_DISABLED'
  | 'SESSION_EXPIRED'
  | 'WRONG_PASSWORD';
