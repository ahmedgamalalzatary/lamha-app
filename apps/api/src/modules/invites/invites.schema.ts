import { INVITE_REWARD_FORMS, INVITE_REWARD_KINDS, INVITE_TIMINGS, type InviteRules, type InviteTexts } from '@tawsela/shared';
import { boolean, datetime, decimal, index, int, json, mysqlEnum, mysqlTable, timestamp } from 'drizzle-orm/mysql-core';
import { users } from '../users/users.schema.js';

const id = (name: string) => int(name, { unsigned: true });
const money = (name: string) => decimal(name, { precision: 10, scale: 2, mode: 'number' });

/**
 * التسويق والعروض › مكافآت الدعوة (§8.17, §11 A17): one row (id 1) with Tawsilty's rules as the
 * defaults [Owner, 2026-11-26]. The migration inserts the row.
 */
export const inviteSettings = mysqlTable('invite_settings', {
  id: id('id').primaryKey(),
  reward: money('reward').notNull().default(300),
  rewardPerOrder: money('reward_per_order').notNull().default(30),
  rewardDays: id('reward_days').notNull().default(30),
  friendReward: money('friend_reward').notNull().default(25),
  friendDays: id('friend_days').notNull().default(30),
  firstOrderDays: id('first_order_days').notNull().default(30),
  monthlyCap: money('monthly_cap').notNull().default(1000),
  expires: boolean('expires').notNull().default(true),
  /** Item 18: when each side is paid, the inviter's form and amount, the least orders, the app texts. */
  timing: mysqlEnum('timing', INVITE_TIMINGS).notNull().default('friend_signup_inviter_first'),
  rewardForm: mysqlEnum('reward_form', INVITE_REWARD_FORMS).notNull().default('wallet'),
  rewardKind: mysqlEnum('reward_kind', INVITE_REWARD_KINDS).notNull().default('fixed'),
  rewardPercent: decimal('reward_percent', { precision: 5, scale: 2, mode: 'number' }).notNull().default(10),
  friendMinOrder: money('friend_min_order').notNull().default(0),
  rewardMinOrder: money('reward_min_order').notNull().default(0),
  /** Null: every text is the app's own. */
  texts: json('texts').$type<InviteTexts>(),
  updatedAt: timestamp('updated_at').notNull().defaultNow().onUpdateNow(),
});

export type InviteSettingsRow = typeof inviteSettings.$inferSelect;

/** A friend who signed up with a customer's code (one inviter per friend). */
export const invites = mysqlTable(
  'invites',
  {
    id: id('id').autoincrement().primaryKey(),
    inviterId: id('inviter_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    friendId: id('friend_id')
      .notNull()
      .unique()
      .references(() => users.id, { onDelete: 'cascade' }),
    status: mysqlEnum('status', ['waiting', 'rewarded', 'missed']).notNull().default('waiting'),
    reward: money('reward').notNull().default(0),
    /** The reward as points, when the rules gave points (item 18); 0 otherwise. */
    rewardPoints: id('reward_points').notNull().default(0),
    /** The settings at the friend's sign-up (item 18): a later change never touches this invite. */
    rules: json('rules').$type<InviteRules>(),
    rewardedAt: datetime('rewarded_at'),
    /** When the friend signed up. */
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (t) => [index('invites_inviter_idx').on(t.inviterId, t.id)],
);

export type InviteRow = typeof invites.$inferSelect;
