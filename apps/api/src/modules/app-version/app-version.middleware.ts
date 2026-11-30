import { Injectable, type NestMiddleware } from '@nestjs/common';
import { APP_PLATFORMS, APP_VERSION_HEADERS, type AppPlatform, readAppBuild } from '@tawsela/shared';
import type { NextFunction, Request, Response } from 'express';
import { AppVersionService } from './app-version.service.js';

/** HTTP 426 Upgrade Required (Nest's HttpStatus has no name for it). */
const UPGRADE_REQUIRED = 426;

/**
 * Routes an old build must still reach: the policy (to show its update screen), the health check, and
 * crash reports (an old build that fails is worth knowing about). Any case, as Express routes them.
 */
const ALWAYS = /^\/v1\/(app\/version-policy|health|crash-reports)(\/|\?|$)/i;

/**
 * Refuses a call from an app build below its platform's lowest working build (L13) with 426
 * UPGRADE_REQUIRED, before any sign-in check, so an old app shows its update screen whatever it asks.
 * Calls without a usable build (the dashboard, a browser) pass.
 */
@Injectable()
export class AppVersionMiddleware implements NestMiddleware {
  constructor(private readonly versions: AppVersionService) {}

  use(req: Request, res: Response, next: NextFunction): void {
    const build = readAppBuild(req.header(APP_VERSION_HEADERS.build));
    const platform = req.header(APP_VERSION_HEADERS.platform) as AppPlatform | undefined;
    if (build === null || !platform || !APP_PLATFORMS.includes(platform) || ALWAYS.test(req.originalUrl) || build >= this.versions.policy()[platform].minBuild) {
      next();
      return;
    }
    res.status(UPGRADE_REQUIRED).json({
      statusCode: UPGRADE_REQUIRED,
      code: 'UPGRADE_REQUIRED',
      message: 'This app version is no longer supported; update it from the store',
      error: 'Upgrade Required',
    });
  }
}
