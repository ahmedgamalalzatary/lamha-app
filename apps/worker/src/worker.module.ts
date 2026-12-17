import { Logger, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { LoggerModule } from 'nestjs-pino';
import type { Db } from '@tawsela/db';
import { MysqlJobStore } from '@tawsela/jobs';
import { Deliverer, ExpoPush } from '@tawsela/notify';
import { validateWorkerEnv, type WorkerEnv } from './config/env.js';
import { DB, WorkerDbModule } from './db/db.module.js';
import { HANDLERS, createHandlers } from './handlers/index.js';
import { JOB_STORE, WorkerService } from './runner/worker.service.js';

/** The worker's whole app: config, logging, MySQL, push and the runner. No HTTP, sockets or cron. */
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      // The single .env lives at the repo root. Tests get their variables from the root .env.test.
      envFilePath: '../../.env',
      ignoreEnvFile: process.env.NODE_ENV === 'test',
      validate: validateWorkerEnv,
    }),
    LoggerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<WorkerEnv, true>) => {
        const env = config.get('NODE_ENV', { infer: true });
        return {
          pinoHttp: {
            level: env === 'test' ? 'silent' : env === 'production' ? 'info' : 'debug',
            // pino-pretty is a dev dependency, so only development uses it.
            transport: env === 'development' ? { target: 'pino-pretty', options: { singleLine: true } } : undefined,
          },
        };
      },
    }),
    WorkerDbModule,
  ],
  providers: [
    {
      provide: ExpoPush,
      inject: [ConfigService],
      useFactory: (config: ConfigService<WorkerEnv, true>) => {
        const log = new Logger(ExpoPush.name);
        return new ExpoPush({
          accessToken: config.get('EXPO_ACCESS_TOKEN', { infer: true }),
          testing: config.get('NODE_ENV', { infer: true }) === 'test',
          log: { warn: (message) => log.warn(message) },
        });
      },
    },
    {
      provide: Deliverer,
      inject: [DB, ExpoPush],
      useFactory: (db: Db, push: ExpoPush) => {
        const log = new Logger(Deliverer.name);
        return new Deliverer(db, push, { warn: (message) => log.warn(message) });
      },
    },
    { provide: JOB_STORE, inject: [DB], useFactory: (db: Db) => new MysqlJobStore(db) },
    {
      provide: HANDLERS,
      inject: [Deliverer, ConfigService],
      useFactory: (deliverer: Deliverer, config: ConfigService<WorkerEnv, true>) => createHandlers(deliverer, config.get('NODE_ENV', { infer: true })),
    },
    WorkerService,
  ],
})
export class WorkerModule {}
