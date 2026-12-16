import { Controller, Get, Injectable, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type SpeedOrder, type SpeedReport, speedReport } from '@tawsela/shared';
import { eq, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/mysql-core';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { type Db, InjectDb } from '../../core/db/db.module.js';
import { auditLog } from '../audit/audit.schema.js';
import { stores } from '../catalog/catalog.schema.js';
import { orderEvents, orders } from '../orders/orders.schema.js';
import { users } from '../users/users.schema.js';
import { inPeriod, reportPeriod } from './report-period.js';
import { ReportPeriodQuery } from './report-query.dto.js';
import { Permission } from '../../common/decorators/permission.decorator.js';

const couriers = alias(users, 'couriers');

/** When the order first reached one of `statuses`, or null. */
const reached = (...statuses: ('awaiting_approval' | 'preparing' | 'ready' | 'out_for_delivery')[]) =>
  sql<Date | null>`(select min(${orderEvents.at}) from ${orderEvents} where ${orderEvents.orderId} = ${orders.id} and ${orderEvents.status} in (${sql.join(
    statuses.map((s) => sql`${s}`),
    sql`, `,
  )}))`.mapWith(orderEvents.at);

const between = (a: Date | null, b: Date | null) => (a && b ? Math.max(0, (b.getTime() - a.getTime()) / 60_000) : null);

/**
 * تقرير سرعة القبول والتجهيز (D10): the orders placed in the period, each with the store's minutes
 * to answer and to prepare, and the courier's from the offer to taking it; speedReport averages them.
 */
@Injectable()
export class SpeedReportService {
  constructor(@InjectDb() private readonly db: Db) {}

  async speed(query: ReportPeriodQuery): Promise<SpeedReport> {
    const range = reportPeriod(query);
    const found = await this.db
      .select({
        placedAt: orders.createdAt,
        storeId: orders.storeId,
        storeName: stores.name,
        courierId: couriers.id,
        courierFirst: couriers.firstName,
        courierLast: couriers.lastName,
        takenAt: orders.takenAt,
        // The admin gave it to him (the 🛵 in الطلبات, logged as order.assign).
        given: sql<number>`exists (select 1 from ${auditLog} where ${auditLog.action} = 'order.assign' and ${auditLog.targetType} = 'order' and ${auditLog.targetId} = ${orders.id})`,
        answeredAt: reached('awaiting_approval', 'preparing'),
        preparingAt: reached('preparing'),
        readyAt: reached('ready'),
        // Its courier may leave before تم التجهيز (B4): then preparing ends there.
        preparedAt: reached('ready', 'out_for_delivery'),
      })
      .from(orders)
      .innerJoin(stores, eq(stores.id, orders.storeId))
      .leftJoin(couriers, eq(couriers.id, orders.driverId))
      .where(inPeriod(orders.createdAt, range));
    const list: SpeedOrder[] = found.map((o) => {
      const own = o.courierId !== null && o.takenAt !== null && !Number(o.given);
      // Offered when it reached قيد التجهيز; "ابعت أي حاجة" starts at تم التجهيز.
      const offeredAt = o.preparingAt ?? o.readyAt;
      return {
        store: { id: o.storeId, name: o.storeName },
        courier: own ? { id: o.courierId!, name: `${o.courierFirst ?? ''} ${o.courierLast ?? ''}`.trim() } : null,
        acceptMinutes: between(o.placedAt, o.answeredAt),
        prepareMinutes: between(o.preparingAt, o.preparedAt),
        takeMinutes: own ? between(offeredAt, o.takenAt) : null,
      };
    });
    return speedReport(range.days, list);
  }
}

@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin')
@Controller('admin/reports')
@Permission('reports.speed')
export class AdminSpeedReportController {
  constructor(private readonly reports: SpeedReportService) {}

  @Get('speed')
  @ApiOperation({ summary: 'D10 تقرير سرعة القبول والتجهيز: per store the minutes to accept and prepare, per courier the minutes from the offer to taking it; 400 REPORT_PERIOD' })
  speed(@Query() query: ReportPeriodQuery): Promise<SpeedReport> {
    return this.reports.speed(query);
  }
}
