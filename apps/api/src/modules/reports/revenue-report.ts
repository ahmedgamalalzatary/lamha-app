import { BadRequestException, Controller, Get, Injectable, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { cairoHour, type RevenueReport, type RevenueRow, type StoreReport } from '@tawsela/shared';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { and, count, desc, eq, inArray, sql, sum } from 'drizzle-orm';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { type Db, InjectDb } from '../../core/db/db.module.js';
import { stores } from '../catalog/catalog.schema.js';
import { orderEvents, orderLines, orders } from '../orders/orders.schema.js';
import { ownRecords, storeRecordsIn } from '../regulations/records.query.js';
import { rewardRecords } from '../regulations/regulations.schema.js';
import { inPeriod, type ReportRange, reportPeriod } from './report-period.js';
import { ReportPeriodQuery } from './report-query.dto.js';
import { ReportArea, ReportStore } from './report-scope.guard.js';
import { Permission } from '../../common/decorators/permission.decorator.js';

const cents = (n: unknown) => Math.round(Number(n ?? 0) * 100) / 100;
const TOP_ITEMS = 10;

/** An order delivered in the period, by when it was delivered (D4; the expenses report's commission, D7). */
export function deliveredIn(range: Pick<ReportRange, 'from' | 'to'>, storeId?: number) {
  return and(
    eq(orders.status, 'delivered'),
    sql`exists (select 1 from ${orderEvents} where ${orderEvents.orderId} = ${orders.id} and ${orderEvents.status} = 'delivered' and ${orderEvents.at} >= ${range.from} and ${orderEvents.at} < ${range.to})`,
    storeId === undefined ? undefined : eq(orders.storeId, storeId),
  );
}

/** `?storeId=`: the store the admin picks; a partner's is always its own (ReportScopeGuard). */
export class StoreReportQuery extends ReportPeriodQuery {
  @ApiPropertyOptional({ description: 'The admin only: which store' })
  @IsOptional()
  @IsString()
  @MaxLength(12)
  storeId?: string;
}

/**
 * تقرير الإيرادات and the store's التقارير (D4): money from the orders delivered in the period, and
 * (D5) the supplier's rewards and penalties added in it.
 */
@Injectable()
export class RevenueReportService {
  constructor(@InjectDb() private readonly db: Db) {}

  private delivered(range: ReportRange, storeId?: number) {
    return deliveredIn(range, storeId);
  }

  async revenue(query: ReportPeriodQuery): Promise<RevenueReport> {
    const range = reportPeriod(query);
    const rows = await this.db
      .select({
        storeId: orders.storeId,
        name: stores.name,
        orders: count(),
        sales: sum(orders.itemsTotal),
        commission: sum(orders.appShare),
        net: sum(orders.storeGets),
      })
      .from(orders)
      .innerJoin(stores, eq(stores.id, orders.storeId))
      .where(this.delivered(range))
      .groupBy(orders.storeId, stores.name)
      .orderBy(desc(sum(orders.itemsTotal)), orders.storeId);
    // D5: the suppliers' rewards and penalties added in the period, even with nothing sold.
    const records = await this.db
      .select({
        storeId: rewardRecords.storeId,
        name: stores.name,
        rewards: sql<string | null>`sum(case when ${rewardRecords.kind} = 'reward' then ${rewardRecords.amount} else 0 end)`,
        penalties: sql<string | null>`sum(case when ${rewardRecords.kind} = 'penalty' then ${rewardRecords.amount} else 0 end)`,
      })
      .from(rewardRecords)
      .innerJoin(stores, eq(stores.id, rewardRecords.storeId))
      .where(and(eq(rewardRecords.audience, 'store'), inPeriod(rewardRecords.createdAt, range)))
      .groupBy(rewardRecords.storeId, stores.name)
      .orderBy(rewardRecords.storeId);
    const sold = new Map(rows.map((r) => [r.storeId, r]));
    const extra = new Map(records.map((r) => [r.storeId!, r]));
    const ids = [...rows.map((r) => r.storeId), ...records.map((r) => r.storeId!).filter((id) => !sold.has(id))];
    const list: RevenueRow[] = ids.map((storeId) => {
      const r = sold.get(storeId);
      const e = extra.get(storeId);
      const net = cents(r?.net);
      const rewards = cents(e?.rewards);
      const penalties = cents(e?.penalties);
      return {
        storeId,
        name: r?.name ?? e?.name ?? '',
        orders: r?.orders ?? 0,
        sales: cents(r?.sales),
        commission: cents(r?.commission),
        net,
        rewards,
        penalties,
        final: cents(net + rewards - penalties),
      };
    });
    const add = (k: Exclude<keyof RevenueRow, 'storeId' | 'name'>) => cents(list.reduce((n, r) => n + r[k], 0));
    return {
      days: range.days,
      suppliers: rows.length,
      totals: { orders: add('orders'), sales: add('sales'), commission: add('commission'), net: add('net'), rewards: add('rewards'), penalties: add('penalties'), final: add('final') },
      rows: list,
    };
  }

  async store(storeId: number, query: ReportPeriodQuery): Promise<StoreReport> {
    const range = reportPeriod(query);
    const [store] = await this.db.select({ id: stores.id, name: stores.name }).from(stores).where(eq(stores.id, storeId));
    if (!store) throw new BadRequestException('No store has this id');

    const placed = await this.db
      .select({ status: orders.status, createdAt: orders.createdAt })
      .from(orders)
      .where(and(eq(orders.storeId, storeId), inPeriod(orders.createdAt, range)));
    const hours = Array.from({ length: 24 }, () => 0);
    for (const o of placed) hours[cairoHour(o.createdAt)]! += 1;
    const n = (s: string) => placed.filter((o) => o.status === s).length;

    const [money] = await this.db
      .select({
        sales: sum(orders.itemsTotal),
        commission: sum(orders.appShare),
        net: sum(orders.storeGets),
        // Only the app's couriers hand the store cash: an order one of them carried, whatever the store does now.
        fromCouriers: sql<string | null>`sum(case when ${orders.driverId} is not null then ${orders.storeFromDriver} else 0 end)`,
      })
      .from(orders)
      .where(this.delivered(range, storeId));

    const ids = (await this.db.select({ id: orders.id }).from(orders).where(this.delivered(range, storeId))).map((r) => r.id);
    const top = ids.length
      ? await this.db
          .select({ name: orderLines.name, quantity: sum(orderLines.quantity), sales: sql<string>`sum(${orderLines.unitPrice} * ${orderLines.quantity})` })
          .from(orderLines)
          .where(inArray(orderLines.orderId, ids))
          .groupBy(orderLines.name)
          .orderBy(desc(sum(orderLines.quantity)), desc(sql`sum(${orderLines.unitPrice} * ${orderLines.quantity})`), orderLines.name)
          .limit(TOP_ITEMS)
      : [];

    const own = await ownRecords(this.db, storeRecordsIn(storeId, range));
    const net = cents(money?.net);

    return {
      days: range.days,
      store: { id: store.id, name: store.name },
      counts: { placed: placed.length, delivered: n('delivered'), rejected: n('rejected'), cancelled: n('cancelled') },
      statement: {
        sales: cents(money?.sales),
        commission: cents(money?.commission),
        net,
        fromCouriers: cents(money?.fromCouriers),
        rewards: own.rewards,
        penalties: own.penalties,
        final: cents(net + own.rewards - own.penalties),
      },
      records: own.list,
      topItems: top.map((t) => ({ name: t.name, quantity: Number(t.quantity), sales: cents(t.sales) })),
      hours,
    };
  }
}

@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin')
@Controller('admin/reports')
@Permission('reports.revenue')
export class AdminRevenueReportController {
  constructor(private readonly reports: RevenueReportService) {}

  @Get('revenue')
  @ApiOperation({ summary: 'D4 تقرير الإيرادات: per supplier that sold, its orders, sales, the app\'s commission and its net; 400 REPORT_PERIOD' })
  revenue(@Query() query: ReportPeriodQuery): Promise<RevenueReport> {
    return this.reports.revenue(query);
  }
}

/** The store's التقارير (D4, demo #22): the partner's own store, or the one the admin picks. */
@ApiTags('reports')
@ApiBearerAuth()
@ReportArea()
@Controller('reports')
@Permission('reports.revenue')
export class StoreReportController {
  constructor(private readonly reports: RevenueReportService) {}

  @Get('store')
  @ApiOperation({ summary: "D4: the store's counts, statement, top items and busy hours; the admin needs ?storeId= (400 without)" })
  store(@ReportStore() storeId: number | null, @Query() query: StoreReportQuery): Promise<StoreReport> {
    if (storeId === null) throw new BadRequestException('storeId is required');
    const { storeId: _picked, ...period } = query;
    return this.reports.store(storeId, period);
  }
}
