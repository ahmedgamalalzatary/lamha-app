import { allows, type PermissionHolder, type PermissionKey } from './permissions.js';

/**
 * The admin bell (A2, items 6 and 6.1): what the team should notice in the dashboard, with a ring.
 * Every new event goes through the API's AdminAlertsService.raise, never a notifier of its own.
 */
export const ADMIN_ALERT_KINDS = ['chat_message', 'driver_chat_message', 'ticket_new', 'order_new', 'order_problem'] as const;
export type AdminAlertKind = (typeof ADMIN_ALERT_KINDS)[number];

/** An account sees a kind only with the key that opens its page. */
export const ADMIN_ALERT_KEYS: Readonly<Record<AdminAlertKind, PermissionKey>> = {
  chat_message: 'chats.customers.read',
  /** B1: a driver's message in his live chat. */
  driver_chat_message: 'chats.drivers.read',
  ticket_new: 'tickets.read',
  order_new: 'orders.read',
  order_problem: 'orders.read',
};

/** The kinds this account may see, in catalog order. */
export const alertKindsFor = (holder: PermissionHolder): AdminAlertKind[] => ADMIN_ALERT_KINDS.filter((kind) => allows(holder, [ADMIN_ALERT_KEYS[kind]]));

export interface AdminAlert {
  id: number;
  kind: AdminAlertKind;
  title: string;
  body: string;
  /** The dashboard page it opens, if any. */
  link: string | null;
  read: boolean;
  at: string;
}

/** GET /admin/alerts: newest first; `next` is the `before` of the next page. */
export interface AdminAlertPage {
  alerts: AdminAlert[];
  /** Unread alerts this account can see. */
  unread: number;
  next: number | null;
}

/** The live event; `readBy` is the admin whose own action raised it (no ring for them). */
export interface AdminAlertPush {
  alert: AdminAlert;
  readBy: number | null;
}

export const ADMIN_ALERT_EVENT = 'admin:alert';
export const ADMIN_ALERT_PAGE = 50;
/** Alerts are deleted after this many days. */
export const ADMIN_ALERT_KEEP_DAYS = 30;

/** الإعدادات › التنبيهات: when an order counts as a problem. */
export interface AlertSettings {
  /** A store that has not accepted an order after this many minutes. */
  storeAcceptMinutes: number;
  /** A platform delivery with no delivery man this many minutes after it started preparing. */
  driverWaitMinutes: number;
}

export const DEFAULT_ALERT_SETTINGS: AlertSettings = { storeAcceptMinutes: 5, driverWaitMinutes: 10 };
export const ALERT_MINUTES = { min: 1, max: 240 } as const;

/** The first field that is not a whole number of minutes from 1 to 240, or null. */
export function alertSettingsProblem(change: Partial<AlertSettings>): keyof AlertSettings | null {
  for (const field of ['storeAcceptMinutes', 'driverWaitMinutes'] as const) {
    const value = change[field];
    if (value === undefined) continue;
    if (!Number.isInteger(value) || value < ALERT_MINUTES.min || value > ALERT_MINUTES.max) return field;
  }
  return null;
}
