import { Controller, Get, Injectable, NotFoundException, Param, ParseIntPipe, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import {
  cairoDay,
  type PointsHistory,
  pointsWorth,
  type RedeemableReport,
  type ReportCustomer,
  WALLET_KINDS,
  WALLET_REASONS,
  type WalletKind,
  type WalletMovements,
  type WalletReason,
  type WalletsReport,
} from '@tawsela/shared';
import { IsIn, IsOptional } from 'class-validator';
import { alias } from 'drizzle-orm/mysql-core';
import { and, count, desc, eq, gt, gte, isNull, sql, sum } from 'drizzle-orm';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { type Db, InjectDb } from '../../core/db/db.module.js';
import { canNotifySql } from '../notifications/can-notify.js';
import { pointsTransactions } from '../points/points.schema.js';
import { PointsService } from '../points/points.service.js';
import { users } from '../users/users.schema.js';
import { walletTransactions } from '../wallet/wallet.schema.js';
import { inPeriod, reportPeriod } from './report-period.js';
import { ReportPeriodQuery } from './report-query.dto.js';
import { LookupFor, Permission } from '../../common/decorators/permission.decorator.js';

const ROWS_MAX = 2000;
const cents = (n: unknown) => Math.round(Number(n ?? 0) * 100) / 100;
const codeOf = (id: number | null) => (id === null ? null : String(100000 + id));
const admins = alias(users, 'admins');
const owners = alias(users, 'owners');

/** `?from=&to=&kind=&reason=` */
export class MovementsQuery extends ReportPeriodQuery {
  @ApiPropertyOptional({ enum: WALLET_KINDS })
  @IsOptional()
  @IsIn(WALLET_KINDS)
  kind?: WalletKind;

  @ApiPropertyOptional({ enum: WALLET_REASONS })
  @IsOptional()
  @IsIn(WALLET_REASONS)
  reason?: WalletReason;
}

const customerColumns = {
  id: users.id,
  firstName: users.firstName,
  lastName: users.lastName,
  phone: users.phone,
  canNotify: canNotifySql,
  disabledAt: users.disabledAt,
  createdAt: users.createdAt,
};
const toCustomer = (u: { id: number; firstName: string; lastName: string; phone: string; canNotify: boolean; disabledAt: Date | null; createdAt: Date }): ReportCustomer => ({
  id: u.id,
  name: `${u.firstName} ${u.lastName}`.trim(),
  phone: u.phone,
  canNotify: u.canNotify,
  disabled: u.disabledAt !== null,
  signedUp: cairoDay(u.createdAt),
});
const liveCustomer = and(eq(users.role, 'customer'), isNull(users.deletedAt))!;
const nameOrNull = (a: { firstName: string | null; lastName: string | null }) => (a.firstName === null ? null : `${a.firstName} ${a.lastName ?? ''}`.trim());

/** D17 النقاط والمحافظ: who can redeem, a customer's points history, the wallets and their movements. */
@Injectable()
export class MoneyReportService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly points: PointsService,
  ) {}

  /** Live customers whose points can be spent now (at or over the minimum, above 0), the most first. */
  async redeemable(): Promise<RedeemableReport> {
    const settings = await this.points.settings();
    const rows = await this.db
      .select({ ...customerColumns, balance: users.pointsBalance })
      .from(users)
      .where(and(liveCustomer, gt(users.pointsBalance, 0), gte(users.pointsBalance, settings.minimum)))
      .orderBy(desc(users.pointsBalance), users.id)
      .limit(ROWS_MAX);
    return { settings, rows: rows.map((r) => ({ ...toCustomer(r), balance: r.balance, worth: pointsWorth(r.balance, settings.pointValue) })) };
  }

  async pointsHistory(customerId: number): Promise<PointsHistory> {
    const [found] = await this.db
      .select({ ...customerColumns, balance: users.pointsBalance })
      .from(users)
      .where(and(liveCustomer, eq(users.id, customerId)));
    if (!found) throw new NotFoundException('No customer has this id');
    const settings = await this.points.settings();
    const rows = await this.db
      .select({ t: pointsTransactions, firstName: admins.firstName, lastName: admins.lastName })
      .from(pointsTransactions)
      .leftJoin(admins, eq(admins.id, pointsTransactions.byUserId))
      .where(eq(pointsTransactions.userId, customerId))
      .orderBy(desc(pointsTransactions.id));
    return {
      customer: toCustomer(found),
      balance: found.balance,
      worth: pointsWorth(found.balance, settings.pointValue),
      entries: rows.map(({ t, ...a }) => ({
        id: t.id,
        at: t.createdAt.toISOString(),
        kind: t.kind,
        reason: t.reason,
        points: t.points,
        note: t.note,
        orderCode: codeOf(t.orderId),
        by: nameOrNull(a),
      })),
    };
  }

  /** Every balance together, who holds money, and the admin's additions in the period. */
  async wallets(query: ReportPeriodQuery): Promise<WalletsReport> {
    const range = reportPeriod(query);
    const [all] = await this.db.select({ total: sum(users.walletBalance) }).from(users).where(liveCustomer);
    const holders = await this.db
      .select({
        ...customerColumns,
        balance: users.walletBalance,
        last: sql<string | null>`(select max(${walletTransactions.createdAt}) from ${walletTransactions} where ${walletTransactions.userId} = ${users}.id)`,
      })
      .from(users)
      .where(and(liveCustomer, gt(users.walletBalance, 0)))
      .orderBy(desc(users.walletBalance), users.id)
      .limit(ROWS_MAX);
    const added = sum(walletTransactions.amount);
    const topUps = await this.db
      .select({ ...customerColumns, added, times: count() })
      .from(walletTransactions)
      .innerJoin(users, eq(users.id, walletTransactions.userId))
      .where(and(liveCustomer, eq(walletTransactions.kind, 'add'), eq(walletTransactions.reason, 'admin'), inPeriod(walletTransactions.createdAt, range)))
      .groupBy(users.id)
      .orderBy(desc(added), users.id)
      .limit(ROWS_MAX);
    return {
      days: range.days,
      total: cents(all?.total),
      rows: holders.map((h) => ({ ...toCustomer(h), balance: h.balance, lastMove: h.last === null ? null : cairoDay(new Date(h.last as unknown as string | Date)) })),
      topUps: topUps.map((t) => ({ ...toCustomer(t), added: cents(t.added), times: t.times })),
    };
  }

  /** Every wallet movement in the period, newest first: whose, which way, why, how much, the order and the admin. */
  async movements(query: MovementsQuery): Promise<WalletMovements> {
    const range = reportPeriod(query);
    const rows = await this.db
      .select({
        id: walletTransactions.id,
        at: walletTransactions.createdAt,
        userId: walletTransactions.userId,
        kind: walletTransactions.kind,
        reason: walletTransactions.reason,
        amount: walletTransactions.amount,
        note: walletTransactions.note,
        orderId: walletTransactions.orderId,
        firstName: owners.firstName, lastName: owners.lastName, phone: owners.phone, byFirst: admins.firstName, byLast: admins.lastName })
      .from(walletTransactions)
      .innerJoin(owners, eq(owners.id, walletTransactions.userId))
      .leftJoin(admins, eq(admins.id, walletTransactions.byUserId))
      .where(
        and(
          inPeriod(walletTransactions.createdAt, range),
          query.kind ? eq(walletTransactions.kind, query.kind) : undefined,
          query.reason ? eq(walletTransactions.reason, query.reason) : undefined,
        ),
      )
      .orderBy(desc(walletTransactions.createdAt), desc(walletTransactions.id))
      .limit(ROWS_MAX);
    return {
      days: range.days,
      rows: rows.map((r) => ({
        id: r.id,
        at: r.at.toISOString(),
        customer: { id: r.userId, name: `${r.firstName} ${r.lastName}`.trim(), phone: r.phone },
        kind: r.kind,
        reason: r.reason,
        amount: cents(r.amount),
        note: r.note,
        orderCode: codeOf(r.orderId),
        by: nameOrNull({ firstName: r.byFirst, lastName: r.byLast }),
      })),
    };
  }
}

@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin')
@Controller('admin')
export class AdminMoneyReportController {
  constructor(private readonly reports: MoneyReportService) {}

  @Get('points/redeemable')
  @ApiOperation({ summary: 'D17: customers who can spend their points now, each balance in cash' })
  @Permission('points.read')
  redeemable(): Promise<RedeemableReport> {
    return this.reports.redeemable();
  }

  @Get('customers/:id/points')
  @ApiOperation({ summary: "D17: one customer's points history, newest first; 404 for no live customer" })
  @LookupFor('customerPoints')
  pointsHistory(@Param('id', ParseIntPipe) id: number): Promise<PointsHistory> {
    return this.reports.pointsHistory(id);
  }

  @Get('wallets')
  @ApiOperation({ summary: "D17 المحافظ: every balance, who holds money, and the admin's additions in the period" })
  @Permission('wallets.read')
  wallets(@Query() query: ReportPeriodQuery): Promise<WalletsReport> {
    return this.reports.wallets(query);
  }

  @Get('wallets/movements')
  @ApiOperation({ summary: 'D17 حركة المحافظ: every movement in the period, with kind and reason filters' })
  @Permission('wallets.movements')
  movements(@Query() query: MovementsQuery): Promise<WalletMovements> {
    return this.reports.movements(query);
  }
}
