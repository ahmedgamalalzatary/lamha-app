import { Global, Inject, Module, type OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createDb, type Db, utcPool } from '@tawsela/db';
import type { Pool } from 'mysql2/promise';
import type { WorkerEnv } from '../config/env.js';

export type { Db };

export const DB = Symbol('DB');
const DB_POOL = Symbol('DB_POOL');

/** Inject the Drizzle database: `constructor(@InjectDb() db: Db)`. */
export const InjectDb = () => Inject(DB);

/** The worker's own connection pool (DB_POOL_SIZE), closed when the process stops. */
@Global()
@Module({
  providers: [
    {
      provide: DB_POOL,
      inject: [ConfigService],
      useFactory: (config: ConfigService<WorkerEnv, true>) => utcPool(config.get('DATABASE_URL', { infer: true }), config.get('DB_POOL_SIZE', { infer: true })),
    },
    {
      provide: DB,
      inject: [DB_POOL],
      useFactory: (pool: Pool) => createDb(pool),
    },
  ],
  exports: [DB],
})
export class WorkerDbModule implements OnApplicationShutdown {
  constructor(@Inject(DB_POOL) private readonly pool: Pool) {}

  async onApplicationShutdown() {
    await this.pool.end();
  }
}
