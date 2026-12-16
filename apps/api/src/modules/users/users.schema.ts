import { APP_PLATFORMS, GENDERS, ROLES } from '@tawsela/shared';
import { boolean, datetime, decimal, index, int, mysqlEnum, mysqlTable, primaryKey, timestamp, varchar } from 'drizzle-orm/mysql-core';
import { stores } from '../catalog/catalog.schema.js';

/**
 * Every account: customers sign up themselves; partners, drivers and admins are created by an admin
 * (contract §2). The phone is the sign-in name. A deleted account keeps its row (orders will point
 * at it) but loses its phone, email, name and password.
 */
export const users = mysqlTable('users', {
  id: int('id', { unsigned: true }).autoincrement().primaryKey(),
  role: mysqlEnum('role', ROLES).notNull(),
  /** Local form "01xxxxxxxxx"; "deleted-<id>" once deleted, so the number can sign up again. */
  phone: varchar('phone', { length: 32 }).notNull().unique(),
  /** Required for customers (codes go by email, §8.1); staff may have none. */
  email: varchar('email', { length: 255 }).unique(),
  /** The real inbox behind the email (emailKey: Gmail without dots and +tags): one account per inbox (item 18). Not unique: older accounts may share one. */
  emailKey: varchar('email_key', { length: 255 }),
  /** The Google and Apple accounts that sign in to it (L8 #17): the providers' account ids. */
  googleSub: varchar('google_sub', { length: 255 }).unique(),
  appleSub: varchar('apple_sub', { length: 255 }).unique(),
  firstName: varchar('first_name', { length: 100 }).notNull(),
  lastName: varchar('last_name', { length: 100 }).notNull().default(''),
  passwordHash: varchar('password_hash', { length: 255 }).notNull(),
  gender: mysqlEnum('gender', GENDERS),
  region: varchar('region', { length: 100 }),
  /** The profile photo ("اختر صورة"), a path under /uploads/avatars. */
  avatar: varchar('avatar', { length: 255 }),
  locale: mysqlEnum('locale', ['ar', 'en']).notNull().default('ar'),
  /** "تفعيل الإشعار" (§8.14). */
  notificationsEnabled: boolean('notifications_enabled').notNull().default(true),
  /** "صوت الإشعار" (L5 #20): off, pushes go silent on the "silent" Android channel. */
  notificationSound: boolean('notification_sound').notNull().default(true),
  /** "العروض والخصومات" (S8 c, Apple 4.5.4): yes to marketing pushes; off until the customer turns it on. */
  offersOptIn: boolean('offers_opt_in').notNull().default(false),
  /** رصيد المحفظة (§8.15): the sum of wallet_transactions, never below 0. */
  walletBalance: decimal('wallet_balance', { precision: 10, scale: 2, mode: 'number' }).notNull().default(0),
  /** رصيد النقاط (§8.16): the sum of points_transactions, never below 0. */
  pointsBalance: int('points_balance', { unsigned: true }).notNull().default(0),
  inviteCode: varchar('invite_code', { length: 12 }).unique(),
  invitedById: int('invited_by_id', { unsigned: true }),
  /** Partners only: the store the account runs (contract §2). */
  storeId: int('store_id', { unsigned: true }).references(() => stores.id),
  disabledAt: datetime('disabled_at'),
  deletedAt: datetime('deleted_at'),
  /**
   * Goes up when every session must end (password reset, disable, deletion, a copied refresh
   * token). Tokens carry the version they were issued under and stop working once it moves on.
   */
  sessionVersion: int('session_version', { unsigned: true }).notNull().default(0),
  /** Admins only (A1): the owner account, which always has every permission and nobody can change from the dashboard. */
  isOwner: boolean('is_owner').notNull().default(false),
  /**
   * The app build and platform of the account's last signed-in call, and when (UTC), for the app
   * versions report (contract §14). Written at most once every 6 hours for the same build.
   */
  appBuild: int('app_build', { unsigned: true }),
  appPlatform: mysqlEnum('app_platform', APP_PLATFORMS),
  appSeenAt: datetime('app_seen_at'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow().onUpdateNow(),
}, (t) => [index('users_email_key_idx').on(t.emailKey)]);

export type UserRow = typeof users.$inferSelect;

/**
 * What each admin account may do (A1, item 19): one row per permission key (PERMISSION_KEYS in
 * @tawsela/shared). The owner needs none. A key the catalog no longer has is ignored.
 */
export const adminPermissions = mysqlTable(
  'admin_permissions',
  {
    userId: int('user_id', { unsigned: true })
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    key: varchar('key', { length: 64 }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.key] })],
);
export type NewUser = typeof users.$inferInsert;
