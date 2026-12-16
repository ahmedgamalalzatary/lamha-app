import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { CHAT, ORDER_CHAT_QUICK, type OrderChatQuick, REQUEST_IMAGE_PATTERN } from '@tawsela/shared';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsIn, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { toStoredPath } from '../uploads/private-files.js';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** POST /v1/me/orders/:id/chat and /v1/driver/orders/:id/chat: words, photos, a ready message, or a mix (orderChatProblem). */
export class OrderChatDto {
  @ApiProperty({ maxLength: CHAT.textMax, description: 'May be empty with photos or a ready message' })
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

  @ApiPropertyOptional({ enum: ORDER_CHAT_QUICK, description: 'A ready message, shown in each side\'s language' })
  @IsOptional()
  @IsIn(ORDER_CHAT_QUICK)
  quick?: OrderChatQuick;
}
