import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { audienceProblem, CAMPAIGN_AUDIENCE_KINDS, CAMPAIGN_BODY_LIMIT, type CampaignAudience, CAMPAIGN_TITLE_LIMIT, isExpoPushToken, PUSH_CHANNELS, type PushChannel } from '@tawsela/shared';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength, ValidateBy, ValidateIf } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** POST and DELETE /v1/me/push-tokens */
export class PushTokenDto {
  @ApiProperty({ example: 'ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]' })
  @IsString()
  @MaxLength(255)
  @ValidateBy({ name: 'isExpoPushToken', validator: { validate: (v: unknown) => typeof v === 'string' && isExpoPushToken(v), defaultMessage: () => 'token must be an Expo push token' } })
  token: string;

  /** The Android channels the phone made; none named means an older build with "default" only. */
  @ApiPropertyOptional({ enum: PUSH_CHANNELS, isArray: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(PUSH_CHANNELS.length)
  @IsIn(PUSH_CHANNELS, { each: true })
  channels?: PushChannel[];
}

/** GET /v1/me/notifications */
export class NotificationsQuery {
  @ApiPropertyOptional({ default: 30, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;

  @ApiPropertyOptional({ description: 'The id of the last notification already shown' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  before?: number;
}

/** POST /v1/admin/campaigns */
export class CampaignDto {
  @ApiProperty()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(CAMPAIGN_TITLE_LIMIT)
  title: string;

  @ApiProperty()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(CAMPAIGN_BODY_LIMIT)
  body: string;

  @ApiPropertyOptional({ type: Number, nullable: true, description: 'Before D1: customers with an address in this zone, or null for every customer; used without `audience`' })
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsInt()
  zoneId?: number | null;

  @ApiPropertyOptional({ description: 'D1: who it goes to (CampaignAudience)' })
  @IsOptional()
  @ValidateBy({ name: 'audience', validator: { validate: isAudience, defaultMessage: () => 'audience is not a valid audience' } })
  audience?: CampaignAudience;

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

/** POST /v1/admin/campaigns/preview (D1). */
export class CampaignPreviewDto {
  @ApiProperty({ description: 'CampaignAudience' })
  @ValidateBy({ name: 'audience', validator: { validate: isAudience, defaultMessage: () => 'audience is not a valid audience' } })
  audience: CampaignAudience;
}

/** A CampaignAudience of a known kind with its fields right (D1). */
export function isAudience(v: unknown): v is CampaignAudience {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false;
  const a = v as Record<string, unknown>;
  if (!CAMPAIGN_AUDIENCE_KINDS.includes(a.kind as CampaignAudience['kind'])) return false;
  const int = (k: string) => typeof a[k] === 'number';
  const fields: Record<CampaignAudience['kind'], () => boolean> = {
    all: () => true,
    zone: () => int('zoneId'),
    picked: () => Array.isArray(a.userIds) && a.userIds.every((n) => typeof n === 'number'),
    ordered_from_store: () => int('storeId'),
    inactive: () => int('days'),
    top: () => typeof a.by === 'string' && typeof a.from === 'string' && typeof a.to === 'string' && int('limit'),
  };
  return fields[a.kind as CampaignAudience['kind']]() && audienceProblem(a as unknown as CampaignAudience) === null;
}
