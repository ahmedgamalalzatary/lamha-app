import { Body, Controller, Get, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type AdminBotSettings, type BotSettings, cairoDay } from '@tawsela/shared';
import { type AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Permission } from '../../common/decorators/permission.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { AuditService } from '../audit/audit.service.js';
import { BotModel } from './bot-model.js';
import { BotRepository } from './bot.repository.js';
import { BotSettingsDto } from './dto/admin-bot.dto.js';

/** `/v1/admin/bot`: الإعدادات › مساعد وصّل (E2): the switch, the daily questions and today's use. */
@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin')
@Controller('admin/bot')
export class AdminBotController {
  constructor(
    private readonly repo: BotRepository,
    private readonly model: BotModel,
    private readonly audit: AuditService,
  ) {}

  @Get('settings')
  @ApiOperation({ summary: "The switch, the daily questions, whether the AI is set up, and today's questions and customers" })
  @Permission('bot.read')
  async settings(): Promise<AdminBotSettings> {
    return this.view(await this.repo.settings());
  }

  @Patch('settings')
  @Permission('bot.settings')
  async update(@CurrentUser() me: AuthUser, @Body() body: BotSettingsDto): Promise<AdminBotSettings> {
    const before = await this.repo.settings();
    const after = await this.repo.update({ enabled: body.enabled, dailyLimit: body.dailyLimit });
    await this.audit.record(me.id, 'settings.bot', { type: 'settings', id: 1, name: 'مساعد وصّل' }, { before, after });
    return this.view(after);
  }

  private async view(settings: BotSettings): Promise<AdminBotSettings> {
    return { ...settings, ready: this.model.enabled(), today: await this.repo.usage(cairoDay(new Date())) };
  }
}
