import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PAYOUT_OPTIONS, type PayoutOption, TIER_LIMITS } from '@tawsela/shared';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsNumber, IsOptional, Max, Min, ValidateNested } from 'class-validator';

const MONEY = { maxDecimalPlaces: 2 } as const;

/** PATCH /v1/admin/settings/delivery: any of the fields. */
export class DeliverySettingsDto {
  @ApiPropertyOptional({ minimum: 0, example: 20, description: 'What the first base km cost' })
  @IsOptional()
  @IsNumber(MONEY)
  @Min(0)
  @Max(10_000)
  baseFee?: number;

  @ApiPropertyOptional({ minimum: 0, example: 2 })
  @IsOptional()
  @IsNumber(MONEY)
  @Min(0)
  @Max(1000)
  baseKm?: number;

  @ApiPropertyOptional({ minimum: 0, example: 10, description: 'Each started km over the base' })
  @IsOptional()
  @IsNumber(MONEY)
  @Min(0)
  @Max(10_000)
  perKm?: number;

  @ApiPropertyOptional({ enum: PAYOUT_OPTIONS })
  @IsOptional()
  @IsIn(PAYOUT_OPTIONS)
  payoutOption?: PayoutOption;

  @ApiPropertyOptional({ minimum: 0, maximum: 100, example: 10 })
  @IsOptional()
  @IsNumber(MONEY)
  @Min(0)
  @Max(100)
  appPercent?: number;
}

/** A row of the distance table (C1); tiersProblem checks the rows together. */
export class DeliveryTierDto {
  @ApiProperty({ minimum: 0, example: 2 })
  @IsNumber(MONEY)
  @Min(0)
  @Max(TIER_LIMITS.km)
  fromKm: number;

  @ApiProperty({ minimum: 0, example: 3 })
  @IsNumber(MONEY)
  @Min(0)
  @Max(TIER_LIMITS.km)
  toKm: number;

  @ApiProperty({ minimum: 0, example: 25, description: 'تكلفة الكابتن' })
  @IsNumber(MONEY)
  @Min(0)
  @Max(TIER_LIMITS.money)
  driverAmount: number;

  @ApiProperty({ minimum: 0, example: 15, description: 'تكلفة العميل' })
  @IsNumber(MONEY)
  @Min(0)
  @Max(TIER_LIMITS.money)
  clientFee: number;

  @ApiProperty({ minimum: 0, example: 9.99, description: 'رسوم الخدمة' })
  @IsNumber(MONEY)
  @Min(0)
  @Max(TIER_LIMITS.money)
  serviceFee: number;

  @ApiProperty({ type: Number, nullable: true, example: 3, description: 'An amount off تكلفة العميل; null for none' })
  @IsOptional()
  @IsNumber(MONEY)
  @Min(0)
  @Max(TIER_LIMITS.money)
  discount: number | null;
}

/** PUT /v1/admin/settings/delivery-tiers */
export class DeliveryTiersDto {
  @ApiProperty({ type: [DeliveryTierDto] })
  @IsArray()
  @ArrayMaxSize(TIER_LIMITS.rows)
  @ValidateNested({ each: true })
  @Type(() => DeliveryTierDto)
  tiers: DeliveryTierDto[];
}

/** POST /v1/admin/settings/delivery-tiers/stores */
export class DeliveryTiersStoresDto {
  @ApiProperty()
  @IsBoolean()
  on: boolean;
}
