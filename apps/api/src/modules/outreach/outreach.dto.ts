import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { OUTREACH_BODY_LIMIT, OUTREACH_MAX, OUTREACH_TITLE_LIMIT } from '@tawsela/shared';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsInt, IsOptional, IsString, MaxLength, Min, MinLength, ValidateIf } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** POST /v1/admin/outreach and /v1/admin/outreach/preview (D13). */
export class OutreachDto {
  @ApiPropertyOptional({ type: [Number], description: 'The customers picked from a report; or send reminderOf' })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(OUTREACH_MAX)
  @IsInt({ each: true })
  userIds?: number[];

  @ApiPropertyOptional({ description: "A coupon's reminder: its linked customers who have not used it" })
  @IsOptional()
  @IsInt()
  reminderOf?: number;

  @ApiProperty({ description: '{الاسم} becomes each customer\'s first name' })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(OUTREACH_TITLE_LIMIT)
  title: string;

  @ApiProperty()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(OUTREACH_BODY_LIMIT)
  body: string;

  @ApiPropertyOptional({ type: Number, nullable: true, description: 'A coupon to give: its code goes in the notice' })
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsInt()
  couponId?: number | null;

  @ApiPropertyOptional({ description: 'The second confirmation for a large audience' })
  @IsOptional()
  @IsBoolean()
  confirmed?: boolean;

  @ApiPropertyOptional({ type: Number, nullable: true, description: 'D1: a tap opens this store' })
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsInt()
  @Min(1)
  storeId?: number | null;

  @ApiPropertyOptional({ type: Number, nullable: true, description: 'D1: a tap opens this product of the store (needs storeId)' })
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsInt()
  @Min(1)
  productId?: number | null;
}
