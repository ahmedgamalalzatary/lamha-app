import { Module } from '@nestjs/common';
import { AdminRecordsController, AdminRegulationsController } from './regulations.controller.js';
import { RegulationsService } from './regulations.service.js';

/** D5: اللوائح and المكافآت والمخالفات. Audit and notices are global. */
@Module({
  controllers: [AdminRegulationsController, AdminRecordsController],
  providers: [RegulationsService],
})
export class RegulationsModule {}
