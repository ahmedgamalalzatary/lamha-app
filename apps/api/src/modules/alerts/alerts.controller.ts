import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseIntPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AdminAlertPage, AlertSettings } from '@tawsela/shared';
import { type AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Permission } from '../../common/decorators/permission.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { AuditService } from '../audit/audit.service.js';
import { AuditQuery } from '../audit/dto/audit.dto.js';
import { AdminAlertsService } from './alerts.service.js';
import { AlertSettingsDto } from './dto/alerts.dto.js';

/** Router for `/v1/admin/alerts`: the dashboard bell and its settings (A2, items 6 and 6.1). */
@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin')
@Controller('admin/alerts')
export class AdminAlertsController {
  constructor(
    private readonly alerts: AdminAlertsService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'The newest 50 alerts this account can see, each read or not, and the unread count' })
  @Permission('notifications.read')
  page(@CurrentUser() me: AuthUser, @Query() query: AuditQuery): Promise<AdminAlertPage> {
    return this.alerts.page(me, query.before);
  }

  @Post('read-all')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Permission('notifications.read')
  readAll(@CurrentUser() me: AuthUser): Promise<void> {
    return this.alerts.readAll(me);
  }

  @Post(':id/read')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Permission('notifications.read')
  read(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number): Promise<void> {
    return this.alerts.read(me, id);
  }

  @Get('settings')
  @Permission('notifications.settings')
  settings(): Promise<AlertSettings> {
    return this.alerts.settings();
  }

  @Patch('settings')
  @Permission('notifications.settings')
  async update(@CurrentUser() me: AuthUser, @Body() body: AlertSettingsDto): Promise<AlertSettings> {
    const before = await this.alerts.settings();
    const after = await this.alerts.updateSettings(body);
    await this.audit.record(me.id, 'settings.alerts', { type: 'settings', id: 1, name: 'إعدادات التنبيهات' }, { before, after });
    return after;
  }
}
