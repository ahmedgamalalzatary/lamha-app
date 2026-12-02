import { type MiddlewareConsumer, Module, type NestModule } from '@nestjs/common';
import { AppVersionController } from './app-version.controller.js';
import { AppVersionMiddleware } from './app-version.middleware.js';
import { AppVersionService } from './app-version.service.js';

/** The app version check (L13): the policy from the code, and the check on every call. */
@Module({ controllers: [AppVersionController], providers: [AppVersionService, AppVersionMiddleware], exports: [AppVersionService] })
export class AppVersionModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(AppVersionMiddleware).forRoutes('*');
  }
}
