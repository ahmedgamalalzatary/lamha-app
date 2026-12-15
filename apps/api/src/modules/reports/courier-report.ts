import { Controller, Get, Injectable, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { cairoDay, type CourierOrder, type CourierReport, courierReport } from '@tawsela/shared';
import { and, eq, isNotNull, sql } from 'drizzle-orm';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { type Db, InjectDb } from '../../core/db/db.module.js';
import { zones } from '../addresses/addresses.schema.js';
import { stores } from '../catalog/catalog.schema.js';
import { orderEvents, orders } from '../orders/orders.schema.js';
import { users } from '../users/users.schema.js';
import { inPeriod, reportPeriod } from './report-period.js';
import { ReportPeriodQuery } from './report-query.dto.js';
import { Permission } from '../../common/decorators/permission.decorator.js';

/**
 * D16 إحصائيات المندوبين: the orders a courier delivered in the period (by the time of تم التوصيل),
 * each from taking it; shared courierReport works out the numbers.
 */
@Injectable()
export class CourierReportService {
  constructor(@InjectDb() private readonly db: Db) {}

  async report(query: ReportPeriodQuery): Promise<CourierReport> {
    const range = reportPeriod(query);
    const rows = await this.db
      .select({
        courierId: orders.driverId,
        firstName: users.firstName,
        lastName: users.lastName,
        phone: users.phone,
        zone: zones.name,
        fee: orders.deliveryFee,
        earning: orders.driverFee,
        takenAt: orders.takenAt,
        deliveredAt: orderEvents.at,
      })
      .from(orders)
      .innerJoin(orderEvents, and(eq(orderEvents.orderId, orders.id), eq(orderEvents.status, 'delivered')))
      .innerJoin(users, eq(users.id, orders.driverId))
      .innerJoin(stores, eq(stores.id, orders.storeId))
      // ابعت أي حاجة picks up in its own zone; every other order at the store.
      .leftJoin(zones, eq(zones.id, sql`coalesce(${orders.sendFromZoneId}, ${stores.zoneId})`))
      .where(and(eq(orders.status, 'delivered'), isNotNull(orders.driverId), isNotNull(orders.takenAt), inPeriod(orderEvents.at, range)));
    const list: CourierOrder[] = rows.map((r) => ({
      courierId: r.courierId!,
      courier: `${r.firstName} ${r.lastName}`.trim(),
      phone: r.phone,
      zone: r.zone,
      fee: Number(r.fee),
      earning: Number(r.earning ?? 0),
      takenAt: r.takenAt!.toISOString(),
      deliveredAt: r.deliveredAt.toISOString(),
      day: cairoDay(r.deliveredAt),
    }));
    return courierReport(range.days, list);
  }
}

@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin')
@Controller('admin/reports/couriers')
@Permission('reports.couriers')
export class AdminCourierReportController {
  constructor(private readonly reports: CourierReportService) {}

  @Get()
  @ApiOperation({ summary: 'D16 إحصائيات المندوبين: the orders couriers delivered in the period, per courier and zone' })
  report(@Query() query: ReportPeriodQuery): Promise<CourierReport> {
    return this.reports.report(query);
  }
}
