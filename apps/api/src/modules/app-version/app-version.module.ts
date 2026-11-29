import { type MiddlewareConsumer, Module, type NestModule } from '@nestjs/common';
import { AdminAppVersionController, AppVersionController } from './app-version.controller.js';
import { AppVersionMiddleware } from './app-version.middleware.js';
import { AppVersionService } from './app-version.service.js';

/** The app version check (L13): the policy, its dashboard setting, and the check on every call. */
@Module({ controllers: [AppVersionController, AdminAppVersionController], providers: [AppVersionService, AppVersionMiddleware] })
export class AppVersionModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(AppVersionMiddleware).forRoutes('*');
  }
}
