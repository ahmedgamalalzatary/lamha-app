import { Global, Module } from '@nestjs/common';
import { MysqlJobStore, type Jobs } from '@tawsela/jobs';
import { DB, type Db } from '../../core/db/db.module.js';
import { UsersModule } from '../users/users.module.js';
import { JobsController } from './jobs.controller.js';
import { JOB_STORE } from './jobs.tokens.js';

/** The background queue: the API enqueues inside its own transactions; the worker processes it. */
@Global()
@Module({
  imports: [UsersModule],
  controllers: [JobsController],
  providers: [
    {
      provide: JOB_STORE,
      inject: [DB],
      useFactory: (db: Db): Jobs => new MysqlJobStore(db),
    },
  ],
  exports: [JOB_STORE],
})
export class JobsModule {}
