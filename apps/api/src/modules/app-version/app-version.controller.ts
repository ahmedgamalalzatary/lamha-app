import { Body, Controller, Get, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { APP_BUILD_MAX, type VersionPolicy } from '@tawsela/shared';
import { Type } from 'class-transformer';
import { IsDefined, IsInt, IsString, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { type AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Public } from '../../common/decorators/public.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { AuditService } from '../audit/audit.service.js';
import { AppVersionService } from './app-version.service.js';

class PlatformVersionDto {
  @ApiProperty({ minimum: 1 })
  @IsInt()
  @Min(1)
  @Max(APP_BUILD_MAX)
  minBuild: number;

  @ApiProperty({ minimum: 1 })
  @IsInt()
  @Min(1)
  @Max(APP_BUILD_MAX)
  latestBuild: number;

  @ApiProperty({ description: "The store page or the APK's link (https); may be empty while nobody is asked" })
  @IsString()
  @MaxLength(500)
  storeUrl: string;
}

/** PUT /v1/admin/settings/app-version */
class VersionPolicyDto {
  @ApiProperty({ type: PlatformVersionDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => PlatformVersionDto)
  android: PlatformVersionDto;

  @ApiProperty({ type: PlatformVersionDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => PlatformVersionDto)
  ios: PlatformVersionDto;
}

/** What the app reads when it opens (L13). Open to anyone: an old build reads it to show its update screen. */
@Public()
@ApiTags('app')
@Controller('app')
export class AppVersionController {
  constructor(private readonly versions: AppVersionService) {}

  @Get('version-policy')
  @ApiOperation({ summary: "Each platform's minimum and latest build and the update link" })
  policy(): Promise<VersionPolicy> {
    return this.versions.policy();
  }
}

/** الإعدادات › إصدار التطبيق (L13). */
@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin')
@Controller('admin/settings/app-version')
export class AdminAppVersionController {
  constructor(
    private readonly versions: AppVersionService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  get(): Promise<VersionPolicy> {
    return this.versions.policy();
  }

  @Put()
  @ApiOperation({ summary: 'Builds below a minimum are refused (426); below the latest, asked to update' })
  async save(@CurrentUser() me: AuthUser, @Body() body: VersionPolicyDto): Promise<VersionPolicy> {
    const saved = await this.versions.save(body);
    await this.audit.record(me.id, 'settings.app_version', { type: 'settings', id: 1, name: 'إصدار التطبيق' }, { ...saved });
    return saved;
  }
}
