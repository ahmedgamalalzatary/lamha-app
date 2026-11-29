import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { VersionPolicy } from '@tawsela/shared';
import { Public } from '../../common/decorators/public.decorator.js';
import { AppVersionService } from './app-version.service.js';

/** What the app reads when it opens (L13). Open to anyone: an old build reads it to show its update screen. */
@Public()
@ApiTags('app')
@Controller('app')
export class AppVersionController {
  constructor(private readonly versions: AppVersionService) {}

  @Get('version-policy')
  @ApiOperation({ summary: "Each platform's lowest working build and latest build (set in the API's code)" })
  policy(): VersionPolicy {
    return this.versions.policy();
  }
}
