import { BadRequestException, HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  type AdminCoupon,
  cairoDay,
  cairoDayRange,
  campaignStatusOf,
  OUTREACH_LARGE,
  OUTREACH_SKIPS,
  type OutreachInput,
  type OutreachPreview,
  type OutreachSent,
  type OutreachSkip,
  type OutreachSkipped,
  outreachProblem,
  outreachSkip,
  outreachText,
} from '@tawsela/shared';
import { createHash } from 'node:crypto';
import { and, eq, gte, inArray, isNull, sql } from 'drizzle-orm';
import type { Jobs } from '@tawsela/jobs';
import { ApiException } from '../../common/api-exception.js';
import { type Db, InjectDb } from '../../core/db/db.module.js';
import { JOB_STORE } from '../jobs/jobs.tokens.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { pushTokens, couponCustomers, couponUses, users, outreachRecipients, outreachSends } from '@tawsela/db';
import { OffersService } from '../offers/offers.service.js';

/** Rows per insert, and ids per lookup. */
const CHUNK = 1000;

const chunks = <T>(list: T[]): T[][] => Array.from({ length: Math.ceil(list.length / CHUNK) }, (_, i) => list.slice(i * CHUNK, (i + 1) * CHUNK));

/** Everything a send needs, worked out the same way for the preview and the send. */
interface Plan {
  kind: 'message' | 'reminder';
  title: string;
  body: string;
  coupon: AdminCoupon | null;
  total: number;
  /** Who gets it, each with their own notice. */
  reached: { id: number; notice: { title: string; body: string } }[];
  skipped: OutreachSkipped[];
  key: string;
  duplicate: boolean;
}

const isDedupeClash = (err: unknown): boolean => {
  for (let e = err, depth = 0; e && typeof e === 'object' && depth < 3; e = (e as { cause?: unknown }).cause, depth++) {
    const { code, message } = e as { code?: unknown; message?: unknown };
    if (code === 'ER_DUP_ENTRY' && /outreach_sends_dedupe_key_unique/.test(String(message ?? ''))) return true;
  }
  return false;
};

/**
 * The unified send window (D13): a push and a الإشعارات entry to customers picked from a report, or
 * a coupon's reminder to its linked customers who have not used it. The preview and the send work out
 * the same plan; the send keeps it, then pushes after the answer.
 */
@Injectable()
export class OutreachService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly offers: OffersService,
    private readonly notifications: NotificationsService,
    @Inject(JOB_STORE) private readonly jobs: Jobs,
  ) {}

  async preview(input: OutreachInput): Promise<OutreachPreview> {
    const plan = await this.plan(input);
    const counts = Object.fromEntries(OUTREACH_SKIPS.map((r) => [r, plan.skipped.filter((s) => s.reason === r).length])) as Record<OutreachSkip, number>;
    return {
      total: plan.total,
      reach: plan.reached.length,
      counts,
      skipped: plan.skipped,
      large: plan.reached.length > OUTREACH_LARGE,
      duplicate: plan.duplicate,
      sample: plan.reached[0]?.notice ?? null,
    };
  }

  /** Sends it; the plan for the log too. */
  async send(adminId: number, input: OutreachInput): Promise<{ sent: OutreachSent; plan: Plan }> {
    // D1: a tap opens the store or its product, checked before anything is sent.
    const path = (await this.notifications.opens(input.storeId ?? null, input.productId ?? null))?.path ?? null;
    const plan = await this.plan(input);
    if (plan.duplicate) throw this.duplicate(plan.kind);
    if (!plan.reached.length) throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, 'OUTREACH_EMPTY', 'Nobody picked can get it');
    if (plan.reached.length > OUTREACH_LARGE && input.confirmed !== true) {
      throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, 'OUTREACH_CONFIRM', `Over ${OUTREACH_LARGE} customers: send again with confirmed`);
    }
    const ids = plan.reached.map((r) => r.id);
    let made: { id: number; linked: number; jobId: number | null };
    try {
      made = await this.db.transaction(async (tx) => {
        const [send] = await tx
          .insert(outreachSends)
          .values({
            kind: plan.kind,
            title: plan.title,
            body: plan.body,
            couponId: plan.coupon?.id ?? null,
            recipients: ids.length,
            skipped: plan.skipped.length,
            dedupeKey: plan.key,
            sentById: adminId,
          })
          .$returningId();
        for (const part of chunks(plan.reached)) {
          await tx.insert(outreachRecipients).values(part.map((r) => ({ sendId: send!.id, userId: r.id })));
        }
        // The notices and pushes are frozen into the job in the same transaction as the send row.
        const jobId = await this.jobs.enqueue(tx, {
          type: 'outreach',
          ref: { type: 'outreach_send', id: send!.id },
          payload: { sendId: send!.id, path },
          items: plan.reached.map((r) => ({ userId: r.id, title: r.notice.title, body: r.notice.body })),
          chunkSize: CHUNK,
        });
        let linked = 0;
        // A code for specific customers is linked to those who got it, so it works for them.
        if (plan.kind === 'message' && plan.coupon?.audience === 'listed') {
          for (const part of chunks(ids)) {
            const [res] = await tx
              .insert(couponCustomers)
              .ignore()
              .values(part.map((userId) => ({ couponId: plan.coupon!.id, userId })));
            linked += res.affectedRows;
          }
        }
        return { id: send!.id, linked, jobId };
      });
    } catch (err) {
      if (isDedupeClash(err)) throw this.duplicate(plan.kind);
      throw err;
    }
    return {
      sent: { id: made.id, sent: ids.length, skipped: plan.skipped.length, linked: made.linked, jobId: made.jobId, status: campaignStatusOf(made.jobId === null ? null : 'queued') },
      plan,
    };
  }

  private duplicate(kind: Plan['kind']): ApiException {
    return kind === 'reminder'
      ? new ApiException(HttpStatus.CONFLICT, 'REMINDER_TODAY', 'This coupon already had its reminder today')
      : new ApiException(HttpStatus.CONFLICT, 'OUTREACH_DUPLICATE', 'The same text went to the same customers today');
  }

  private async plan(input: OutreachInput): Promise<Plan> {
    const reminder = input.reminderOf !== undefined;
    if (reminder === (input.userIds !== undefined)) throw new BadRequestException('Send userIds or reminderOf, one of them');
    const title = input.title.trim();
    const body = input.body.trim();
    const couponId = reminder ? input.reminderOf! : (input.couponId ?? null);
    const coupon = couponId === null ? null : await this.offers.coupon(couponId);
    if (coupon && coupon.status !== 'active') throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, 'OUTREACH_COUPON', 'This coupon does not work now');
    const picked = reminder ? await this.unusedLinked(couponId!) : [...new Set(input.userIds)];
    const problem = outreachProblem({ title, body, recipients: picked.length });
    // A reminder for a coupon nobody is waiting on is not a bad request: the preview says 0.
    if (problem && !(reminder && problem === 'recipients' && picked.length === 0)) throw new BadRequestException(`Invalid ${problem}`);

    const now = new Date();
    const today = cairoDay(now);
    const people = new Map<number, { firstName: string; lastName: string; phone: string; deleted: boolean; disabled: boolean; offers: boolean; canPush: boolean }>();
    const sentToday = new Set<number>();
    const since = cairoDayRange(today, today).from;
    for (const part of chunks(picked)) {
      const rows = await this.db
        .select({
          id: users.id,
          firstName: users.firstName,
          lastName: users.lastName,
          phone: users.phone,
          deletedAt: users.deletedAt,
          disabledAt: users.disabledAt,
          enabled: users.notificationsEnabled,
          offers: users.offersOptIn,
          // Table names written out: inside the subquery a bare `id` would be the token's.
          hasToken: sql<boolean>`EXISTS (SELECT 1 FROM ${pushTokens} pt WHERE pt.user_id = ${users}.id)`.mapWith((v: unknown) => Number(v) === 1),
        })
        .from(users)
        .where(and(inArray(users.id, part), eq(users.role, 'customer')));
      for (const r of rows) {
        people.set(r.id, {
          firstName: r.firstName,
          lastName: r.lastName,
          phone: r.phone,
          deleted: r.deletedAt !== null,
          disabled: r.disabledAt !== null,
          offers: r.offers,
          canPush: r.enabled && r.hasToken,
        });
      }
      const sent = await this.db
        .selectDistinct({ id: outreachRecipients.userId })
        .from(outreachRecipients)
        .where(and(inArray(outreachRecipients.userId, part), gte(outreachRecipients.createdAt, since)));
      for (const s of sent) sentToday.add(s.id);
    }

    const reached: Plan['reached'] = [];
    const skipped: OutreachSkipped[] = [];
    const code = coupon?.code ?? null;
    for (const id of picked) {
      const p = people.get(id);
      const reason = p ? outreachSkip({ ...p, sentToday: sentToday.has(id) }) : 'deleted';
      if (reason) skipped.push({ id, name: p ? `${p.firstName} ${p.lastName}`.trim() : '', phone: p?.phone ?? '', reason });
      else reached.push({ id, notice: outreachText({ title, body }, { name: p!.firstName, code }) });
    }

    const key = createHash('sha256')
      .update(JSON.stringify(reminder ? ['reminder', today, couponId] : ['message', today, title, body, couponId, [...picked].sort((a, b) => a - b)]))
      .digest('hex');
    const [dup] = await this.db.select({ id: outreachSends.id }).from(outreachSends).where(eq(outreachSends.dedupeKey, key));
    return { kind: reminder ? 'reminder' : 'message', title, body, coupon, total: picked.length, reached, skipped, key, duplicate: !!dup };
  }

  /** A coupon's linked customers (accounts not deleted) with no use of it on an order that still stands. */
  private async unusedLinked(couponId: number): Promise<number[]> {
    const rows = await this.db
      .select({ id: couponCustomers.userId })
      .from(couponCustomers)
      .innerJoin(users, eq(users.id, couponCustomers.userId))
      .where(
        and(
          eq(couponCustomers.couponId, couponId),
          isNull(users.deletedAt),
          sql`NOT EXISTS (SELECT 1 FROM ${couponUses} cu WHERE cu.coupon_id = ${couponId} AND cu.user_id = ${couponCustomers}.user_id)`,
        ),
      )
      .orderBy(couponCustomers.userId);
    return rows.map((r) => r.id);
  }
}
