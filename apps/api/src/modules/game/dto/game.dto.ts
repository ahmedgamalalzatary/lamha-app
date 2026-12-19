import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { GAME, GAME_PRIZE_KINDS, GAME_STAMPS_RANGE, type GamePrize, type GamePrizeKind, type GameSolveInput } from '@tawsela/shared';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsIn, IsInt, IsOptional, Matches, Max, Min, ValidateNested } from 'class-validator';

/** The largest map has this many cells. */
const CELLS_MAX = Math.max(...GAME.sizes) ** 2;

/** POST /v1/me/game/solve: today's day, the drawn route (cells from the store to the door) and the time it took. */
export class GameSolveDto implements GameSolveInput {
  @ApiProperty({ example: '2026-12-19', description: "The map's Cairo day; only today's counts" })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  day!: string;

  @ApiProperty({ type: [Number], description: 'Cells in the order drawn, numbered row by row from 0' })
  @IsArray()
  @ArrayMaxSize(CELLS_MAX)
  @IsInt({ each: true })
  path!: number[];

  @ApiProperty({ example: 42, description: 'Seconds from the first step to the door' })
  @IsInt()
  @Min(0)
  seconds!: number;
}

export class GamePrizeDto implements GamePrize {
  @ApiProperty({ enum: GAME_PRIZE_KINDS })
  @IsIn(GAME_PRIZE_KINDS)
  kind!: GamePrizeKind;

  @ApiProperty({ example: 30, description: 'Whole points, or whole ج.م into the wallet' })
  @IsInt()
  @Min(1)
  amount!: number;

  @ApiProperty({ example: 1, minimum: 1, maximum: GAME.weightMax, description: 'Its chance against the other prizes' })
  @IsInt()
  @Min(1)
  @Max(GAME.weightMax)
  weight!: number;
}

/** PATCH /v1/admin/game/settings: any of the fields. */
export class GameSettingsDto {
  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @ApiPropertyOptional({ minimum: GAME_STAMPS_RANGE.min, maximum: GAME_STAMPS_RANGE.max, example: 5, description: 'Stamps in a week that open the bag' })
  @IsOptional()
  @IsInt()
  @Min(GAME_STAMPS_RANGE.min)
  @Max(GAME_STAMPS_RANGE.max)
  stampsNeeded?: number;

  @ApiPropertyOptional({ example: false, description: 'The bag also needs an order delivered that week' })
  @IsOptional()
  @IsBoolean()
  needsOrder?: boolean;

  @ApiPropertyOptional({ type: [GamePrizeDto] })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(GAME.prizesMax)
  @ValidateNested({ each: true })
  @Type(() => GamePrizeDto)
  prizes?: GamePrizeDto[];
}
