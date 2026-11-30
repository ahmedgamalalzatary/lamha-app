import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { APP_BUILD_MAX, APP_PLATFORMS, type AppPlatform, CRASH_REPORT_LIMITS, type CrashDevice, type CrashReportInput } from '@tawsela/shared';
import { Type } from 'class-transformer';
import { IsBoolean, IsDefined, IsIn, IsInt, IsISO8601, IsNumber, IsObject, IsOptional, IsString, Max, MaxLength, Min, MinLength, ValidateNested } from 'class-validator';

const { short } = CRASH_REPORT_LIMITS;

/** The phone. Only these fields: anything else (an IMEI, a location) is refused. */
export class CrashDeviceDto implements CrashDevice {
  @ApiPropertyOptional({ maxLength: short }) @IsOptional() @IsString() @MaxLength(short) brand?: string;
  @ApiPropertyOptional({ maxLength: short }) @IsOptional() @IsString() @MaxLength(short) manufacturer?: string;
  @ApiPropertyOptional({ maxLength: short }) @IsOptional() @IsString() @MaxLength(short) model?: string;
  @ApiPropertyOptional({ maxLength: short }) @IsOptional() @IsString() @MaxLength(short) modelId?: string;
  @ApiPropertyOptional({ maxLength: short }) @IsOptional() @IsString() @MaxLength(short) osName?: string;
  @ApiPropertyOptional({ maxLength: short }) @IsOptional() @IsString() @MaxLength(short) osVersion?: string;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) @Max(1000) apiLevel?: number;
  @ApiPropertyOptional({ description: 'Bytes' }) @IsOptional() @IsInt() @Min(0) totalMemory?: number;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isDevice?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(0) @Max(100_000) screenWidth?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(0) @Max(100_000) screenHeight?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(0) @Max(100) pixelRatio?: number;
  @ApiPropertyOptional({ maxLength: short }) @IsOptional() @IsString() @MaxLength(short) locale?: string;
  @ApiPropertyOptional({ maxLength: short }) @IsOptional() @IsString() @MaxLength(short) timeZone?: string;
}

/** POST /v1/crash-reports. No account field: the account comes from the sign-in. */
export class CrashReportDto implements CrashReportInput {
  @ApiProperty({ maxLength: short }) @IsString() @MinLength(1) @MaxLength(short) name!: string;
  @ApiProperty({ maxLength: CRASH_REPORT_LIMITS.message }) @IsString() @MaxLength(CRASH_REPORT_LIMITS.message) message!: string;
  @ApiPropertyOptional({ maxLength: CRASH_REPORT_LIMITS.stack }) @IsOptional() @IsString() @MaxLength(CRASH_REPORT_LIMITS.stack) stack?: string;
  @ApiPropertyOptional({ maxLength: CRASH_REPORT_LIMITS.componentStack })
  @IsOptional()
  @IsString()
  @MaxLength(CRASH_REPORT_LIMITS.componentStack)
  componentStack?: string;
  @ApiPropertyOptional({ maxLength: CRASH_REPORT_LIMITS.screen }) @IsOptional() @IsString() @MaxLength(CRASH_REPORT_LIMITS.screen) screen?: string;
  @ApiProperty() @IsBoolean() fatal!: boolean;
  @ApiProperty({ enum: APP_PLATFORMS }) @IsIn(APP_PLATFORMS) platform!: AppPlatform;
  @ApiProperty() @IsInt() @Min(1) @Max(APP_BUILD_MAX) build!: number;
  @ApiPropertyOptional({ maxLength: short }) @IsOptional() @IsString() @MaxLength(short) version?: string;
  @ApiProperty({ description: 'ISO time on the phone' }) @IsISO8601({ strict: true }) happenedAt!: string;
  @ApiProperty({ type: CrashDeviceDto })
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => CrashDeviceDto)
  device!: CrashDeviceDto;
}

export class CrashReportQuery {
  @ApiPropertyOptional({ description: 'The `next` of the previous page' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  before?: number;
}
