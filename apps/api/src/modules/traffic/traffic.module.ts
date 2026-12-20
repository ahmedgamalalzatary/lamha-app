import { Controller, Get, Module, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { TrafficReport } from '@tawsela/shared';
import { Permission } from '../../common/decorators/permission.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { ReportPeriodQuery } from '../reports/report-query.dto.js';
import { TrafficService } from './traffic.service.js';

@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin')
@Controller('admin/reports/traffic')
@Permission('reports.traffic')
export class AdminTrafficReportController {
  constructor(private readonly traffic: TrafficService) {}

  @Get()
  @ApiOperation({ summary: 'تقرير الزيارات: requests and people per second, minute, hour and Cairo day in the period, peak and average; 400 REPORT_PERIOD' })
  report(@Query() query: ReportPeriodQuery): Promise<TrafficReport> {
    return this.traffic.report(query);
  }
}

/** الزيارات [Owner, 2026-12-20]. configureApp counts each request through TrafficService. */
@Module({ controllers: [AdminTrafficReportController], providers: [TrafficService], exports: [TrafficService] })
export class TrafficModule {}
