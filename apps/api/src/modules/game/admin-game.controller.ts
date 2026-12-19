import { BadRequestException, Body, Controller, Get, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type AdminGameSettings, cairoDay, type GameSettings, gameSettingsProblem, gameWeekStart } from '@tawsela/shared';
import { type AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Permission } from '../../common/decorators/permission.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { AuditService } from '../audit/audit.service.js';
import { GameSettingsDto } from './dto/game.dto.js';
import { GameRepository } from './game.repository.js';

/** `/v1/admin/game`: الإعدادات › وصّلها: the switch, the stamps, the order rule, the prizes and this week. */
@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin')
@Controller('admin/game')
export class AdminGameController {
  constructor(
    private readonly repo: GameRepository,
    private readonly audit: AuditService,
  ) {}

  @Get('settings')
  @ApiOperation({ summary: "وصّلها's settings and this week's players, stamps, bags and prizes paid" })
  @Permission('game.read')
  async settings(): Promise<AdminGameSettings> {
    return this.view(await this.repo.settings());
  }

  @Patch('settings')
  @Permission('game.settings')
  async update(@CurrentUser() me: AuthUser, @Body() body: GameSettingsDto): Promise<AdminGameSettings> {
    const change: Partial<GameSettings> = {
      enabled: body.enabled,
      stampsNeeded: body.stampsNeeded,
      needsOrder: body.needsOrder,
      prizes: body.prizes?.map((p) => ({ kind: p.kind, amount: p.amount, weight: p.weight })),
    };
    const problem = gameSettingsProblem(change);
    if (problem) throw new BadRequestException(`Invalid ${problem}`);
    const before = await this.repo.settings();
    const after = await this.repo.update(change);
    await this.audit.record(me.id, 'settings.game', { type: 'settings', id: 1, name: 'وصّلها' }, { before, after });
    return this.view(after);
  }

  private async view(settings: GameSettings): Promise<AdminGameSettings> {
    return { ...settings, week: await this.repo.week(gameWeekStart(cairoDay(new Date()))) };
  }
}
