import { Controller, Get, Injectable, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CURRENT_STATUSES, type CurrentStatus, type HomeReport } from '@tawsela/shared';
import { and, count, eq, inArray, isNull, sql } from 'drizzle-orm';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { type Db, InjectDb } from '../../core/db/db.module.js';
import { orderEvents, orders } from '../orders/orders.schema.js';
import { users } from '../users/users.schema.js';
import { inPeriod, reportPeriod } from './report-period.js';
import { ReportPeriodQuery } from './report-query.dto.js';
import { Permission } from '../../common/decorators/permission.decorator.js';

const cents = (n: number) => Math.round(n * 100) / 100;

/** الرئيسية (D2): the period's numbers and the orders going now. */
@Injectable()
export class HomeReportService {
  constructor(@InjectDb() private readonly db: Db) {}

  async home(query: ReportPeriodQuery, now = new Date()): Promise<HomeReport> {
    const range = reportPeriod(query, now);
    const going = await this.db
      .select({ status: orders.status, n: count() })
      .from(orders)
      .where(inArray(orders.status, [...CURRENT_STATUSES]))
      .groupBy(orders.status);
    const current = Object.fromEntries(CURRENT_STATUSES.map((s) => [s, 0])) as Record<CurrentStatus, number>;
    for (const { status, n } of going) current[status as CurrentStatus] = n;

    // Delivered in the period: by the time of its "delivered" step, not when it was placed.
    const [done] = await this.db
      .select({
        n: count(),
        sales: sql<string | null>`sum(${orders.total})`,
        commission: sql<string | null>`sum(${orders.appShare})`,
      })
      .from(orders)
      .innerJoin(orderEvents, and(eq(orderEvents.orderId, orders.id), eq(orderEvents.status, 'delivered')))
      .where(and(eq(orders.status, 'delivered'), inPeriod(orderEvents.at, range)));
    const [placed] = await this.db.select({ n: count() }).from(orders).where(inPeriod(orders.createdAt, range));
    const [joined] = await this.db
      .select({ n: count() })
      .from(users)
      .where(and(eq(users.role, 'customer'), isNull(users.deletedAt), inPeriod(users.createdAt, range)));
    // A customer's first delivered order, ever, delivered in the period.
    const firsts = this.db
      .select({ customerId: orders.customerId, first: sql<Date>`min(${orderEvents.at})`.as('first') })
      .from(orders)
      .innerJoin(orderEvents, and(eq(orderEvents.orderId, orders.id), eq(orderEvents.status, 'delivered')))
      .where(eq(orders.status, 'delivered'))
      .groupBy(orders.customerId)
      .as('firsts');
    const [first] = await this.db
      .select({ n: count() })
      .from(firsts)
      .where(and(sql`${firsts.first} >= ${range.from}`, sql`${firsts.first} < ${range.to}`));

    return {
      days: range.days,
      current,
      delivered: done?.n ?? 0,
      sales: cents(Number(done?.sales ?? 0)),
      commission: cents(Number(done?.commission ?? 0)),
      orders: placed?.n ?? 0,
      signUps: joined?.n ?? 0,
      firstOrders: first?.n ?? 0,
    };
  }
}

@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin')
@Controller('admin/reports')
@Permission('dashboard.read')
export class AdminHomeReportController {
  constructor(private readonly reports: HomeReportService) {}

  @Get('home')
  @ApiOperation({ summary: 'D2 الرئيسية: the orders going now, and the period\'s deliveries, sales, commission, orders, sign-ups and first orders; 400 REPORT_PERIOD' })
  home(@Query() query: ReportPeriodQuery): Promise<HomeReport> {
    return this.reports.home(query);
  }
}
