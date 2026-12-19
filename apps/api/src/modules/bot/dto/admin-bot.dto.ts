import { ApiPropertyOptional } from '@nestjs/swagger';
import { BOT_DAILY_LIMIT_RANGE } from '@tawsela/shared';
import { IsBoolean, IsInt, IsOptional, Max, Min } from 'class-validator';

/** PATCH /v1/admin/bot/settings: either field. */
export class BotSettingsDto {
  @ApiPropertyOptional({ example: true, description: 'Off: every customer gets 503 BOT_OFF at once' })
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @ApiPropertyOptional({ minimum: BOT_DAILY_LIMIT_RANGE.min, maximum: BOT_DAILY_LIMIT_RANGE.max, example: 50, description: 'Questions each customer may ask a Cairo day' })
  @IsOptional()
  @IsInt()
  @Min(BOT_DAILY_LIMIT_RANGE.min)
  @Max(BOT_DAILY_LIMIT_RANGE.max)
  dailyLimit?: number;
}
