import { DRIVER_ANSWERS, DRIVER_DOCUMENT_KINDS, type SpeedLevel, type WeekSchedule } from '@tawsela/shared';
import { datetime, decimal, index, int, json, mysqlEnum, mysqlTable, primaryKey, smallint, timestamp, varchar } from 'drizzle-orm/mysql-core';
import { degrees } from './addresses.schema.js';
import { orders } from './orders.schema.js';
import { users } from './users.schema.js';

const id = (name: string) => int(name, { unsigned: true });
const minutes = (name: string, value: number) => smallint(name, { unsigned: true }).notNull().default(value);
const money = (name: string) => decimal(name, { precision: 10, scale: 2, mode: 'number' });

/**
 * The drivers' rules (§10, §15.1 #5): one row (id 1) with the global week and the admin's numbers.
 * The migration inserts it with a week without shifts and these defaults.
 */
export const driverSettings = mysqlTable('driver_settings', {
  id: id('id').primaryKey(),
  schedule: json('schedule').$type<WeekSchedule>().notNull(),
  startEarlyMinutes: minutes('start_early_minutes', 30),
  startLateMinutes: minutes('start_late_minutes', 15),
  extendMinutes: minutes('extend_minutes', 60),
  extendMax: minutes('extend_max', 3),
  offerSeconds: minutes('offer_seconds', 60),
  skipWarn: minutes('skip_warn', 2),
  skipBlock: minutes('skip_block', 3),
  blockMinutes: minutes('block_minutes', 15),
  /** Speed points by minutes per km (§10); null is none yet. */
  speedLevels: json('speed_levels').$type<SpeedLevel[]>(),
  /** What a speed point is worth in ج.م. */
  pointValue: money('point_value').notNull().default(0),
  updatedAt: timestamp('updated_at').notNull().defaultNow().onUpdateNow(),
});

/** A delivery man's own state: his week (null follows the global one), skips in a row and a block. */
export const drivers = mysqlTable('drivers', {
  userId: id('user_id')
    .primaryKey()
    .references(() => users.id),
  schedule: json('schedule').$type<WeekSchedule>(),
  skipsInRow: smallint('skips_in_row', { unsigned: true }).notNull().default(0),
  blockedUntil: datetime('blocked_until'),
  /** His own delivery fee rule for his earnings (§8.7): all three or none. */
  baseFee: money('base_fee'),
  baseKm: money('base_km'),
  perKm: money('per_km'),
  /**
   * His last known spot, for the admins' map (live tracking, §10, §12): one value, overwritten, no
   * history. The live spot stays in memory; this is written after a quiet time, at a delivery's end,
   * at the shift's end, on shutdown and at most every 5 minutes while he moves. Null: never seen.
   */
  lastLat: degrees('last_lat'),
  lastLng: degrees('last_lng'),
  lastSeenAt: datetime('last_seen_at'),
});

/** A shift he worked: the scheduled times, moved by each extension; ended early when he ends it. */
export const shifts = mysqlTable(
  'shifts',
  {
    id: id('id').autoincrement().primaryKey(),
    driverId: id('driver_id')
      .notNull()
      .references(() => users.id),
    startsAt: datetime('starts_at').notNull(),
    endsAt: datetime('ends_at').notNull(),
    extensions: smallint('extensions', { unsigned: true }).notNull().default(0),
    startedAt: datetime('started_at').notNull(),
    /** The admin, when he started it for him after the window closed. */
    startedById: id('started_by_id').references(() => users.id),
    endedAt: datetime('ended_at'),
  },
  (t) => [index('shifts_driver_idx').on(t.driverId, t.startedAt)],
);

/** An offer he pressed "تخطي" on: he does not see it again. */
export const orderSkips = mysqlTable(
  'order_skips',
  {
    orderId: id('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    driverId: id('driver_id')
      .notNull()
      .references(() => users.id),
    at: timestamp('at').notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.orderId, t.driverId] })],
);

/**
 * What he answered an offer with, one row per order (owner, 2026-12-31): his acceptance rate counts them.
 * Ignoring becomes an accept when he takes it after all; an accept he gives back becomes a refusal. An
 * order the admin gave him has none.
 */
export const driverAnswers = mysqlTable(
  'driver_answers',
  {
    driverId: id('driver_id')
      .notNull()
      .references(() => users.id),
    orderId: id('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    answer: mysqlEnum('answer', DRIVER_ANSWERS).notNull(),
    at: timestamp('at').notNull().defaultNow().onUpdateNow(),
  },
  (t) => [primaryKey({ columns: [t.driverId, t.orderId] })],
);

/** "تم الصرف": speed points the admin paid him in cash, at that day's point value. */
/**
 * التصفير (D6): one settlement of a courier's account: what the app owed him, what he held, the
 * difference and who paid it. The orders, records and points it settled point back to it.
 */
export const driverSettlements = mysqlTable(
  'driver_settlements',
  {
    id: id('id').autoincrement().primaryKey(),
    driverId: id('driver_id')
      .notNull()
      .references(() => users.id),
    orders: int('orders', { unsigned: true }).notNull(),
    owedToHim: money('owed_to_him').notNull(),
    heHolds: money('he_holds').notNull(),
    difference: money('difference').notNull(),
    payer: mysqlEnum('payer', ['app', 'driver']),
    byId: id('by_id').references(() => users.id),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (t) => [index('driver_settlements_driver_idx').on(t.driverId, t.createdAt)],
);

export const driverPayouts = mysqlTable(
  'driver_payouts',
  {
    id: id('id').autoincrement().primaryKey(),
    driverId: id('driver_id')
      .notNull()
      .references(() => users.id),
    points: int('points', { unsigned: true }).notNull(),
    value: money('value').notNull(),
    /** D6: the التصفير that paid these points; null for a "تم الصرف" from before it. */
    settlementId: id('settlement_id').references(() => driverSettlements.id),
    byId: id('by_id').references(() => users.id),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (t) => [index('driver_payouts_driver_idx').on(t.driverId, t.createdAt)],
);

export type DriverSettingsRow = typeof driverSettings.$inferSelect;
export type DriverRow = typeof drivers.$inferSelect;
export type ShiftRow = typeof shifts.$inferSelect;

/**
 * مستندات المندوب (item 14): one private photo per kind (the ID card's two sides, the licence's two
 * sides), under /uploads/requests, opened only through a signed link. Admins only; deleted with him.
 */
export const driverDocuments = mysqlTable(
  'driver_documents',
  {
    driverId: id('driver_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: mysqlEnum('kind', DRIVER_DOCUMENT_KINDS).notNull(),
    path: varchar('path', { length: 255 }).notNull(),
    uploadedById: id('uploaded_by_id').references(() => users.id, { onDelete: 'set null' }),
    uploadedAt: timestamp('uploaded_at').notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.driverId, t.kind] })],
);
