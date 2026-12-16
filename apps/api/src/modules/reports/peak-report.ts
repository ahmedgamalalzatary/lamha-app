import { Controller, Get, Injectable, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { isLateDelivery, type PeakOrder, type PeakReport, peakReport } from '@tawsela/shared';
import { eq, sql } from 'drizzle-orm';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { type Db, InjectDb } from '../../core/db/db.module.js';
import { stores } from '../catalog/catalog.schema.js';
import { orderEvents, orders } from '../orders/orders.schema.js';
import { inPeriod, reportPeriod } from './report-period.js';
import { ReportPeriodQuery } from './report-query.dto.js';
import { Permission } from '../../common/decorators/permission.decorator.js';

/** When the order first reached one of `statuses`, or null. */
const reached = (...statuses: ('preparing' | 'ready' | 'out_for_delivery' | 'delivered')[]) =>
  sql<Date | null>`(select min(${orderEvents.at}) from ${orderEvents} where ${orderEvents.orderId} = ${orders.id} and ${orderEvents.status} in (${sql.join(
    statuses.map((s) => sql`${s}`),
    sql`, `,
  )}))`.mapWith(orderEvents.at);

const between = (a: Date | null, b: Date | null) => (a && b ? Math.max(0, (b.getTime() - a.getTime()) / 60_000) : null);

/**
 * تقرير ساعات الذروة (D9): the orders placed in the period by Cairo hour and weekday, with each one's
 * minutes to accept, prepare and deliver; the shared peakReport counts them.
 */
@Injectable()
export class PeakReportService {
  constructor(@InjectDb() private readonly db: Db) {}

  async peakHours(query: ReportPeriodQuery): Promise<PeakReport> {
    const range = reportPeriod(query);
    const found = await this.db
      .select({
        placedAt: orders.createdAt,
        status: orders.status,
        mode: orders.mode,
        scheduledFor: orders.scheduledFor,
        value: orders.total,
        storeId: orders.storeId,
        storeName: stores.name,
        promised: stores.deliveryMinutes,
        preparingAt: reached('preparing'),
        // Its courier may leave before تم التجهيز (B4): then preparing ends there.
        readyAt: reached('ready', 'out_for_delivery'),
        deliveredAt: reached('delivered'),
      })
      .from(orders)
      .innerJoin(stores, eq(stores.id, orders.storeId))
      .where(inPeriod(orders.createdAt, range));
    const list: PeakOrder[] = found.map((o) => {
      const delivered = o.status === 'delivered' && o.mode === 'delivery' && o.deliveredAt ? o.deliveredAt : null;
      return {
        placedAt: o.placedAt.toISOString(),
        status: o.status,
        store: { id: o.storeId, name: o.storeName },
        value: Number(o.value),
        deliveryMinutes: between(o.placedAt, delivered),
        late: delivered ? isLateDelivery({ placedAt: o.placedAt, scheduledFor: o.scheduledFor, deliveredAt: delivered, promisedMinutes: o.promised }) : null,
        acceptMinutes: between(o.placedAt, o.preparingAt),
        prepareMinutes: between(o.preparingAt, o.readyAt),
      };
    });
    return peakReport(range.days, list);
  }
}

@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin')
@Controller('admin/reports')
@Permission('reports.peak_hours')
export class AdminPeakReportController {
  constructor(private readonly reports: PeakReportService) {}

  @Get('peak-hours')
  @ApiOperation({ summary: 'D9 تقرير ساعات الذروة: the orders placed in the period by Cairo hour and weekday, peak against the rest, the suppliers slower at peak and notes; 400 REPORT_PERIOD' })
  peakHours(@Query() query: ReportPeriodQuery): Promise<PeakReport> {
    return this.reports.peakHours(query);
  }
}
