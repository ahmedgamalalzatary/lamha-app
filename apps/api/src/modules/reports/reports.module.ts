import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module.js';
import { UsersModule } from '../users/users.module.js';
import { AdminCancelReportController, CancelReportService } from './cancel-report.js';
import { AdminHomeReportController, HomeReportService } from './home-report.js';
import { AdminPeakReportController, PeakReportService } from './peak-report.js';
import { ReportScopeGuard } from './report-scope.guard.js';
import { AdminRevenueReportController, RevenueReportService, StoreReportController } from './revenue-report.js';

/** D0: the reports' shared parts. Each report (D2, D4, D8–D17) adds its controller here. */
@Module({
  imports: [UsersModule, CatalogModule],
  controllers: [AdminHomeReportController, AdminCancelReportController, AdminPeakReportController, AdminRevenueReportController, StoreReportController],
  providers: [ReportScopeGuard, HomeReportService, CancelReportService, PeakReportService, RevenueReportService],
})
export class ReportsModule {}
