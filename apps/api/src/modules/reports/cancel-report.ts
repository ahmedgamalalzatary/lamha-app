import { Controller, Get, Injectable, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type CancelRow, type CancelsReport, cancelsReport } from '@tawsela/shared';
import { and, count, eq, inArray, isNotNull } from 'drizzle-orm';
import { alias } from 'drizzle-orm/mysql-core';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { type Db, InjectDb } from '../../core/db/db.module.js';
import { stores } from '../catalog/catalog.schema.js';
import { orders } from '../orders/orders.schema.js';
import { users } from '../users/users.schema.js';
import { inPeriod, reportPeriod } from './report-period.js';
import { ReportPeriodQuery } from './report-query.dto.js';
import { deliveredIn } from './revenue-report.js';
import { Permission } from '../../common/decorators/permission.decorator.js';

const customers = alias(users, 'customers');
const couriers = alias(users, 'couriers');
const nameOf = (u: { firstName: string; lastName: string }) => `${u.firstName} ${u.lastName}`.trim();
const codeOf = (id: number) => String(100000 + id);

/**
 * تقرير الطلبات الملغية (D8): the orders cancelled or rejected in the period, by when they stopped
 * (cancelled_at, D1). The shared cancelsReport counts them; the rate is against the deliveries.
 */
@Injectable()
export class CancelReportService {
  constructor(@InjectDb() private readonly db: Db) {}

  async cancellations(query: ReportPeriodQuery): Promise<CancelsReport> {
    const range = reportPeriod(query);
    const found = await this.db
      .select({
        id: orders.id,
        status: orders.status,
        placedAt: orders.createdAt,
        cancelledAt: orders.cancelledAt,
        storeId: orders.storeId,
        storeName: stores.name,
        customer: { id: customers.id, firstName: customers.firstName, lastName: customers.lastName, phone: customers.phone },
        courierId: couriers.id,
        courierFirst: couriers.firstName,
        courierLast: couriers.lastName,
        stage: orders.cancelStage,
        party: orders.cancelParty,
        reason: orders.cancelReason,
        note: orders.cancelNote,
        value: orders.total,
        commission: orders.appShare,
      })
      .from(orders)
      .innerJoin(stores, eq(stores.id, orders.storeId))
      .innerJoin(customers, eq(customers.id, orders.customerId))
      .leftJoin(couriers, eq(couriers.id, orders.driverId))
      .where(and(inArray(orders.status, ['cancelled', 'rejected']), isNotNull(orders.cancelledAt), inPeriod(orders.cancelledAt, range)));
    const rows: CancelRow[] = found.map((o) => ({
      id: o.id,
      code: codeOf(o.id),
      status: o.status as CancelRow['status'],
      placedAt: o.placedAt.toISOString(),
      cancelledAt: o.cancelledAt!.toISOString(),
      store: { id: o.storeId, name: o.storeName },
      customer: { id: o.customer.id, name: nameOf(o.customer), phone: o.customer.phone },
      courier: o.courierId === null ? null : { id: o.courierId, name: nameOf({ firstName: o.courierFirst ?? '', lastName: o.courierLast ?? '' }) },
      stage: o.stage,
      party: o.party,
      reason: o.reason,
      note: o.note,
      value: Number(o.value),
      commission: Number(o.commission),
      minutes: Math.max(0, Math.round((o.cancelledAt!.getTime() - o.placedAt.getTime()) / 60_000)),
    }));
    const [done] = await this.db.select({ n: count() }).from(orders).where(deliveredIn(range));
    return cancelsReport(range.days, rows, done?.n ?? 0);
  }
}

@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin')
@Controller('admin/reports')
@Permission('reports.cancellations')
export class AdminCancelReportController {
  constructor(private readonly reports: CancelReportService) {}

  @Get('cancellations')
  @ApiOperation({ summary: 'D8 تقرير الطلبات الملغية: the orders cancelled or rejected in the period, grouped, the top suppliers, customers and couriers, notes and a row per order; 400 REPORT_PERIOD' })
  cancellations(@Query() query: ReportPeriodQuery): Promise<CancelsReport> {
    return this.reports.cancellations(query);
  }
}
