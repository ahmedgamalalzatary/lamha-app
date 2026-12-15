import { Controller, Get, Injectable, NotFoundException, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { cairoDay, LAPSED_DAYS, LOYALTY_SEGMENTS, type LoyaltyFacts, type LoyaltyReport, type LoyaltyRow, type LoyaltySegment, loyaltySegments } from '@tawsela/shared';
import { Type } from 'class-transformer';
import { IsInt } from 'class-validator';
import { and, count, eq, inArray, isNull, lt, max, min, sql } from 'drizzle-orm';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { type Db, InjectDb } from '../../core/db/db.module.js';
import { stores } from '../catalog/catalog.schema.js';
import { canNotifySql } from '../notifications/can-notify.js';
import { orders } from '../orders/orders.schema.js';
import { ratings, tickets } from '../support/support.schema.js';
import { users } from '../users/users.schema.js';
import { inPeriod, reportPeriod } from './report-period.js';
import { ReportPeriodQuery } from './report-query.dto.js';
import { Permission } from '../../common/decorators/permission.decorator.js';

const cents = (n: unknown) => Math.round(Number(n ?? 0) * 100) / 100;
const ROWS_MAX = 2000;

/** `?storeId=&from=&to=` */
export class LoyaltyQuery extends ReportPeriodQuery {
  @ApiProperty()
  @Type(() => Number)
  @IsInt()
  storeId: number;
}

const dayOf = (v: unknown) => cairoDay(new Date(v as string | Date));
const shift = (day: string, n: number) => {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};

/** D15: one supplier's customers in the period, each in its segments (shared loyaltySegments). */
@Injectable()
export class LoyaltyReportService {
  constructor(@InjectDb() private readonly db: Db) {}

  async report(query: LoyaltyQuery): Promise<LoyaltyReport> {
    const range = reportPeriod(query);
    const [store] = await this.db.select({ id: stores.id, name: stores.name }).from(stores).where(eq(stores.id, query.storeId));
    if (!store) throw new NotFoundException('No store has this id');
    const atStore = eq(orders.storeId, store.id);
    const inRange = and(atStore, inPeriod(orders.createdAt, range));
    const [ever, placed, rated, complained] = await Promise.all([
      // Every customer's first and last order with the supplier, up to the period's end.
      this.db
        .select({ id: orders.customerId, first: min(orders.createdAt), last: max(orders.createdAt) })
        .from(orders)
        .where(and(atStore, lt(orders.createdAt, range.to)))
        .groupBy(orders.customerId),
      this.db
        .select({
          id: orders.customerId,
          orders: count(),
          delivered: sql<string>`sum(case when ${orders.status} = 'delivered' then 1 else 0 end)`,
          cancelled: sql<string>`sum(case when ${orders.status} in ('cancelled', 'rejected') then 1 else 0 end)`,
          spent: sql<string | null>`sum(case when ${orders.status} = 'delivered' then ${orders.total} else 0 end)`,
        })
        .from(orders)
        .where(inRange)
        .groupBy(orders.customerId),
      this.db
        .select({ id: orders.customerId, n: count(), avg: sql<string>`avg(${ratings.stars})`, low: min(ratings.stars) })
        .from(ratings)
        .innerJoin(orders, eq(orders.id, ratings.orderId))
        .where(inRange)
        .groupBy(orders.customerId),
      this.db
        .select({ id: orders.customerId, n: count() })
        .from(tickets)
        .innerJoin(orders, eq(orders.id, tickets.orderId))
        .where(and(inRange, eq(tickets.type, 'complaint')))
        .groupBy(orders.customerId),
    ]);
    const end = range.days.to;
    const quietFrom = shift(end, -(LAPSED_DAYS - 1));
    const inPeriodBy = new Map(placed.map((p) => [p.id, p]));
    const ratingBy = new Map(rated.map((r) => [r.id, r]));
    const complaintsBy = new Map(complained.map((c) => [c.id, c.n]));
    // In the period, or lapsed (nothing in the last 60 days).
    const listed = ever.filter((e) => inPeriodBy.has(e.id) || dayOf(e.last) < quietFrom);
    const people = new Map<number, { id: number; firstName: string; lastName: string; phone: string; canNotify: boolean; disabledAt: Date | null; createdAt: Date }>();
    const ids = listed.map((e) => e.id);
    for (let i = 0; i < ids.length; i += 1000) {
      const rows = await this.db
        .select({ id: users.id, firstName: users.firstName, lastName: users.lastName, phone: users.phone, canNotify: canNotifySql, disabledAt: users.disabledAt, createdAt: users.createdAt })
        .from(users)
        .where(and(inArray(users.id, ids.slice(i, i + 1000)), eq(users.role, 'customer'), isNull(users.deletedAt)));
      for (const r of rows) people.set(r.id, r);
    }
    const live = listed.filter((e) => people.has(e.id));
    const facts: LoyaltyFacts[] = live.map((e) => {
      const p = inPeriodBy.get(e.id);
      const r = ratingBy.get(e.id);
      return {
        firstOrder: dayOf(e.first),
        lastOrder: dayOf(e.last),
        orders: p?.orders ?? 0,
        delivered: Number(p?.delivered ?? 0),
        spent: cents(p?.spent),
        cancelled: Number(p?.cancelled ?? 0),
        complaints: complaintsBy.get(e.id) ?? 0,
        lowestStars: r?.low ?? null,
      };
    });
    const segments = loyaltySegments(facts, end);
    const rows: LoyaltyRow[] = live.map((e, i) => {
      const u = people.get(e.id)!;
      const r = ratingBy.get(e.id);
      const f = facts[i]!;
      return {
        id: u.id,
        name: `${u.firstName} ${u.lastName}`.trim(),
        phone: u.phone,
        canNotify: u.canNotify,
        disabled: u.disabledAt !== null,
        signedUp: cairoDay(u.createdAt),
        firstOrder: f.firstOrder,
        lastOrder: f.lastOrder,
        orders: f.orders,
        delivered: f.delivered,
        cancelled: f.cancelled,
        spent: f.spent,
        rating: r ? Math.round(Number(r.avg) * 10) / 10 : null,
        ratings: r?.n ?? 0,
        complaints: f.complaints,
        segments: segments[i]!,
      };
    });
    rows.sort((a, b) => b.spent - a.spent || b.orders - a.orders || a.id - b.id);
    const counts = Object.fromEntries(LOYALTY_SEGMENTS.map((s) => [s, rows.filter((r) => r.segments.includes(s)).length])) as Record<LoyaltySegment, number>;
    return { days: range.days, store, counts, rows: rows.slice(0, ROWS_MAX) };
  }
}

@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin')
@Controller('admin/reports/loyal-customers')
@Permission('reports.loyalty')
export class AdminLoyaltyReportController {
  constructor(private readonly reports: LoyaltyReportService) {}

  @Get()
  @ApiOperation({ summary: "D15 العملاء الأوفياء لكل مورد: the supplier's customers in the period, each in its segments; 404 for no store" })
  report(@Query() query: LoyaltyQuery): Promise<LoyaltyReport> {
    return this.reports.report(query);
  }
}
