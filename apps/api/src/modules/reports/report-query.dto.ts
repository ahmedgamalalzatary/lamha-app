import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';

/**
 * `?from=&to=` of every report: Cairo days "YYYY-MM-DD"; neither means the last 30 days. reportPeriod
 * checks them (400 REPORT_PERIOD).
 */
export class ReportPeriodQuery {
  @ApiPropertyOptional({ example: '2026-11-01' })
  @IsOptional()
  @IsString()
  @MaxLength(10)
  from?: string;

  @ApiPropertyOptional({ example: '2026-11-30' })
  @IsOptional()
  @IsString()
  @MaxLength(10)
  to?: string;
}
