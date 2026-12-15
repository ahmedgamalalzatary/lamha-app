import { Controller, Get, HttpStatus, Injectable, NotFoundException, Param, ParseIntPipe, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import {
  type ActiveAfterWeekReport,
  activeFrom,
  activityAction,
  activityKpis,
  type ActivityReport,
  type ActivityRow,
  cairoDay,
  type CustomerPurchases,
  daysBetween,
  defaultInactiveSince,
  type InactiveReport,
  inactiveSinceProblem,
  type NeverOrderedReport,
  type ReportCustomer,
  type TopCustomersReport,
} from '@tawsela/shared';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { and, between, count, desc, eq, inArray, isNull, max, type SQL, sql, sum } from 'drizzle-orm';
import { ApiException } from '../../common/api-exception.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { type Db, InjectDb } from '../../core/db/db.module.js';
import { appOpens } from '../activity/activity.schema.js';
import { stores } from '../catalog/catalog.schema.js';
import { canNotifySql } from '../notifications/can-notify.js';
import { orderLines, orders } from '../orders/orders.schema.js';
import { users } from '../users/users.schema.js';
import { inPeriod, reportPeriod } from './report-period.js';
import { ReportPeriodQuery } from './report-query.dto.js';
import { Permission } from '../../common/decorators/permission.decorator.js';

const cents = (n: unknown) => Math.round(Number(n ?? 0) * 100) / 100;
const codeOf = (id: number) => String(100000 + id);
/** A long list is cut here [Derived]; the table sorts and searches what it holds. */
const ROWS_MAX = 2000;

/** `?since=`: "YYYY-MM-DD" in Cairo; 30 days ago when not sent. */
export class InactiveQuery {
  @ApiPropertyOptional({ example: '2026-10-31' })
  @IsOptional()
  @IsString()
  @MaxLength(10)
  since?: string;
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

type CustomerColumns = { id: number; firstName: string; lastName: string; phone: string; canNotify: boolean; disabledAt: Date | null; createdAt: Date };

const toCustomer = (u: CustomerColumns): ReportCustomer => ({
  id: u.id,
  name: `${u.firstName} ${u.lastName}`.trim(),
  phone: u.phone,
  canNotify: u.canNotify,
  disabled: u.disabledAt !== null,
  signedUp: cairoDay(u.createdAt),
});

/** A live customer account (deleted ones are never listed). */
const liveCustomer = and(eq(users.role, 'customer'), isNull(users.deletedAt))!;
const spentSql = sql<string | null>`sum(case when ${orders.status} = 'delivered' then ${orders.total} else 0 end)`;
const deliveredSql = sql<string>`sum(case when ${orders.status} = 'delivered' then 1 else 0 end)`;
const stoppedSql = sql<string>`sum(case when ${orders.status} in ('cancelled', 'rejected') then 1 else 0 end)`;

/** تقارير العملاء (D11): five lists of customers, each row with the 🔔. */
@Injectable()
export class CustomerReportsService {
  constructor(@InjectDb() private readonly db: Db) {}

  /** Enabled customers with an order before, none since the date. */
  async inactive(query: InactiveQuery, now = new Date()): Promise<InactiveReport> {
    const today = cairoDay(now);
    const since = query.since ?? defaultInactiveSince(today);
    if (inactiveSinceProblem(since, today)) throw new ApiException(HttpStatus.BAD_REQUEST, 'REPORT_PERIOD', 'since must be a real day YYYY-MM-DD, not after today');
    const { from } = reportPeriod({ from: since, to: since }, now);
    const last = max(orders.createdAt);
    const rows = await this.db
      .select({ ...customerColumns, orders: count(), spent: spentSql, last })
      .from(users)
      .innerJoin(orders, eq(orders.customerId, users.id))
      .where(and(liveCustomer, isNull(users.disabledAt)))
      .groupBy(users.id)
      .having(sql`${last} < ${sql.param(from, orders.createdAt)}`)
      .orderBy(desc(last), desc(users.id))
      .limit(ROWS_MAX);
    return {
      since,
      rows: rows.map((r) => {
        const lastOrder = cairoDay(new Date(r.last as unknown as string | Date));
        return { ...toCustomer(r), orders: r.orders, spent: cents(r.spent), lastOrder, daysSince: daysBetween(lastOrder, today) };
      }),
    };
  }

  /** Signed up in the period, no order ever. */
  async neverOrdered(query: ReportPeriodQuery): Promise<NeverOrderedReport> {
    const range = reportPeriod(query);
    const joined = and(liveCustomer, inPeriod(users.createdAt, range));
    const [signed] = await this.db.select({ n: count() }).from(users).where(joined);
    const rows = await this.db
      .select({ ...customerColumns, lastOpened: sql<string | null>`(select max(${appOpens.day}) from ${appOpens} where ${appOpens.userId} = ${users}.id)` })
      .from(users)
      .where(and(joined, sql`not exists (select 1 from ${orders} where ${orders.customerId} = ${users}.id)`))
      .orderBy(desc(users.createdAt), desc(users.id))
      .limit(ROWS_MAX);
    return {
      days: range.days,
      signUps: signed?.n ?? 0,
      rows: rows.map((r) => ({ ...toCustomer(r), lastOpened: r.lastOpened === null ? null : String(r.lastOpened).slice(0, 10) })),
    };
  }

  /** Orders placed in the period per customer; money from the delivered ones. */
  async top(query: ReportPeriodQuery): Promise<TopCustomersReport> {
    const range = reportPeriod(query);
    const last = max(orders.createdAt);
    const rows = await this.db
      .select({ ...customerColumns, orders: count(), delivered: deliveredSql, cancelled: stoppedSql, spent: spentSql, last })
      .from(users)
      .innerJoin(orders, eq(orders.customerId, users.id))
      .where(and(liveCustomer, inPeriod(orders.createdAt, range)))
      .groupBy(users.id)
      .orderBy(desc(count()), desc(spentSql), users.id)
      .limit(ROWS_MAX);
    return {
      days: range.days,
      rows: rows.map((r) => {
        const delivered = Number(r.delivered);
        const spent = cents(r.spent);
        return {
          ...toCustomer(r),
          orders: r.orders,
          delivered,
          cancelled: Number(r.cancelled),
          spent,
          average: delivered ? cents(spent / delivered) : 0,
          lastOrder: cairoDay(new Date(r.last as unknown as string | Date)),
        };
      }),
    };
  }

  /** Signed up in the period and opened the app from day 8; and whether they ordered. */
  async activeAfterWeek(query: ReportPeriodQuery): Promise<ActiveAfterWeekReport> {
    const range = reportPeriod(query);
    const joined = await this.db
      .select({ ...customerColumns, orders: sql<string>`(select count(*) from ${orders} where ${orders.customerId} = ${users}.id)` })
      .from(users)
      .where(and(liveCustomer, inPeriod(users.createdAt, range)))
      .orderBy(desc(users.createdAt), desc(users.id));
    const ids = joined.map((u) => u.id);
    const opens = ids.length ? await this.db.select({ userId: appOpens.userId, day: appOpens.day }).from(appOpens).where(inArray(appOpens.userId, ids)) : [];
    const byUser = new Map<number, string[]>();
    for (const o of opens) {
      const list = byUser.get(o.userId) ?? [];
      list.push(String(o.day).slice(0, 10));
      byUser.set(o.userId, list);
    }
    const rows: ActiveAfterWeekReport['rows'] = [];
    for (const u of joined) {
      const customer = toCustomer(u);
      const from = activeFrom(customer.signedUp);
      const days = (byUser.get(u.id) ?? []).filter((d) => d >= from).sort();
      if (days.length) rows.push({ ...customer, firstActiveDay: days[0]!, openDays: days.length, orders: Number(u.orders) });
    }
    return { days: range.days, signUps: joined.length, active: rows.length, ordered: rows.filter((r) => r.orders > 0).length, rows: rows.slice(0, ROWS_MAX) };
  }

  /**
   * D14 نشاط العملاء: live customers who opened the app on a day of the period or placed an order in
   * it, with their orders and a suggested action; those who ordered first, most orders first.
   */
  async activity(query: ReportPeriodQuery): Promise<ActivityReport> {
    const range = reportPeriod(query);
    const [opens, placed] = await Promise.all([
      this.db
        .select({ id: appOpens.userId, days: count(), last: max(appOpens.day) })
        .from(appOpens)
        .where(between(appOpens.day, range.days.from, range.days.to))
        .groupBy(appOpens.userId),
      this.db
        .select({ id: orders.customerId, orders: count(), delivered: deliveredSql, cancelled: stoppedSql, spent: spentSql, last: max(orders.createdAt) })
        .from(orders)
        .where(inPeriod(orders.createdAt, range))
        .groupBy(orders.customerId),
    ]);
    const opened = new Map(opens.map((o) => [o.id, o]));
    const ordered = new Map(placed.map((o) => [o.id, o]));
    const ids = [...new Set([...opened.keys(), ...ordered.keys()])];
    const people: CustomerColumns[] = [];
    for (let i = 0; i < ids.length; i += 1000) {
      people.push(...(await this.db.select(customerColumns).from(users).where(and(liveCustomer, inArray(users.id, ids.slice(i, i + 1000))))));
    }
    const rows: ActivityRow[] = people.map((u) => {
      const o = opened.get(u.id);
      const p = ordered.get(u.id);
      const counts = { orders: p?.orders ?? 0, delivered: Number(p?.delivered ?? 0), cancelled: Number(p?.cancelled ?? 0) };
      return {
        ...toCustomer(u),
        openDays: o?.days ?? 0,
        lastOpened: o?.last ? String(o.last).slice(0, 10) : null,
        ...counts,
        spent: cents(p?.spent),
        lastOrder: p?.last ? cairoDay(new Date(p.last as unknown as string | Date)) : null,
        action: activityAction(counts),
      };
    });
    rows.sort((a, b) => b.orders - a.orders || b.openDays - a.openDays || a.id - b.id);
    return { days: range.days, kpis: activityKpis(rows), rows: rows.slice(0, ROWS_MAX) };
  }

  /** One customer's orders placed in the period and what the delivered ones held. */
  async purchases(customerId: number, query: ReportPeriodQuery): Promise<CustomerPurchases> {
    const range = reportPeriod(query);
    const [found] = await this.db.select(customerColumns).from(users).where(and(liveCustomer, eq(users.id, customerId)));
    if (!found) throw new NotFoundException('No customer has this id');
    const inRange: SQL = and(eq(orders.customerId, customerId), inPeriod(orders.createdAt, range))!;
    const list = await this.db
      .select({ id: orders.id, at: orders.createdAt, store: stores.name, status: orders.status, total: orders.total })
      .from(orders)
      .innerJoin(stores, eq(stores.id, orders.storeId))
      .where(inRange)
      .orderBy(desc(orders.createdAt), desc(orders.id));
    const delivered = list.filter((o) => o.status === 'delivered');
    const items = delivered.length
      ? await this.db
          .select({ name: orderLines.name, quantity: sum(orderLines.quantity), spent: sql<string>`sum(${orderLines.unitPrice} * ${orderLines.quantity})` })
          .from(orderLines)
          .where(
            inArray(
              orderLines.orderId,
              delivered.map((o) => o.id),
            ),
          )
          .groupBy(orderLines.name)
          .orderBy(desc(sum(orderLines.quantity)), orderLines.name)
      : [];
    return {
      days: range.days,
      customer: toCustomer(found),
      totals: { orders: list.length, delivered: delivered.length, spent: cents(delivered.reduce((n, o) => n + Number(o.total), 0)) },
      orders: list.map((o) => ({ id: o.id, code: codeOf(o.id), at: o.at.toISOString(), store: o.store, status: o.status, total: Number(o.total) })),
      items: items.map((i) => ({ name: i.name, quantity: Number(i.quantity), spent: cents(i.spent) })),
    };
  }
}

@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin')
@Controller('admin/reports/customers')
@Permission('reports.customers')
export class AdminCustomerReportsController {
  constructor(private readonly reports: CustomerReportsService) {}

  @Get('inactive')
  @ApiOperation({ summary: 'D11 العملاء غير النشطين: enabled customers with an order before, none since ?since= (30 days ago by default); 400 REPORT_PERIOD' })
  inactive(@Query() query: InactiveQuery): Promise<InactiveReport> {
    return this.reports.inactive(query);
  }

  @Get('never-ordered')
  @ApiOperation({ summary: 'D11 العملاء اللي لم يطلبوا: signed up in the period, no order ever' })
  neverOrdered(@Query() query: ReportPeriodQuery): Promise<NeverOrderedReport> {
    return this.reports.neverOrdered(query);
  }

  @Get('top')
  @ApiOperation({ summary: 'D11 الأكثر طلباً: orders placed in the period per customer' })
  top(@Query() query: ReportPeriodQuery): Promise<TopCustomersReport> {
    return this.reports.top(query);
  }

  @Get('active-after-week')
  @ApiOperation({ summary: 'D11 النشطين بعد أسبوع: signed up in the period and opened the app from day 8, and whether they ordered' })
  activeAfterWeek(@Query() query: ReportPeriodQuery): Promise<ActiveAfterWeekReport> {
    return this.reports.activeAfterWeek(query);
  }

  @Get('activity')
  @ApiOperation({ summary: 'D14 نشاط العملاء: who opened the app or ordered in the period, their orders and a suggested action' })
  activity(@Query() query: ReportPeriodQuery): Promise<ActivityReport> {
    return this.reports.activity(query);
  }

  @Get(':id/purchases')
  @ApiOperation({ summary: "D11 العملاء ومشترياتهم: a customer's orders placed in the period and what they bought; 404 for no live customer" })
  purchases(@Param('id', ParseIntPipe) id: number, @Query() query: ReportPeriodQuery): Promise<CustomerPurchases> {
    return this.reports.purchases(id, query);
  }
}
