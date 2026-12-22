import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { CHAT, CHAT_PARTIES, CHAT_STATUSES, type ChatParty, type ChatStatus, FAQ_LIMITS, REQUEST_IMAGE_PATTERN } from '@tawsela/shared';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, ArrayUnique, IsArray, IsBoolean, IsDefined, IsIn, IsInt, IsOptional, IsString, Matches, MaxLength, Min, MinLength, ValidateNested } from 'class-validator';
import { toStoredPath } from '../../uploads/private-files.js';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** POST /v1/me/support/chat/messages: words, photos or both (chatMessageProblem). */
export class ChatMessageDto {
  @ApiProperty({ maxLength: CHAT.textMax, description: 'May be empty when photos are sent' })
  @Transform(trim)
  @IsString()
  @MaxLength(CHAT.textMax)
  text: string;

  @ApiPropertyOptional({ type: [String], description: `Up to ${CHAT.photosMax} photo paths from POST /v1/me/uploads` })
  @IsOptional()
  @Transform(toStoredPath)
  @IsArray()
  @ArrayMaxSize(CHAT.photosMax)
  @Matches(REQUEST_IMAGE_PATTERN, { each: true })
  photos?: string[];

  @ApiPropertyOptional({ description: 'One of the customer\'s orders ("كلّم الدعم" on its page)' })
  @IsOptional()
  @IsInt()
  orderId?: number;
}

/** POST /v1/admin/support/chats/:id/messages: the team answers in words, photos (B1) or both. */
export class ChatReplyDto {
  @ApiProperty({ maxLength: CHAT.textMax, description: 'May be empty when photos are sent' })
  @Transform(trim)
  @IsString()
  @MaxLength(CHAT.textMax)
  text: string;

  @ApiPropertyOptional({ type: [String], description: `Up to ${CHAT.photosMax} photo paths from POST /v1/admin/support/chats/photos` })
  @IsOptional()
  @Transform(toStoredPath)
  @IsArray()
  @ArrayMaxSize(CHAT.photosMax)
  @Matches(REQUEST_IMAGE_PATTERN, { each: true })
  photos?: string[];
}

/** POST /v1/admin/support/chats/about: the team writes first, about an order, to someone on it. */
export class ChatAboutDto extends ChatReplyDto {
  @ApiProperty({ description: "The order's customer, its store's partner or its driver" })
  @IsInt()
  @Min(1)
  userId: number;

  @ApiProperty()
  @IsInt()
  @Min(1)
  orderId: number;
}

/** GET /v1/admin/support/chats/about?user=&order= */
export class ChatAboutQuery {
  @ApiProperty()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  user: number;

  @ApiProperty()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  order: number;
}

/** `before` is the last page's `next`. */
export class ChatPageQuery {
  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  before?: number;
}

export class ChatsQuery {
  @ApiPropertyOptional({ enum: CHAT_PARTIES, description: "B1: one side's threads; without it, every side the account may read" })
  @IsOptional()
  @IsIn(CHAT_PARTIES)
  party?: ChatParty;

  @ApiPropertyOptional({ enum: CHAT_STATUSES, default: 'open' })
  @IsOptional()
  @IsIn(CHAT_STATUSES)
  status?: ChatStatus;

  @ApiPropertyOptional({ description: `Rows to skip: the next page starts at the count already shown (${CHAT.inboxPage} a page)` })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number;
}

/** PATCH /v1/admin/support/chats/:id */
export class ChatStatusDto {
  @ApiProperty({ enum: CHAT_STATUSES })
  @IsIn(CHAT_STATUSES)
  status: ChatStatus;
}

/** One side of الرد التلقائي; switched on needs a text (chatAutoReplyProblem, in the service). */
export class ChatAutoReplyDto {
  @ApiProperty()
  @IsBoolean()
  enabled: boolean;

  @ApiProperty({ maxLength: CHAT.textMax, description: 'May be empty while switched off' })
  @Transform(trim)
  @IsString()
  @MaxLength(CHAT.textMax)
  text: string;
}

/** PUT /v1/admin/support/auto-replies: both sides, always. */
export class ChatAutoRepliesDto {
  @ApiProperty({ type: ChatAutoReplyDto })
  @ValidateNested()
  @Type(() => ChatAutoReplyDto)
  @IsDefined()
  customer: ChatAutoReplyDto;

  @ApiProperty({ type: ChatAutoReplyDto })
  @ValidateNested()
  @Type(() => ChatAutoReplyDto)
  @IsDefined()
  driver: ChatAutoReplyDto;
}

/** POST /v1/admin/faqs */
export class FaqDto {
  @ApiProperty({ maxLength: FAQ_LIMITS.question })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(FAQ_LIMITS.question)
  question: string;

  @ApiProperty({ maxLength: FAQ_LIMITS.answer })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(FAQ_LIMITS.answer)
  answer: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

/** PATCH /v1/admin/faqs/:id: any of the fields. */
export class FaqPatchDto {
  @ApiPropertyOptional({ maxLength: FAQ_LIMITS.question })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(FAQ_LIMITS.question)
  question?: string;

  @ApiPropertyOptional({ maxLength: FAQ_LIMITS.answer })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(FAQ_LIMITS.answer)
  answer?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

/** PUT /v1/admin/faqs/order: every question's id, in the new order. */
export class FaqOrderDto {
  @ApiProperty({ type: [Number] })
  @IsArray()
  @ArrayMaxSize(200)
  @ArrayUnique()
  @IsInt({ each: true })
  ids: number[];
}
