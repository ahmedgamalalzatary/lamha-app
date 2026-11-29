import { Injectable, Logger, type NestMiddleware } from '@nestjs/common';
import { APP_PLATFORMS, APP_VERSION_HEADERS, type AppPlatform, readAppBuild } from '@tawsela/shared';
import type { NextFunction, Request, Response } from 'express';
import { AppVersionService } from './app-version.service.js';

/** HTTP 426 Upgrade Required (Nest's HttpStatus has no name for it). */
const UPGRADE_REQUIRED = 426;

/** Routes an old build must still reach: the policy (to show its update screen) and the health check. */
const ALWAYS = /^\/v1\/(app\/version-policy|health)(\/|\?|$)/;

/**
 * Refuses a call from an app build below its platform's minimum (L13) with 426 UPGRADE_REQUIRED, before
 * any sign-in check, so an old app shows its update screen whatever it asks. Calls without a usable build
 * (the dashboard, a browser) pass. If the policy cannot be read, the call passes: never lock everyone out.
 */
@Injectable()
export class AppVersionMiddleware implements NestMiddleware {
  private readonly log = new Logger(AppVersionMiddleware.name);

  constructor(private readonly versions: AppVersionService) {}

  use(req: Request, res: Response, next: NextFunction): void {
    const build = readAppBuild(req.header(APP_VERSION_HEADERS.build));
    const platform = req.header(APP_VERSION_HEADERS.platform) as AppPlatform | undefined;
    if (build === null || !platform || !APP_PLATFORMS.includes(platform) || ALWAYS.test(req.originalUrl)) {
      next();
      return;
    }
    this.versions.policy().then(
      (policy) => {
        if (build >= policy[platform].minBuild) return next();
        res.status(UPGRADE_REQUIRED).json({
          statusCode: UPGRADE_REQUIRED,
          code: 'UPGRADE_REQUIRED',
          message: 'This app version is no longer supported; update it',
          error: 'Upgrade Required',
        });
      },
      (err: unknown) => {
        this.log.warn(`Version policy not read: ${String(err)}`);
        next();
      },
    );
  }
}
