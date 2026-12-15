import { Body, Controller, Get, HttpCode, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import type { CrashReportPage } from '@tawsela/shared';
import type { AuthUser } from '../../common/decorators/current-user.decorator.js';
import { SignInOptional } from '../../common/decorators/public.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { CrashReportsService } from './crash-reports.service.js';
import { CrashReportDto, CrashReportQuery } from './dto/crash-reports.dto.js';
import { Permission } from '../../common/decorators/permission.decorator.js';

/** How many reports one address may send a minute: a crash loop sends a few, never hundreds. */
export const CRASH_REPORTS_PER_MINUTE = 20;

/** `/v1/crash-reports`: the app sends one when its code fails. Open to anyone, signed in or not. */
@ApiTags('app')
@Controller('crash-reports')
export class CrashReportsController {
  constructor(private readonly reports: CrashReportsService) {}

  @SignInOptional()
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: CRASH_REPORTS_PER_MINUTE, ttl: 60_000 } })
  @Post()
  @HttpCode(204)
  @ApiOperation({ summary: 'What failed in the app, on which phone and build; the account comes from the sign-in, if any' })
  async create(@Body() body: CrashReportDto, @Req() req: { user?: AuthUser }): Promise<void> {
    await this.reports.record(body, req.user?.id);
  }
}

/** `/v1/admin/crash-reports`: the dashboard's تقارير الأعطال. Admins only. */
@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin')
@Controller('admin/crash-reports')
@Permission('crash_reports.read')
export class AdminCrashReportsController {
  constructor(private readonly reports: CrashReportsService) {}

  @Get()
  list(@Query() query: CrashReportQuery): Promise<CrashReportPage> {
    return this.reports.list(query.before);
  }
}
