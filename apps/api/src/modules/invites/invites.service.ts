import { Injectable } from '@nestjs/common';
import {
  firstOrderInTime,
  INVITE_DEFAULTS,
  inviteExpiry,
  inviteGrants,
  type InviteOverview,
  inviteRewardFor,
  inviteRewardPoints,
  type InviteRewards,
  type InviteRules,
  inviteRulesOf,
  inviterAmount,
  type InviteSettings,
  type InviteStatus,
} from '@tawsela/shared';
import { and, desc, eq, gte, sql } from 'drizzle-orm';
import { type Db, InjectDb } from '../../core/db/db.module.js';
import type { Tx } from '../catalog/catalog.repository.js';
import { PointsService } from '../points/points.service.js';
import { users } from '../users/users.schema.js';
import { WalletService } from '../wallet/wallet.service.js';
import { type InviteRow, invites, inviteSettings, type InviteSettingsRow } from './invites.schema.js';

const ROW = 1;
const DAY = 24 * 60 * 60_000;
const cents = (n: number) => Math.round(n * 100) / 100;

const toSettings = (r: InviteSettingsRow): InviteSettings => ({
  reward: r.reward,
  rewardPerOrder: r.rewardPerOrder,
  rewardDays: r.rewardDays,
  friendReward: r.friendReward,
  friendDays: r.friendDays,
  firstOrderDays: r.firstOrderDays,
  monthlyCap: r.monthlyCap,
  expires: r.expires,
  timing: r.timing,
  rewardForm: r.rewardForm,
  rewardKind: r.rewardKind,
  rewardPercent: r.rewardPercent,
  friendMinOrder: r.friendMinOrder,
  rewardMinOrder: r.rewardMinOrder,
  texts: { ...INVITE_DEFAULTS.texts, ...r.texts },
});

/** The rules an invite kept at sign-up (item 18); fields a newer version added take the defaults. */
function keptRules(row: InviteRow, current: InviteRules): InviteRules {
  if (!row.rules) return current;
  const kept = { ...inviteRulesOf(INVITE_DEFAULTS), ...row.rules };
  return { ...kept, expires: Boolean(kept.expires) };
}

/** Midnight on the first of this month in Cairo (the monthly cap's month). */
function cairoMonthStart(now = new Date()): Date {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', timeZoneName: 'longOffset' }).formatToParts(now);
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  const offset = part('timeZoneName').replace('GMT', '') || '+00:00';
  return new Date(`${part('year')}-${part('month')}-01T00:00:00${offset}`);
}

/**
 * ادعُ أصدقاءك (contract §8.17, item 18): each invite keeps the admin's rules of its sign-up, which say
 * when the friend and the inviter are paid (at the sign-up or at the friend's first delivered order,
 * in time), how much (fixed or a percent of that order, within the month's cap), and whether the
 * inviter's reward is wallet money or points.
 */
@Injectable()
export class InvitesService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly wallet: WalletService,
    private readonly points: PointsService,
  ) {}

  async settings(tx: Db | Tx = this.db): Promise<InviteSettings> {
    const [row] = await tx.select().from(inviteSettings).where(eq(inviteSettings.id, ROW));
    // The migration inserts the row; a database without it gets the defaults back.
    if (!row) {
      await tx.insert(inviteSettings).values({ id: ROW }).onDuplicateKeyUpdate({ set: { id: ROW } });
      return this.settings(tx);
    }
    return toSettings(row);
  }

  async updateSettings(change: Partial<InviteSettings>): Promise<InviteSettings> {
    await this.settings();
    if (Object.keys(change).length) await this.db.update(inviteSettings).set(change).where(eq(inviteSettings.id, ROW));
    return this.settings();
  }

  /** The home and account cards' amounts (§8.2), and item 18's rules and texts for newer builds. */
  async rewards(): Promise<InviteRewards> {
    const s = await this.settings();
    return { reward: s.reward, friendReward: s.friendReward, timing: s.timing, rewardForm: s.rewardForm, rewardKind: s.rewardKind, rewardPercent: s.rewardPercent, texts: s.texts };
  }

  /** A friend signed up with a code: the invite keeps today's rules, and whoever they pay at sign-up is paid. */
  async onSignup(friendId: number, inviterId: number): Promise<void> {
    await this.db.transaction(async (tx) => {
      const rules = inviteRulesOf(await this.settings(tx));
      const [created] = await tx.insert(invites).values({ inviterId, friendId, rules }).$returningId();
      const [row] = await tx.select().from(invites).where(eq(invites.id, created!.id));
      const pays = inviteGrants(rules.timing, 'signup');
      const now = new Date();
      if (pays.friend) await this.payFriend(tx, row!, rules, now);
      if (pays.inviter) await this.payInviter(tx, row!, rules, null, now);
    });
  }

  /**
   * An order of this customer was delivered: if it is a friend's first and the friend's rules pay at
   * the first order, whoever they name is paid, as long as it came within the days (the inviter also
   * within the month's cap); otherwise the invite is missed.
   */
  async onDelivered(tx: Tx, customerId: number, itemsTotal: number): Promise<void> {
    const [invite] = await tx
      .select()
      .from(invites)
      .where(and(eq(invites.friendId, customerId), eq(invites.status, 'waiting')))
      .for('update');
    if (!invite) return;
    const rules = keptRules(invite, inviteRulesOf(await this.settings(tx)));
    const pays = inviteGrants(rules.timing, 'first_order');
    if (!pays.friend && !pays.inviter) return;
    const now = new Date();
    if (!firstOrderInTime(invite.createdAt, now, rules.firstOrderDays)) {
      await tx.update(invites).set({ status: 'missed' }).where(eq(invites.id, invite.id));
      return;
    }
    if (pays.friend) await this.payFriend(tx, invite, rules, now);
    if (pays.inviter) await this.payInviter(tx, invite, rules, itemsTotal, now);
  }

  /**
   * C2: the admin moved an order back from delivered. If it was the friend's only delivered order and
   * the rules paid at that order, the invite waits again and what it paid is taken back: the inviter's
   * money or points, and the friend's credit when both were paid then (refused once spent).
   */
  async undoDelivered(tx: Tx, customerId: number, otherDelivered: boolean): Promise<void> {
    if (otherDelivered) return;
    const [invite] = await tx.select().from(invites).where(eq(invites.friendId, customerId)).for('update');
    if (!invite || invite.status === 'waiting') return;
    const rules = keptRules(invite, inviteRulesOf(await this.settings(tx)));
    const paid = inviteGrants(rules.timing, 'first_order');
    if (!paid.friend && !paid.inviter) return;
    if (invite.status === 'rewarded' && paid.inviter) {
      if (invite.rewardPoints > 0) await this.points.revokeInviteReward(tx, invite.inviterId, invite.rewardPoints);
      else await this.wallet.revokeReward(tx, invite.inviterId, invite.id);
    }
    if (paid.friend) await this.wallet.revokeReward(tx, customerId, invite.id, 'welcome');
    await tx.update(invites).set({ status: 'waiting', reward: 0, rewardPoints: 0, rewardedAt: null }).where(eq(invites.id, invite.id));
  }

  /** ادعُ أصدقاءك: the code, the rules, what was earned and is left, and the friends who joined. */
  async mine(userId: number): Promise<InviteOverview> {
    await this.db.transaction((tx) => this.wallet.expire(tx, userId));
    const settings = await this.settings();
    const current = inviteRulesOf(settings);
    const [me] = await this.db.select({ code: users.inviteCode }).from(users).where(eq(users.id, userId));
    const rows = await this.db
      .select({ invite: invites, firstName: users.firstName })
      .from(invites)
      .innerJoin(users, eq(users.id, invites.friendId))
      .where(eq(invites.inviterId, userId))
      .orderBy(desc(invites.id))
      .limit(200);
    const [{ earned }] = (await this.db
      .select({ earned: sql<string>`coalesce(sum(${invites.reward}), 0)` })
      .from(invites)
      .where(eq(invites.inviterId, userId))) as [{ earned: string }];
    const available = (await this.wallet.inviteMoney(this.db, [userId])).get(userId) ?? 0;
    const now = Date.now();
    const statusOf = (invite: InviteRow): InviteStatus =>
      invite.status === 'waiting' && now - invite.createdAt.getTime() > keptRules(invite, current).firstOrderDays * DAY ? 'missed' : invite.status;
    return {
      code: me?.code ?? '',
      settings,
      earned: cents(Number(earned)),
      available,
      leftThisMonth: cents(Math.max(0, settings.monthlyCap - (await this.earnedThisMonth(this.db, userId)))),
      friends: rows.map(({ invite, firstName }) => ({
        name: firstName,
        joinedAt: invite.createdAt.toISOString(),
        status: statusOf(invite),
        reward: invite.reward,
        rewardPoints: invite.rewardPoints,
      })),
    };
  }

  /** The friend's credit: always wallet money, with its own expiry and least order. */
  private async payFriend(tx: Tx, invite: InviteRow, rules: InviteRules, now: Date): Promise<void> {
    await this.wallet.grant(tx, invite.friendId, {
      reason: 'invite_welcome',
      amount: rules.friendReward,
      inviteId: invite.id,
      perOrder: null,
      minOrder: rules.friendMinOrder,
      expiresAt: inviteExpiry(now, rules.friendDays, rules.expires),
    });
  }

  /**
   * The inviter's reward: fixed or the percent of the order's items, within the month's cap; then
   * wallet money (with its per-order limit, least order and expiry) or whole points. Nothing left of
   * the month (or less than a point) marks the invite missed.
   */
  private async payInviter(tx: Tx, invite: InviteRow, rules: InviteRules, itemsTotal: number | null, now: Date): Promise<void> {
    const amount = inviteRewardFor(inviterAmount(rules, itemsTotal), await this.earnedThisMonth(tx, invite.inviterId), rules.monthlyCap);
    const points = rules.rewardForm === 'points' ? inviteRewardPoints(amount, (await this.points.settings(tx)).pointValue) : 0;
    if (amount <= 0 || (rules.rewardForm === 'points' && points <= 0)) {
      await tx.update(invites).set({ status: 'missed' }).where(eq(invites.id, invite.id));
      return;
    }
    await tx.update(invites).set({ status: 'rewarded', reward: amount, rewardPoints: points, rewardedAt: now }).where(eq(invites.id, invite.id));
    if (rules.rewardForm === 'points') {
      const [friend] = await tx.select({ firstName: users.firstName }).from(users).where(eq(users.id, invite.friendId));
      await this.points.inviteReward(tx, invite.inviterId, points, `مكافأة دعوة ${friend?.firstName ?? ''}`.trim());
      return;
    }
    await this.wallet.grant(tx, invite.inviterId, {
      reason: 'invite_reward',
      amount,
      inviteId: invite.id,
      // 0: no per-order limit (the owner's image: the whole reward in one order).
      perOrder: rules.rewardPerOrder || null,
      minOrder: rules.rewardMinOrder,
      expiresAt: inviteExpiry(now, rules.rewardDays, rules.expires),
    });
  }

  private async earnedThisMonth(tx: Db | Tx, inviterId: number): Promise<number> {
    const [row] = (await tx
      .select({ sum: sql<string>`coalesce(sum(${invites.reward}), 0)` })
      .from(invites)
      .where(and(eq(invites.inviterId, inviterId), gte(invites.rewardedAt, cairoMonthStart())))) as [{ sum: string }];
    return cents(Number(row.sum));
  }
}
