import { BadRequestException, HttpStatus, Injectable } from '@nestjs/common';
import {
  formatMoney,
  notice,
  type RecordAudience,
  type RecordInput,
  type RecordKind,
  recordProblem,
  type RecordsPage,
  type RecordTotals,
  type Regulation,
  type RegulationInput,
  regulationProblem,
  type RegulationsPage,
  type RewardRecord,
} from '@tawsela/shared';
import { and, count, desc, eq, isNull, max, type SQL, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/mysql-core';
import { ApiException } from '../../common/api-exception.js';
import { type Db, InjectDb } from '../../core/db/db.module.js';
import { stores } from '../catalog/catalog.schema.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { orders } from '../orders/orders.schema.js';
import { inPeriod, reportPeriod } from '../reports/report-period.js';
import { tickets } from '../support/support.schema.js';
import { users } from '../users/users.schema.js';
import { regulations, rewardRecords } from './regulations.schema.js';

const cents = (n: unknown) => Math.round(Number(n ?? 0) * 100) / 100;
const codeOf = (id: number) => String(100000 + id);
const LIST_LIMIT = 500;
const TOP = 5;

const couriers = alias(users, 'record_couriers');
const admins = alias(users, 'record_admins');
const notFound = (what: string) => new ApiException(HttpStatus.NOT_FOUND, 'NOT_FOUND', `No ${what} has this id`);
const wrongWho = () => new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, 'RECORD_WHO', 'Name the courier or the store the regulation is for');
/** `%text%` for LIKE, its own % and _ taken literally. */
const like = (text: string) => `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
const fullName = (first: string | null, last: string | null) => `${first ?? ''} ${last ?? ''}`.trim();

export interface RecordsFilter {
  from?: string;
  to?: string;
  q?: string;
  kind?: RecordKind;
  audience?: RecordAudience;
}

/**
 * اللوائح and المكافآت والمخالفات (D5). A record copies its regulation's kind and audience when added;
 * a courier's changes فواتيري (DriverMoneyService), a supplier's its statement (RevenueReportService).
 */
@Injectable()
export class RegulationsService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly notices: NotificationsService,
  ) {}

  // اللوائح.

  async regulations(): Promise<RegulationsPage> {
    const rows = await this.db
      .select({ r: regulations, uses: count(rewardRecords.id), lastUsedAt: max(rewardRecords.createdAt) })
      .from(regulations)
      .leftJoin(rewardRecords, eq(rewardRecords.regulationId, regulations.id))
      .groupBy(regulations.id)
      .orderBy(regulations.id);
    const list = rows.map(({ r, uses, lastUsedAt }) => this.regulationOf(r, uses, lastUsedAt));
    const most = [...list].sort((a, b) => b.uses - a.uses || a.id - b.id)[0];
    return {
      regulations: list,
      cards: {
        activePenalties: list.filter((r) => r.active && r.kind === 'penalty').length,
        activeRewards: list.filter((r) => r.active && r.kind === 'reward').length,
        suspended: list.filter((r) => !r.active).length,
        neverUsed: list.filter((r) => r.uses === 0).length,
        mostUsed: most && most.uses > 0 ? { id: most.id, name: most.name, uses: most.uses } : null,
      },
    };
  }

  async addRegulation(input: RegulationInput): Promise<Regulation> {
    const value = this.checkRegulation(input);
    const [made] = await this.db.insert(regulations).values({ ...value, active: input.active ?? true }).$returningId();
    return this.regulation(made!.id);
  }

  /** A regulation with records keeps its kind and audience (409 REGULATION_USED): they set its records' money. */
  async updateRegulation(id: number, input: RegulationInput): Promise<Regulation> {
    const before = await this.regulation(id);
    const value = this.checkRegulation(input);
    if (before.uses > 0 && (value.kind !== before.kind || value.audience !== before.audience)) {
      throw new ApiException(HttpStatus.CONFLICT, 'REGULATION_USED', 'A used regulation keeps its kind and audience');
    }
    await this.db
      .update(regulations)
      .set({ ...value, active: input.active ?? before.active })
      .where(eq(regulations.id, id));
    return this.regulation(id);
  }

  async regulation(id: number): Promise<Regulation> {
    const [row] = await this.db
      .select({ r: regulations, uses: count(rewardRecords.id), lastUsedAt: max(rewardRecords.createdAt) })
      .from(regulations)
      .leftJoin(rewardRecords, eq(rewardRecords.regulationId, regulations.id))
      .where(eq(regulations.id, id))
      .groupBy(regulations.id);
    if (!row) throw notFound('regulation');
    return this.regulationOf(row.r, row.uses, row.lastUsedAt);
  }

  // المكافآت والمخالفات.

  async records(filter: RecordsFilter): Promise<RecordsPage> {
    const range = reportPeriod(filter);
    const where = and(inPeriod(rewardRecords.createdAt, range), this.search(filter));
    const rows = await this.recordRows(where, LIST_LIMIT);

    const sums = await this.db
      .select({ audience: rewardRecords.audience, kind: rewardRecords.kind, n: count(), amount: sql<string>`sum(${rewardRecords.amount})` })
      .from(rewardRecords)
      .innerJoin(regulations, eq(regulations.id, rewardRecords.regulationId))
      .leftJoin(couriers, eq(couriers.id, rewardRecords.driverId))
      .leftJoin(stores, eq(stores.id, rewardRecords.storeId))
      .where(where)
      .groupBy(rewardRecords.audience, rewardRecords.kind);
    const totals: Record<RecordAudience, RecordTotals> = { driver: { rewards: 0, penalties: 0, count: 0 }, store: { rewards: 0, penalties: 0, count: 0 } };
    for (const s of sums) {
      const t = totals[s.audience];
      t.count += s.n;
      if (s.kind === 'reward') t.rewards = cents(s.amount);
      else t.penalties = cents(s.amount);
    }

    const penalized = await this.db
      .select({
        audience: rewardRecords.audience,
        driverId: rewardRecords.driverId,
        storeId: rewardRecords.storeId,
        first: couriers.firstName,
        last: couriers.lastName,
        store: stores.name,
        n: count(),
        amount: sql<string>`sum(${rewardRecords.amount})`,
      })
      .from(rewardRecords)
      .innerJoin(regulations, eq(regulations.id, rewardRecords.regulationId))
      .leftJoin(couriers, eq(couriers.id, rewardRecords.driverId))
      .leftJoin(stores, eq(stores.id, rewardRecords.storeId))
      .where(and(where, eq(rewardRecords.kind, 'penalty')))
      .groupBy(rewardRecords.audience, rewardRecords.driverId, rewardRecords.storeId, couriers.firstName, couriers.lastName, stores.name)
      .orderBy(desc(count()), desc(sql`sum(${rewardRecords.amount})`))
      .limit(TOP);

    const used = await this.db
      .select({ id: regulations.id, name: regulations.name, kind: regulations.kind, uses: count() })
      .from(rewardRecords)
      .innerJoin(regulations, eq(regulations.id, rewardRecords.regulationId))
      .leftJoin(couriers, eq(couriers.id, rewardRecords.driverId))
      .leftJoin(stores, eq(stores.id, rewardRecords.storeId))
      .where(where)
      .groupBy(regulations.id, regulations.name, regulations.kind)
      .orderBy(desc(count()), regulations.name)
      .limit(TOP);

    return {
      days: range.days,
      records: rows,
      totals,
      mostPenalized: penalized.map((p) => ({
        audience: p.audience,
        id: (p.audience === 'driver' ? p.driverId : p.storeId) ?? 0,
        name: p.audience === 'driver' ? fullName(p.first, p.last) : (p.store ?? ''),
        count: p.n,
        amount: cents(p.amount),
      })),
      mostUsed: used.map((u) => ({ id: u.id, name: u.name, kind: u.kind, uses: u.uses })),
    };
  }

  async record(id: number): Promise<RewardRecord> {
    const [row] = await this.recordRows(eq(rewardRecords.id, id), 1);
    if (!row) throw notFound('record');
    return row;
  }

  /** Adds it and tells the courier, or the store's partners. */
  async addRecord(adminId: number, input: RecordInput): Promise<RewardRecord> {
    const value = await this.checkRecord(input, null);
    const [made] = await this.db
      .insert(rewardRecords)
      .values({ ...value, byId: adminId })
      .$returningId();
    const record = await this.record(made!.id);
    this.tell(record);
    return record;
  }

  async updateRecord(id: number, input: RecordInput): Promise<RewardRecord> {
    const before = await this.record(id);
    this.unsettled(before);
    const value = await this.checkRecord(input, before.regulation.id);
    // Only while unsettled: a تصفير committing between the check and here wins (it locks the record).
    const [res] = await this.db
      .update(rewardRecords)
      .set(value)
      .where(and(eq(rewardRecords.id, id), isNull(rewardRecords.settlementId)));
    if (res.affectedRows === 0) this.unsettled(await this.record(id));
    return this.record(id);
  }

  async removeRecord(id: number): Promise<RewardRecord> {
    const record = await this.record(id);
    this.unsettled(record);
    const [res] = await this.db.delete(rewardRecords).where(and(eq(rewardRecords.id, id), isNull(rewardRecords.settlementId)));
    if (res.affectedRows === 0) this.unsettled(await this.record(id));
    return record;
  }

  // Helpers.

  /** D6: a courier's record settled by التصفير is part of that settlement and stays as it was. */
  private unsettled(record: RewardRecord): void {
    if (record.settled) throw new ApiException(HttpStatus.CONFLICT, 'RECORD_SETTLED', 'This record was settled with the courier');
  }

  private checkRegulation(input: RegulationInput) {
    const problem = regulationProblem(input);
    if (problem) throw new BadRequestException(`${problem} is not valid`);
    return { name: input.name.trim(), kind: input.kind, audience: input.audience, amount: input.amount };
  }

  /**
   * The regulation must be active, unless the record already had it (an edit). The courier or the
   * store must be what it is for, and the order and the complaint must exist (the order theirs).
   */
  private async checkRecord(input: RecordInput, had: number | null) {
    const problem = recordProblem(input);
    if (problem) throw new BadRequestException(`${problem} is not valid`);
    const [reg] = await this.db.select().from(regulations).where(eq(regulations.id, input.regulationId));
    if (!reg) throw notFound('regulation');
    if (!reg.active && reg.id !== had) throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, 'REGULATION_SUSPENDED', 'This regulation is suspended');

    const forDriver = reg.audience === 'driver';
    const whoId = forDriver ? input.driverId : input.storeId;
    if (whoId === undefined || (forDriver ? input.storeId : input.driverId) !== undefined) throw wrongWho();
    const [who] = forDriver
      ? await this.db.select({ id: users.id }).from(users).where(and(eq(users.id, whoId), eq(users.role, 'driver')))
      : await this.db.select({ id: stores.id }).from(stores).where(eq(stores.id, whoId));
    if (!who) throw wrongWho();

    if (input.orderId !== undefined) {
      const [order] = await this.db
        .select({ id: orders.id })
        .from(orders)
        .where(and(eq(orders.id, input.orderId), forDriver ? eq(orders.driverId, whoId) : eq(orders.storeId, whoId)));
      if (!order) throw notFound('order of theirs');
    }
    if (input.ticketId !== undefined) {
      const [ticket] = await this.db.select({ id: tickets.id }).from(tickets).where(eq(tickets.id, input.ticketId));
      if (!ticket) throw notFound('complaint');
    }
    const notes = input.notes?.trim();
    return {
      regulationId: reg.id,
      kind: reg.kind,
      audience: reg.audience,
      driverId: forDriver ? whoId : null,
      storeId: forDriver ? null : whoId,
      amount: input.amount,
      reason: input.reason.trim(),
      notes: notes ? notes : null,
      orderId: input.orderId ?? null,
      ticketId: input.ticketId ?? null,
    };
  }

  /**
   * The search: "#12" is a complaint or an order code; a number is also a record number or part of a
   * phone; any text matches a courier's name or phone, a store's name or a partner's phone, the
   * reason, the notes and the regulation.
   */
  private search(filter: RecordsFilter): SQL | undefined {
    const parts: (SQL | undefined)[] = [filter.kind ? eq(rewardRecords.kind, filter.kind) : undefined, filter.audience ? eq(rewardRecords.audience, filter.audience) : undefined];
    const q = filter.q?.trim();
    if (q) {
      const hash = /^#\s*(\d+)$/.exec(q);
      if (hash) {
        const n = Number(hash[1]);
        parts.push(sql`(${rewardRecords.ticketId} = ${n} or ${rewardRecords.orderId} = ${n - 100000})`);
      } else {
        const text = like(q);
        const number = /^\d+$/.test(q) ? Number(q) : null;
        parts.push(sql`(
          ${couriers.phone} like ${text}
          or concat(${couriers.firstName}, ' ', ${couriers.lastName}) like ${text}
          or ${stores.name} like ${text}
          or exists (select 1 from ${users} where ${users.storeId} = ${rewardRecords.storeId} and ${users.role} = 'partner' and ${users.phone} like ${text})
          or ${rewardRecords.reason} like ${text}
          or ${rewardRecords.notes} like ${text}
          or ${regulations.name} like ${text}
          ${number === null ? sql`` : sql`or ${rewardRecords.id} = ${number} or ${rewardRecords.ticketId} = ${number} or ${rewardRecords.orderId} = ${number - 100000}`}
        )`);
      }
    }
    return and(...parts);
  }

  private async recordRows(where: SQL | undefined, limit: number): Promise<RewardRecord[]> {
    const rows = await this.db
      .select({
        r: rewardRecords,
        regulation: regulations.name,
        first: couriers.firstName,
        last: couriers.lastName,
        phone: couriers.phone,
        store: stores.name,
        byFirst: admins.firstName,
        byLast: admins.lastName,
      })
      .from(rewardRecords)
      .innerJoin(regulations, eq(regulations.id, rewardRecords.regulationId))
      .leftJoin(couriers, eq(couriers.id, rewardRecords.driverId))
      .leftJoin(stores, eq(stores.id, rewardRecords.storeId))
      .leftJoin(admins, eq(admins.id, rewardRecords.byId))
      .where(where)
      .orderBy(desc(rewardRecords.createdAt), desc(rewardRecords.id))
      .limit(limit);
    return rows.map(({ r, regulation, first, last, phone, store, byFirst, byLast }) => ({
      id: r.id,
      kind: r.kind,
      audience: r.audience,
      regulation: { id: r.regulationId, name: regulation },
      who: r.audience === 'driver' ? { id: r.driverId ?? 0, name: fullName(first, last), phone } : { id: r.storeId ?? 0, name: store ?? '', phone: null },
      amount: r.amount,
      reason: r.reason,
      notes: r.notes,
      order: r.orderId === null ? null : { id: r.orderId, code: codeOf(r.orderId) },
      ticket: r.ticketId === null ? null : { id: r.ticketId },
      by: r.byId === null ? null : { id: r.byId, name: fullName(byFirst, byLast) },
      settled: r.settlementId !== null,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    }));
  }

  private regulationOf(r: typeof regulations.$inferSelect, uses: number, lastUsedAt: Date | string | null): Regulation {
    return {
      id: r.id,
      name: r.name,
      kind: r.kind,
      audience: r.audience,
      amount: r.amount,
      active: r.active,
      uses,
      lastUsedAt: lastUsedAt === null ? null : new Date(lastUsedAt).toISOString(),
      createdAt: r.createdAt.toISOString(),
    };
  }

  /** A courier's penalty keeps Phase 24's "خصم جديد" notice; his reward and a store's records have their own. */
  private tell(record: RewardRecord): void {
    const words = (locale: 'ar' | 'en') => ({ amount: formatMoney(record.amount, locale), reason: record.reason });
    if (record.audience === 'driver') {
      const kind = record.kind === 'penalty' ? 'driver_fine' : 'driver_reward';
      this.notices.tell([record.who.id], (locale) => notice(kind, locale, words(locale)), { path: '/driver-money', keep: true });
      return;
    }
    const kind = record.kind === 'penalty' ? 'store_penalty' : 'store_reward';
    void this.notices
      .storePartners(record.who.id)
      .then((partners) => this.notices.tell(partners, (locale) => notice(kind, locale, words(locale)), { path: '/partner-reports', keep: true }));
  }
}
