import { Module, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../core/config/env.js';
import { FilesController } from './files.controller.js';
import { setFileKey } from './private-files.js';
import { UploadsController } from './uploads.controller.js';
import { UploadsService } from './uploads.service.js';

@Module({
  controllers: [UploadsController, FilesController],
  providers: [UploadsService],
  exports: [UploadsService],
})
export class UploadsModule implements OnModuleInit {
  constructor(private readonly config: ConfigService<Env, true>) {}

  /** The key that signs private-photo links (S8 a), from the access-token secret. */
  onModuleInit(): void {
    setFileKey(this.config.get('JWT_ACCESS_SECRET', { infer: true }));
  }
}
