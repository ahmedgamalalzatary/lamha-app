import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  RECORD_AMOUNT_MAX,
  RECORD_AUDIENCES,
  RECORD_KINDS,
  RECORD_NOTES_LIMIT,
  RECORD_REASON_LIMIT,
  type RecordAudience,
  type RecordKind,
  REGULATION_NAME_LIMIT,
} from '@tawsela/shared';
import { IsBoolean, IsIn, IsInt, IsNumber, IsOptional, IsString, Max, MaxLength, Min, ValidateBy } from 'class-validator';
import { ReportPeriodQuery } from '../reports/report-query.dto.js';

const NotBlank = () =>
  ValidateBy({ name: 'notBlank', validator: { validate: (v: unknown) => typeof v === 'string' && v.trim() !== '', defaultMessage: () => '$property must not be empty' } });

/** POST and PUT /v1/admin/regulations. */
export class RegulationDto {
  @ApiProperty({ maxLength: REGULATION_NAME_LIMIT, example: 'تأخير في التوصيل' })
  @IsString()
  @NotBlank()
  @MaxLength(REGULATION_NAME_LIMIT + 20)
  name: string;

  @ApiProperty({ enum: RECORD_KINDS })
  @IsIn(RECORD_KINDS)
  kind: RecordKind;

  @ApiProperty({ enum: RECORD_AUDIENCES })
  @IsIn(RECORD_AUDIENCES)
  audience: RecordAudience;

  @ApiProperty({ example: 20, description: 'The default amount; 0 for none' })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(RECORD_AMOUNT_MAX)
  amount: number;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

/** POST and PUT /v1/admin/records. */
export class RecordDto {
  @ApiProperty()
  @IsInt()
  @Min(1)
  regulationId: number;

  @ApiPropertyOptional({ description: "The courier's account, for a courier's regulation" })
  @IsOptional()
  @IsInt()
  @Min(1)
  driverId?: number;

  @ApiPropertyOptional({ description: "The store, for a supplier's regulation" })
  @IsOptional()
  @IsInt()
  @Min(1)
  storeId?: number;

  @ApiProperty({ example: 20 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(RECORD_AMOUNT_MAX)
  amount: number;

  @ApiProperty({ maxLength: RECORD_REASON_LIMIT })
  @IsString()
  @NotBlank()
  @MaxLength(RECORD_REASON_LIMIT + 20)
  reason: string;

  @ApiPropertyOptional({ maxLength: RECORD_NOTES_LIMIT })
  @IsOptional()
  @IsString()
  @MaxLength(RECORD_NOTES_LIMIT + 20)
  notes?: string;

  @ApiPropertyOptional({ description: 'One of his, or the store’s, orders' })
  @IsOptional()
  @IsInt()
  @Min(1)
  orderId?: number;

  @ApiPropertyOptional({ description: 'A complaint’s number (الشكاوى والاقتراحات)' })
  @IsOptional()
  @IsInt()
  @Min(1)
  ticketId?: number;
}

/** GET /v1/admin/records: the period, a search and two filters. */
export class RecordsQuery extends ReportPeriodQuery {
  @ApiPropertyOptional({ description: 'A phone, a name, notes, a regulation, a record number or a complaint number (#12)' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({ enum: RECORD_KINDS })
  @IsOptional()
  @IsIn(RECORD_KINDS)
  kind?: RecordKind;

  @ApiPropertyOptional({ enum: RECORD_AUDIENCES })
  @IsOptional()
  @IsIn(RECORD_AUDIENCES)
  audience?: RecordAudience;
}
