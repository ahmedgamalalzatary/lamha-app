import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseIntPipe, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { RecordsPage, Regulation, RegulationsPage, RewardRecord } from '@tawsela/shared';
import { type AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { AuditService } from '../audit/audit.service.js';
import { RecordDto, RecordsQuery, RegulationDto } from './regulations.dto.js';
import { RegulationsService } from './regulations.service.js';
import { Permission } from '../../common/decorators/permission.decorator.js';

/** اللوائح (D5): the regulations the records use. */
@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin')
@Controller('admin/regulations')
export class AdminRegulationsController {
  constructor(
    private readonly regulations: RegulationsService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @ApiOperation({ summary: "Every regulation with its uses, and the page's cards" })
  @Permission('regulations.read', 'records.read')
  list(): Promise<RegulationsPage> {
    return this.regulations.regulations();
  }

  @Post()
  @Permission('regulations.manage')
  async add(@CurrentUser() me: AuthUser, @Body() body: RegulationDto): Promise<Regulation> {
    const made = await this.regulations.addRegulation(body);
    await this.audit.record(me.id, 'regulation.create', { type: 'regulation', id: made.id, name: made.name }, { kind: made.kind, audience: made.audience, amount: made.amount, active: made.active });
    return made;
  }

  @Put(':id')
  @ApiOperation({ summary: 'Changes a regulation; one with records keeps its kind and audience (409 REGULATION_USED)' })
  @Permission('regulations.manage')
  async update(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() body: RegulationDto): Promise<Regulation> {
    const saved = await this.regulations.updateRegulation(id, body);
    await this.audit.record(me.id, 'regulation.update', { type: 'regulation', id, name: saved.name }, { kind: saved.kind, audience: saved.audience, amount: saved.amount, active: saved.active });
    return saved;
  }
}

/** المكافآت والمخالفات (D5): rewards and penalties on couriers and suppliers. */
@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin')
@Controller('admin/records')
export class AdminRecordsController {
  constructor(
    private readonly regulations: RegulationsService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'The records added in the period (?from=&to=, 400 REPORT_PERIOD), searched and filtered, with their totals' })
  @Permission('records.read')
  list(@Query() query: RecordsQuery): Promise<RecordsPage> {
    return this.regulations.records(query);
  }

  @Get(':id')
  @Permission('records.read')
  one(@Param('id', ParseIntPipe) id: number): Promise<RewardRecord> {
    return this.regulations.record(id);
  }

  @Post()
  @ApiOperation({ summary: 'Adds one and tells the courier or the store (422 RECORD_WHO, REGULATION_SUSPENDED)' })
  @Permission('records.create')
  async add(@CurrentUser() me: AuthUser, @Body() body: RecordDto): Promise<RewardRecord> {
    const made = await this.regulations.addRecord(me.id, body);
    await this.audit.record(me.id, 'record.create', this.target(made), this.details(made));
    return made;
  }

  @Put(':id')
  @Permission('records.update')
  async update(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() body: RecordDto): Promise<RewardRecord> {
    const saved = await this.regulations.updateRecord(id, body);
    await this.audit.record(me.id, 'record.update', this.target(saved), this.details(saved));
    return saved;
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Permission('records.delete')
  async remove(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number): Promise<void> {
    const gone = await this.regulations.removeRecord(id);
    await this.audit.record(me.id, 'record.delete', this.target(gone), this.details(gone));
  }

  private target(r: RewardRecord) {
    return { type: 'record' as const, id: r.id, name: `${r.regulation.name}: ${r.who.name}` };
  }

  private details(r: RewardRecord) {
    return { kind: r.kind, audience: r.audience, whoId: r.who.id, amount: r.amount, reason: r.reason, orderId: r.order?.id ?? null, ticketId: r.ticket?.id ?? null };
  }
}
