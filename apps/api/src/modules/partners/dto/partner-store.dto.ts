import { ApiPropertyOptional, PartialType, PickType } from '@nestjs/swagger';
import { BUSY_MINUTES } from '@tawsela/shared';
import { IsInt, IsOptional, Max, Min, ValidateIf } from 'class-validator';
import { StoreFieldsDto } from '../../catalog/dto/catalog.dto.js';

/**
 * PATCH /v1/partner/store: only what a partner may change (contract §11.1, decided 2026-11-23).
 * Any other store field is refused (400), so the fee, minimum order and the rest stay the admin's.
 */
export class PartnerStoreDto extends PartialType(PickType(StoreFieldsDto, ['opensAt', 'closesAt', 'closedNow', 'cover'] as const), {
  skipNullProperties: false,
}) {
  /** "زحمة" (L10 #21): the minutes added to the delivery time customers see; null when not busy. */
  @ApiPropertyOptional({ minimum: BUSY_MINUTES.min, maximum: BUSY_MINUTES.max, nullable: true })
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsInt()
  @Min(BUSY_MINUTES.min)
  @Max(BUSY_MINUTES.max)
  busyMinutes?: number | null;
}
