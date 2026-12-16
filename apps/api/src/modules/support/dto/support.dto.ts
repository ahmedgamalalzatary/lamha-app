import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  RATING_TAGS,
  RATING_TEXT_LIMIT,
  type RatingTag,
  REQUEST_IMAGE_PATTERN,
  REVIEW_REPLY,
  REVIEW_REPORT_REASONS,
  type ReviewReportReason,
  TICKET_PHOTOS_MAX,
  TICKET_STATUSES,
  TICKET_TEXT_LIMIT,
  TICKET_TYPES,
  type TicketStatus,
  type TicketType,
} from '@tawsela/shared';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { toStoredPath } from '../../uploads/private-files.js';

const trim =({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** POST /v1/me/orders/:id/rating. Whether the chips fit the stars is checked by ratingProblem. */
export class RatingDto {
  @ApiProperty({ minimum: 1, maximum: 5 })
  @IsInt()
  @Min(1)
  @Max(5)
  stars: number;

  @ApiProperty({ enum: RATING_TAGS, isArray: true, description: '1 to 3 stars: at least one problem chip; 4 and 5: good chips, optional' })
  @IsArray()
  @ArrayMaxSize(RATING_TAGS.length)
  @IsIn(RATING_TAGS, { each: true })
  tags: RatingTag[];

  @ApiProperty({ description: 'أخبرنا المزيد, may be empty' })
  @IsString()
  @MaxLength(RATING_TEXT_LIMIT)
  text: string;
}

/** POST /v1/me/tickets */
export class TicketDto {
  @ApiProperty({ enum: TICKET_TYPES })
  @IsIn(TICKET_TYPES)
  type: TicketType;

  @ApiPropertyOptional({ description: 'A past order of the customer, for a complaint about it' })
  @IsOptional()
  @IsInt()
  orderId?: number;

  @ApiProperty()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(TICKET_TEXT_LIMIT)
  text: string;

  @ApiPropertyOptional({ type: [Number], description: "The order's problem items (L4 #13): its line ids; only with orderId" })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ArrayUnique()
  @IsInt({ each: true })
  lineIds?: number[];

  @ApiPropertyOptional({ type: [String], description: `Up to ${TICKET_PHOTOS_MAX} photo paths from POST /v1/me/uploads (L4 #13)` })
  @IsOptional()
  @Transform(toStoredPath)
  @IsArray()
  @ArrayMaxSize(TICKET_PHOTOS_MAX)
  @Matches(REQUEST_IMAGE_PATTERN, { each: true })
  photos?: string[];
}

/** GET /v1/admin/tickets */
export class TicketsQuery {
  @ApiPropertyOptional({ enum: TICKET_TYPES })
  @IsOptional()
  @IsIn(TICKET_TYPES)
  type?: TicketType;

  @ApiPropertyOptional({ enum: TICKET_STATUSES })
  @IsOptional()
  @IsIn(TICKET_STATUSES)
  status?: TicketStatus;
}

/** PATCH /v1/admin/tickets/:id: closed, or opened again (B2: taking is POST …/take). */
export class TicketStatusDto {
  @ApiProperty({ enum: ['open', 'done'] })
  @IsIn(['open', 'done'])
  status: 'open' | 'done';
}

export class SupportPhoneDto {
  @ApiProperty({ example: 'هاتف 1' })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(40)
  label: string;

  @ApiProperty({ example: '01021846434' })
  @Transform(trim)
  @Matches(/^\+?\d{5,15}$/, { message: 'phone must be digits' })
  phone: string;
}

/** PUT /v1/admin/settings/support-phones: the whole list, in order. */
export class SupportPhonesDto {
  @ApiProperty({ type: [SupportPhoneDto] })
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => SupportPhoneDto)
  phones: SupportPhoneDto[];
}

/** PUT /v1/admin/ratings/:id/reply ("رد وصّل"): trimmed, 2 to 500 letters. */
export class ReviewReplyDto {
  @ApiProperty({ minLength: REVIEW_REPLY.min, maxLength: REVIEW_REPLY.max })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(REVIEW_REPLY.min)
  @MaxLength(REVIEW_REPLY.max)
  reply: string;
}

/** GET /v1/catalog/stores/:id/reviews: `before` is the last page's `next`. */
/** "إبلاغ" on a review (store review S4). */
export class ReviewReportDto {
  @ApiProperty({ enum: REVIEW_REPORT_REASONS })
  @IsIn(REVIEW_REPORT_REASONS)
  reason: ReviewReportReason;
}

/** The admin hides a review from the store page, or shows it again (S4). */
export class RatingVisibilityDto {
  @ApiProperty()
  @IsBoolean()
  hidden: boolean;
}

/** التقييمات: `reported=true` keeps only the reported ones (S4). */
export class AdminRatingsQuery {
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (value === 'true' ? true : value === 'false' ? false : value))
  @IsBoolean()
  reported?: boolean;
}

export class StoreReviewsQuery {
  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  before?: number;
}
