import { Inject, Injectable, Logger, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Db } from '@tawsela/db';
import type { JobStore } from '@tawsela/jobs';
import type { WorkerEnv } from '../config/env.js';
import { DB } from '../db/db.module.js';
import { HANDLERS, type WorkerHandlers } from '../handlers/index.js';
import { Runner } from './runner.js';

export const JOB_STORE = Symbol('JOB_STORE');

/** Starts the runner with the app context and stops it before the DB pool closes. */
@Injectable()
export class WorkerService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger('Worker');
  private readonly runner: Runner;

  constructor(
    @Inject(DB) db: Db,
    @Inject(JOB_STORE) store: JobStore,
    @Inject(HANDLERS) handlers: WorkerHandlers,
    config: ConfigService<WorkerEnv, true>,
  ) {
    const leaseSeconds = config.get('WORKER_LEASE_SECONDS', { infer: true });
    const log = {
      log: (message: string) => this.logger.log(message),
      warn: (message: string) => this.logger.warn(message),
    };
    this.runner = new Runner(
      { db, store, handlers, log },
      {
        workerId: config.get('WORKER_ID', { infer: true }),
        concurrency: config.get('WORKER_CONCURRENCY', { infer: true }),
        pollMs: config.get('WORKER_POLL_MS', { infer: true }),
        leaseMs: leaseSeconds * 1000,
        chunkPauseMs: config.get('WORKER_CHUNK_PAUSE_MS', { infer: true }),
        heartbeatFile: config.get('WORKER_HEARTBEAT_FILE', { infer: true }),
      },
    );
  }

  onApplicationBootstrap(): void {
    this.logger.log('Worker started');
    this.runner.start();
  }

  async onModuleDestroy(): Promise<void> {
    this.logger.log('Worker stopping');
    await this.runner.stop();
  }
}
