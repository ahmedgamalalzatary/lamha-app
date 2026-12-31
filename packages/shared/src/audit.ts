// سجل التغييرات (review F70): who changed accounts, stores and zones, and when. Shared by the API and
// the dashboard. Passwords are never written to it.

export const AUDIT_ACTIONS = [
  'admin.create',
  'admin.password',
  'admin.disable',
  'admin.enable',
  /** A1: a staff account's permissions changed (details: the keys before and after). */
  'admin.permissions',
  'partner.create',
  'partner.password',
  'partner.disable',
  'partner.enable',
  'store.create',
  'store.update',
  'store.import',
  'store.copy',
  'zone.create',
  'zone.update',
  'settings.delivery',
  'settings.delivery_tiers',
  'settings.delivery_tiers_stores',
  'order.status',
  'order.edit',
  'settings.alerts',
  'driver.create',
  'driver.password',
  'driver.disable',
  'driver.enable',
  'driver.schedule',
  'driver.shift',
  'driver.fee',
  'driver.document.upload',
  'driver.document.delete',
  'driver.fine',
  'driver.fine.delete',
  'driver.payout',
  'order.assign',
  'settings.drivers',
  'ticket.done',
  /** B2: an admin took a complaint or suggestion. */
  'ticket.take',
  /** B2: the tickets report's bands of minutes. */
  'settings.ticket_bands',
  'settings.support',
  'campaign.send',
  /** An admin banned a customer, or let them back in (owner, 2026-12-31). */
  'customer.disable',
  'customer.enable',
  'customer.wallet',
  'customer.points',
  'settings.points',
  'settings.invites',
  'coupon.create',
  'coupon.update',
  'coupon.delete',
  'coupon.link',
  'coupon.unlink',
  'banner.create',
  'banner.update',
  'banner.delete',
  'popup.create',
  'popup.update',
  'popup.delete',
  'product.discount',
  'settings.send_price',
  /** A partner changed a product's price from the app or /partner (L10 #24). */
  'product.price',
  /** أسئلة بتتكرر added, changed, hidden or deleted (L12 #15). */
  'settings.faq',
  /** الرد التلقائي of the support chat changed (owner 2026-12-22). */
  'settings.chat_auto_reply',
  /** D1: the admin cancelled an order from الطلبات. */
  'order.cancel',
  /** D3: the admin set or cleared حق التطبيق on a product or a category. */
  'product.commission',
  'category.commission',
  /** D5: اللوائح, and the rewards and penalties on couriers and suppliers. */
  'regulation.create',
  'regulation.update',
  'record.create',
  'record.update',
  'record.delete',
  /** D6: التصفير of a courier's account. */
  'driver.settle',
  /** D7: المصاريف and their categories. */
  'expense.create',
  'expense.update',
  'expense.delete',
  'expense_category.create',
  'expense_category.update',
  'expense_category.delete',
  /** D13: the send window, and a coupon's reminder through it. */
  'outreach.send',
  'coupon.remind',
  /** S4: a store review hidden from the store page, or shown again. */
  'rating.hide',
  'rating.show',
  /** The admin's public reply under a review ("رد وصّل"), posted, changed or removed. */
  'rating.reply',
  /** S8 b: an admin deleted a delivery man's or a partner's account. */
  'driver.delete',
  'partner.delete',
  /** E2: مساعد وصّل turned on or off, or its daily questions changed. */
  'settings.bot',
  /** وصّلها: turned on or off, or its stamps or prizes changed. */
  'settings.game',
] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export type AuditTargetType =
  | 'account'
  | 'store'
  | 'zone'
  | 'settings'
  | 'order'
  | 'ticket'
  | 'campaign'
  | 'coupon'
  | 'banner'
  | 'popup'
  | 'product'
  | 'category'
  | 'regulation'
  | 'record'
  | 'expense'
  | 'expense_category'
  | 'rating';

export interface AuditEntry {
  id: number;
  /** ISO time. */
  at: string;
  /** The admin who made the change, by the name they had then. */
  actor: { id: number; name: string };
  action: AuditAction;
  /** What changed, by the name it had then. */
  target: { type: AuditTargetType; id: number; name: string };
  /** The changed fields and their new values (a zone's outline as its corner count). */
  details: Record<string, unknown>;
}

/** One page, newest first; `next` asks for the older ones (`before`), null at the start of the log. */
export interface AuditPage {
  entries: AuditEntry[];
  next: number | null;
}

export const AUDIT_PAGE_SIZE = 50;
