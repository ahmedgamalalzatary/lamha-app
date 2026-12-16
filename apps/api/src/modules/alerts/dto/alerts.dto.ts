import { ApiPropertyOptional } from '@nestjs/swagger';
import { ALERT_MINUTES } from '@tawsela/shared';
import { IsInt, IsOptional, Max, Min } from 'class-validator';

/** PATCH /v1/admin/alerts/settings: either field, whole minutes. */
export class AlertSettingsDto {
  @ApiPropertyOptional({ minimum: ALERT_MINUTES.min, maximum: ALERT_MINUTES.max, example: 5, description: 'Minutes before a store that has not accepted an order rings the bell' })
  @IsOptional()
  @IsInt()
  @Min(ALERT_MINUTES.min)
  @Max(ALERT_MINUTES.max)
  storeAcceptMinutes?: number;

  @ApiPropertyOptional({ minimum: ALERT_MINUTES.min, maximum: ALERT_MINUTES.max, example: 10, description: 'Minutes after preparing starts before a delivery with no driver rings the bell' })
  @IsOptional()
  @IsInt()
  @Min(ALERT_MINUTES.min)
  @Max(ALERT_MINUTES.max)
  driverWaitMinutes?: number;
}
