import { Global, Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ExpoPush } from '@tawsela/notify';
import type { Env } from '../config/env.js';

/** Expo push, built from the API's config (EXPO_ACCESS_TOKEN; nothing is sent while NODE_ENV is test). */
@Global()
@Module({
  providers: [
    {
      provide: ExpoPush,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => {
        const log = new Logger(ExpoPush.name);
        return new ExpoPush({
          accessToken: config.get('EXPO_ACCESS_TOKEN', { infer: true }),
          testing: config.get('NODE_ENV', { infer: true }) === 'test',
          log: { warn: (message) => log.warn(message) },
        });
      },
    },
  ],
  exports: [ExpoPush],
})
export class PushModule {}
