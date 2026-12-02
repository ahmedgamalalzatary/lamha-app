import { ApiPropertyOptional, ApiProperty } from '@nestjs/swagger';
import { GENDERS, type Gender, type Locale } from '@tawsela/shared';
import { IsBoolean, IsIn, IsOptional, IsString } from 'class-validator';

/**
 * PATCH /v1/me: what the profile screen may change. Name, phone and region are locked (§8.14); the
 * phone and the email change only with a code (/v1/me/phone, /v1/me/email).
 */
export class UpdateMeDto {
  @ApiPropertyOptional({ enum: GENDERS })
  @IsOptional()
  @IsIn(GENDERS)
  gender?: Gender;

  @ApiPropertyOptional({ enum: ['ar', 'en'] })
  @IsOptional()
  @IsIn(['ar', 'en'])
  locale?: Locale;

  @ApiPropertyOptional({ description: '"تفعيل الإشعار": off, no push reaches this account' })
  @IsOptional()
  @IsBoolean()
  notificationsEnabled?: boolean;

  @ApiPropertyOptional({ description: '"صوت الإشعار" (L5 #20): false sends pushes silent' })
  @IsOptional()
  @IsBoolean()
  notificationSound?: boolean;

  @ApiPropertyOptional({ description: '"العروض والخصومات" (S8 c): yes to marketing pushes (campaigns, the send window, coupon reminders); off by default' })
  @IsOptional()
  @IsBoolean()
  offersEnabled?: boolean;
}

/** DELETE /v1/me: the password confirms it is really the owner. */
export class DeleteMeDto {
  @ApiProperty()
  @IsString()
  password: string;
}
