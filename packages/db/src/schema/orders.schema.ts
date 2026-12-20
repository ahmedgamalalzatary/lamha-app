import {
  CANCEL_PARTIES,
  type CancelReason,
  type DeliveryTier,
  CANCEL_NOTE_LIMIT,
  CART_MODES,
  CART_NOTE_LIMIT,
  COUPON,
  ORDER_STATUSES,
  PAID_BY,
  PAYOUT_OPTIONS,
  PHARMACY_REQUEST_KINDS,
  PHARMACY_REQUEST_TEXT_LIMIT,
  SEND_SIZES,
  SEND_TEXT_MAX,
  SEND_WHATS,
} from '@tawsela/shared';
import { char, datetime, decimal, index, int, json, mysqlEnum, mysqlTable, primaryKey, timestamp, uniqueIndex, varchar } from 'drizzle-orm/mysql-core';
import { addresses, degrees, zones } from './addresses.schema.js';
import { products, stores } from './catalog.schema.js';
import { users } from './users.schema.js';

const id = (name: string) => int(name, { unsigned: true });
const money = (name: string) => decimal(name, { precision: 10, scale: 2, mode: 'number' });

/**
 * A placed order (§8.7, §12). Every amount is fixed when it is placed: later price, fee or payment
 * option changes never touch it. Cash on delivery only for now (§15.1 #2).
 */
export const orders = mysqlTable(
  'orders',
  {
    id: id('id').autoincrement().primaryKey(),
    customerId: id('customer_id').notNull().references(() => users.id),
    storeId: id('store_id').notNull().references(() => stores.id),
    /** The tap of "تنفيذ الطلب" that placed it: the same request twice places one order. */
    requestId: char('request_id', { length: 36 }).notNull(),
    status: mysqlEnum('status', ORDER_STATUSES).notNull().default('pending_review'),
    mode: mysqlEnum('mode', CART_MODES).notNull(),
    /** The saved address it goes to (none for a pickup); the spot is the one confirmed on the map. */
    addressId: id('address_id').references(() => addresses.id, { onDelete: 'set null' }),
    /** The address as it read when placed, for the store and the delivery man. */
    addressText: varchar('address_text', { length: 600 }),
    phone: varchar('phone', { length: 20 }),
    lat: degrees('lat'),
    lng: degrees('lng'),
    /** The zone the admin moved it to, as it read then; '' is outside every zone. Null: never moved. */
    movedZone: varchar('moved_zone', { length: 120 }),
    distanceKm: decimal('distance_km', { precision: 7, scale: 3, mode: 'number' }),
    /** A later delivery today (§8.7); null is "سيصل خلال 30 دقيقة". */
    scheduledFor: datetime('scheduled_for'),
    note: varchar('note', { length: CART_NOTE_LIMIT }).notNull().default(''),
    /**
     * A pharmacy request (§8.11) instead of products: its photo and text. The items price is 0 until
     * the pharmacy accepts it with one (pricedAt).
     */
    requestKind: mysqlEnum('request_kind', PHARMACY_REQUEST_KINDS),
    requestImage: varchar('request_image', { length: 255 }),
    requestText: varchar('request_text', { length: PHARMACY_REQUEST_TEXT_LIMIT }),
    pricedAt: datetime('priced_at'),
    /**
     * "ابعت أي حاجة" (L7 #18): where the rider picks up and drops off, with the zones' names as they
     * read when placed, and what is sent. Null on every other order. The sender pays at pickup.
     */
    sendWhat: mysqlEnum('send_what', SEND_WHATS),
    sendSize: mysqlEnum('send_size', SEND_SIZES),
    sendFromZoneId: id('send_from_zone_id').references(() => zones.id),
    sendFromZone: varchar('send_from_zone', { length: 120 }),
    sendFromText: varchar('send_from_text', { length: SEND_TEXT_MAX }),
    sendToZoneId: id('send_to_zone_id').references(() => zones.id),
    sendToZone: varchar('send_to_zone', { length: 120 }),
    sendToText: varchar('send_to_text', { length: SEND_TEXT_MAX }),
    itemsTotal: money('items_total').notNull(),
    deliveryFee: money('delivery_fee').notNull(),
    /** A free delivery's waived fee (§8.4) and who pays it; 0 and null without one. */
    deliveryDiscount: money('delivery_discount').notNull().default(0),
    deliveryPaidBy: mysqlEnum('delivery_paid_by', PAID_BY),
    /** "وفر على طلبك" (§8.7): the code as it was, its discount and who pays it. */
    couponId: id('coupon_id'),
    couponCode: varchar('coupon_code', { length: COUPON.codeMaxLength }),
    couponDiscount: money('coupon_discount').notNull().default(0),
    couponPaidBy: mysqlEnum('coupon_paid_by', PAID_BY),
    /** Of the items' discounts, what the app pays: the store is paid its full prices (§8.10). */
    appProductSaving: money('app_product_saving').notNull().default(0),
    /** C2: the admin's discount on an edited order; the app pays it [Owner, 2026-12-16]. */
    adminDiscount: money('admin_discount').notNull().default(0),
    /** C1: the distance table's رسوم الخدمة, in the total; 0 off the table. */
    serviceFee: money('service_fee').notNull().default(0),
    /** C1: the table's row the order was priced by, as it was; null off the table. */
    tierSnapshot: json('tier_snapshot').$type<DeliveryTier>(),
    total: money('total').notNull(),
  /** "إكرامية الطيار" (L3 #8): cash on top of the total, all the rider's; never in the shares or points. */
  tip: money('tip').notNull().default(0),
  /**
   * What the driver took at the door when he said "another amount" (owner, 2026-12-20): more than the
   * cash due; the extra went to the customer's wallet. Null: the exact cash, or nothing asked.
   */
  cashCollected: money('cash_collected'),
    /**
     * Paid from the customer's wallet (§8.15); the rest is cash. On a delivery by the app's captains the
     * app owes it to the delivery man [Owner, 2026-11-26].
     */
    walletPaid: money('wallet_paid').notNull().default(0),
    /** Of walletPaid, what invite money paid (§8.17). */
    invitePaid: money('invite_paid').notNull().default(0),
    /** Points spent on it (§8.16) and what they paid; the app owes that cash like the wallet's. */
    pointsSpent: int('points_spent', { unsigned: true }).notNull().default(0),
    pointsPaid: money('points_paid').notNull().default(0),
    /** What it earns, fixed when placed and given once it is delivered. */
    pointsEarned: int('points_earned', { unsigned: true }).notNull().default(0),
    payoutOption: mysqlEnum('payout_option', PAYOUT_OPTIONS).notNull(),
    appPercent: decimal('app_percent', { precision: 5, scale: 2, mode: 'number' }).notNull(),
    appShare: money('app_share').notNull(),
    storeGets: money('store_gets').notNull(),
    storeFromDriver: money('store_from_driver').notNull(),
    /** The delivery man who took it (§10), or the one the admin assigned. */
    driverId: id('driver_id').references(() => users.id),
    /** When he took it (or the admin gave it to him), and what he earns on it, fixed then (§8.7, §10). */
    takenAt: datetime('taken_at'),
    driverFee: money('driver_fee'),
    /** Once delivered: his minutes per km and the speed points they earned. */
    minutesPerKm: decimal('minutes_per_km', { precision: 7, scale: 2, mode: 'number' }),
    driverPoints: int('driver_points', { unsigned: true }).notNull().default(0),
    /** D6: the courier's التصفير that settled this order (driver_settlements.id); null until then. */
    driverSettlementId: int('driver_settlement_id', { unsigned: true }),
    /** When he tapped وصلت للمتجر. */
    atStoreAt: datetime('at_store_at'),
    /**
     * D1: how a cancelled or rejected order ended: who is responsible, why (a CancelReason; null for
     * one stopped before reasons were kept, or rejected from an app built before D1), the note, the
     * status it had then, and when.
     */
    cancelParty: mysqlEnum('cancel_party', CANCEL_PARTIES),
    cancelReason: varchar('cancel_reason', { length: 40 }).$type<CancelReason>(),
    cancelNote: varchar('cancel_note', { length: CANCEL_NOTE_LIMIT }),
    cancelStage: mysqlEnum('cancel_stage', ORDER_STATUSES),
    cancelledAt: datetime('cancelled_at'),
    /** The customer closed the rating popup (✕): it is not shown again for this order (§8.8). */
    ratingSkippedAt: datetime('rating_skipped_at'),
    /** A2: when the admin bell said the store was late to accept it, and that it had no driver (each once). */
    storeLateAlertedAt: datetime('store_late_alerted_at'),
    noDriverAlertedAt: datetime('no_driver_alerted_at'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (t) => [
    index('orders_driver_idx').on(t.driverId, t.status),
    index('orders_driver_settlement_idx').on(t.driverId, t.driverSettlementId),
    uniqueIndex('orders_request_idx').on(t.customerId, t.requestId),
    index('orders_customer_idx').on(t.customerId, t.createdAt),
    index('orders_store_idx').on(t.storeId, t.createdAt),
    // The store's counts and status tabs read only this (load test F10).
    index('orders_store_status_idx').on(t.storeId, t.status),
    index('orders_status_idx').on(t.status, t.createdAt),
    index('orders_cancelled_idx').on(t.cancelledAt),
    // A report's period of orders (load test F6).
    index('orders_created_idx').on(t.createdAt),
  ],
);

/** A line as it was ordered: the product's name, choices and price at that moment. */
export const orderLines = mysqlTable(
  'order_lines',
  {
    id: id('id').autoincrement().primaryKey(),
    orderId: id('order_id').notNull().references(() => orders.id, { onDelete: 'cascade' }),
    productId: id('product_id').references(() => products.id, { onDelete: 'set null' }),
    name: varchar('name', { length: 120 }).notNull(),
    /** The chosen options' names ("ربع كيلو") and the struck-out ingredients ("بدون: بصل"). */
    options: json('options').$type<string[]>().notNull(),
    removedIngredients: json('removed_ingredients').$type<string[]>().notNull(),
    /** The same choices by id, for "اطلب تاني" (§8.8); null on lines placed before they were kept. */
    optionIds: json('option_ids').$type<number[]>(),
    removedIngredientIds: json('removed_ingredient_ids').$type<number[]>(),
    image: varchar('image', { length: 255 }),
    /** The customer's note for the store on this item (L2 #6). */
    note: varchar('note', { length: 120 }).notNull().default(''),
    unitPrice: money('unit_price').notNull(),
    quantity: int('quantity', { unsigned: true }).notNull(),
    /** D3: the app's percent on this line and its share, fixed when placed; null on lines placed before D3. */
    appPercent: decimal('app_percent', { precision: 5, scale: 2, mode: 'number' }),
    appShare: money('app_share'),
  },
  (t) => [index('order_lines_order_idx').on(t.orderId)],
);

/** The status history: one row per change, the first when the order is placed. */
export const orderEvents = mysqlTable(
  'order_events',
  {
    id: id('id').autoincrement().primaryKey(),
    orderId: id('order_id').notNull().references(() => orders.id, { onDelete: 'cascade' }),
    status: mysqlEnum('status', ORDER_STATUSES).notNull(),
    byUserId: id('by_user_id').references(() => users.id),
    at: timestamp('at').notNull().defaultNow(),
  },
  (t) => [
    index('order_events_order_idx').on(t.orderId),
    // Reports (load test F6): when an order reached a status, and the orders that reached one in a period.
    index('order_events_order_status_idx').on(t.orderId, t.status, t.at),
    index('order_events_status_at_idx').on(t.status, t.at, t.orderId),
  ],
);

/**
 * الإعدادات › أسعار ابعت أي حاجة (L7 #18): one price per pair of zones, the same both ways; zoneA is
 * the smaller id, and a zone with itself is the price inside it. A pair without a row cannot be sent.
 */
export const sendPrices = mysqlTable(
  'send_prices',
  {
    zoneA: id('zone_a').notNull().references(() => zones.id),
    zoneB: id('zone_b').notNull().references(() => zones.id),
    price: money('price').notNull(),
    updatedAt: timestamp('updated_at').notNull().defaultNow().onUpdateNow(),
  },
  (t) => [primaryKey({ columns: [t.zoneA, t.zoneB] })],
);

export type OrderRow = typeof orders.$inferSelect;
export type OrderLineRow = typeof orderLines.$inferSelect;
