import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { BOT, type BotTurn } from '@tawsela/shared';
import { Type } from 'class-transformer';
import { IsArray, IsIn, IsInt, IsOptional } from 'class-validator';

/** POST /v1/me/bot: the chat so far (checked by botTurnsProblem) and where the customer wants delivery. */
export class BotQuestionDto {
  @ApiProperty({ description: `The chat so far, oldest first, ending with the customer's question; the last ${BOT.turnsSent} are used` })
  @IsArray()
  messages: BotTurn[];

  @ApiPropertyOptional({ description: "The customer's chosen address: the bot sees only the stores that deliver there" })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  addressId?: number;

  @ApiPropertyOptional({ description: 'Without an address: the zone picked in "نوصلك فين؟"' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  zoneId?: number;

  @ApiPropertyOptional({ enum: ['ar', 'en'], default: 'ar', description: "The app's language, for a question in neither (numbers, emoji)" })
  @IsOptional()
  @IsIn(['ar', 'en'])
  lang?: 'ar' | 'en';
}
