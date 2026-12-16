import { ApiPropertyOptional } from '@nestjs/swagger';
import { INVITE_REWARD_FORMS, INVITE_REWARD_KINDS, INVITE_TEXT_LIMIT, INVITE_TIMINGS, type InviteRewardForm, type InviteRewardKind, type InviteTiming } from '@tawsela/shared';
import { Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsNumber, IsOptional, IsString, Max, MaxLength, Min, ValidateNested } from 'class-validator';

const MONEY = { maxDecimalPlaces: 2 } as const;

/** Item 18: the app texts; an empty one is the app's own text. */
export class InviteTextsDto {
  @IsString()
  @MaxLength(INVITE_TEXT_LIMIT)
  title!: string;

  @IsString()
  @MaxLength(INVITE_TEXT_LIMIT)
  subtitle!: string;

  @IsString()
  @MaxLength(INVITE_TEXT_LIMIT)
  share!: string;
}

/** PATCH /v1/admin/settings/invites: any of the fields. That the per-order limit fits the reward is the service's check. */
export class InviteSettingsDto {
  @ApiPropertyOptional({ example: 300 })
  @IsOptional()
  @IsNumber(MONEY)
  @Min(0)
  @Max(100_000)
  reward?: number;

  @ApiPropertyOptional({ example: 30 })
  @IsOptional()
  @IsNumber(MONEY)
  @Min(0)
  @Max(100_000)
  rewardPerOrder?: number;

  @ApiPropertyOptional({ example: 30 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(3650)
  rewardDays?: number;

  @ApiPropertyOptional({ example: 25 })
  @IsOptional()
  @IsNumber(MONEY)
  @Min(0)
  @Max(100_000)
  friendReward?: number;

  @ApiPropertyOptional({ example: 30 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(3650)
  friendDays?: number;

  @ApiPropertyOptional({ example: 30 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(3650)
  firstOrderDays?: number;

  @ApiPropertyOptional({ example: 1000 })
  @IsOptional()
  @IsNumber(MONEY)
  @Min(0)
  @Max(1_000_000)
  monthlyCap?: number;

  @ApiPropertyOptional({ description: 'Off: invite money never expires' })
  @IsOptional()
  @IsBoolean()
  expires?: boolean;

  @ApiPropertyOptional({ enum: INVITE_TIMINGS, description: 'Item 18: when the friend and the inviter are paid' })
  @IsOptional()
  @IsIn(INVITE_TIMINGS)
  timing?: InviteTiming;

  @ApiPropertyOptional({ enum: INVITE_REWARD_FORMS, description: "The inviter's reward as wallet money or points" })
  @IsOptional()
  @IsIn(INVITE_REWARD_FORMS)
  rewardForm?: InviteRewardForm;

  @ApiPropertyOptional({ enum: INVITE_REWARD_KINDS, description: "The inviter's amount: fixed, or a percent of the friend's first order" })
  @IsOptional()
  @IsIn(INVITE_REWARD_KINDS)
  rewardKind?: InviteRewardKind;

  @ApiPropertyOptional({ example: 10 })
  @IsOptional()
  @IsNumber(MONEY)
  @Min(0.01)
  @Max(100)
  rewardPercent?: number;

  @ApiPropertyOptional({ example: 100, description: 'The least items total that uses the friend credit; 0 for any' })
  @IsOptional()
  @IsNumber(MONEY)
  @Min(0)
  @Max(100_000)
  friendMinOrder?: number;

  @ApiPropertyOptional({ example: 100, description: "The same for the inviter's reward" })
  @IsOptional()
  @IsNumber(MONEY)
  @Min(0)
  @Max(100_000)
  rewardMinOrder?: number;

  @ApiPropertyOptional({ type: InviteTextsDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => InviteTextsDto)
  texts?: InviteTextsDto;
}
