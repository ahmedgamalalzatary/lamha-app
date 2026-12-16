import { BadRequestException, Body, Controller, Get, Injectable, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { DEFAULT_TICKET_BANDS, TICKET_MEASURES, type TicketBands, ticketBandsProblem, type TicketReport, ticketReport, type TicketReportRow, ticketTimes } from '@tawsela/shared';
import { Type } from 'class-transformer';
import { IsInt, ValidateNested } from 'class-validator';
import { eq } from 'drizzle-orm';
import { alias } from 'drizzle-orm/mysql-core';
import { type AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Permission } from '../../common/decorators/permission.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { type Db, InjectDb } from '../../core/db/db.module.js';
import { AuditService, nameOf } from '../audit/audit.service.js';
import { stores } from '../catalog/catalog.schema.js';
import { orders } from '../orders/orders.schema.js';
import { ticketReportBands, tickets } from '../support/support.schema.js';
import { signedFiles } from '../uploads/private-files.js';
import { users } from '../users/users.schema.js';
import { inPeriod, reportPeriod } from './report-period.js';
import { ReportPeriodQuery } from './report-query.dto.js';

const handlers = alias(users, 'handlers');
const codeOf = (id: number) => String(100000 + id);
const iso = (d: Date | null) => d?.toISOString() ?? null;

class TicketBandDto {
  @ApiProperty()
  @IsInt()
  min: number;

  @ApiProperty()
  @IsInt()
  max: number;
}

/** PUT /v1/admin/reports/tickets/bands: whole minutes per measure (ticketBandsProblem). */
export class TicketBandsDto implements TicketBands {
  @ApiProperty({ type: TicketBandDto })
  @ValidateNested()
  @Type(() => TicketBandDto)
  accept: TicketBandDto;

  @ApiProperty({ type: TicketBandDto })
  @ValidateNested()
  @Type(() => TicketBandDto)
  resolve: TicketBandDto;

  @ApiProperty({ type: TicketBandDto })
  @ValidateNested()
  @Type(() => TicketBandDto)
  total: TicketBandDto;
}

/** تقرير الشكاوى والاقتراحات (B2, item 13): every ticket sent in the period, timed; ticketReport sums them. */
@Injectable()
export class TicketReportService {
  constructor(@InjectDb() private readonly db: Db) {}

  async report(query: ReportPeriodQuery): Promise<TicketReport> {
    const range = reportPeriod(query);
    const found = await this.db
      .select({
        ticket: tickets,
        from: { id: users.id, firstName: users.firstName, lastName: users.lastName, phone: users.phone, role: users.role },
        handler: { id: handlers.id, firstName: handlers.firstName, lastName: handlers.lastName },
        storeName: stores.name,
      })
      .from(tickets)
      .innerJoin(users, eq(users.id, tickets.customerId))
      .leftJoin(handlers, eq(handlers.id, tickets.takenById))
      .leftJoin(orders, eq(orders.id, tickets.orderId))
      .leftJoin(stores, eq(stores.id, orders.storeId))
      .where(inPeriod(tickets.createdAt, range));
    const rows: TicketReportRow[] = found.map(({ ticket: t, from, handler, storeName }) => {
      const at = { createdAt: t.createdAt.toISOString(), takenAt: iso(t.takenAt), doneAt: iso(t.doneAt) };
      return {
        id: t.id,
        type: t.type,
        status: t.status,
        text: t.text,
        items: t.items,
        // S8 a: signed links for the admin, never the stored paths.
        photos: signedFiles(t.photos),
        order: t.orderId !== null ? { id: t.orderId, code: codeOf(t.orderId), store: storeName ?? '' } : null,
        from: { id: from.id, name: nameOf(from), phone: from.phone, role: from.role === 'driver' ? 'driver' : 'customer' },
        handler: handler?.id ? { id: handler.id, name: nameOf({ firstName: handler.firstName ?? '', lastName: handler.lastName ?? '' }) } : null,
        ...at,
        ...ticketTimes(at),
      };
    });
    return ticketReport(range.days, await this.bands(), rows);
  }

  /** The saved bands; the reference's for a measure with no row. */
  async bands(): Promise<TicketBands> {
    const saved = await this.db.select().from(ticketReportBands);
    const out = structuredClone(DEFAULT_TICKET_BANDS);
    for (const row of saved) out[row.measure] = { min: row.minMinutes, max: row.maxMinutes };
    return out;
  }

  async setBands(bands: TicketBands): Promise<TicketBands> {
    const problem = ticketBandsProblem(bands);
    if (problem) throw new BadRequestException(`The ${problem} band must be whole minutes, its start before its end, within its scale`);
    await this.db.transaction(async (tx) => {
      for (const measure of TICKET_MEASURES) {
        const { min, max } = bands[measure];
        await tx.insert(ticketReportBands).values({ measure, minMinutes: min, maxMinutes: max }).onDuplicateKeyUpdate({ set: { minMinutes: min, maxMinutes: max } });
      }
    });
    return this.bands();
  }
}

@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin')
@Controller('admin/reports/tickets')
export class AdminTicketReportController {
  constructor(
    private readonly reports: TicketReportService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'B2 تقرير الشكاوى والاقتراحات: counts, average minutes, band compliance and every ticket of the period; 400 REPORT_PERIOD' })
  @Permission('reports.tickets')
  report(@Query() query: ReportPeriodQuery): Promise<TicketReport> {
    return this.reports.report(query);
  }

  @Put('bands')
  @ApiOperation({ summary: 'The bands of minutes per measure; logged' })
  @Permission('reports.tickets.bands')
  async setBands(@CurrentUser() me: AuthUser, @Body() body: TicketBandsDto): Promise<TicketBands> {
    const before = await this.reports.bands();
    const after = await this.reports.setBands(body);
    await this.audit.record(me.id, 'settings.ticket_bands', { type: 'settings', id: 1, name: 'نطاقات أداء الشكاوى' }, { before, after });
    return after;
  }
}
