import { Module } from '@nestjs/common';
import { AdminCrashReportsController, CrashReportsController } from './crash-reports.controller.js';
import { CrashReportsService } from './crash-reports.service.js';

/** تقارير الأعطال (owner 2026-11-30): the app's crash reports. */
@Module({
  controllers: [CrashReportsController, AdminCrashReportsController],
  providers: [CrashReportsService],
  exports: [CrashReportsService],
})
export class CrashReportsModule {}
