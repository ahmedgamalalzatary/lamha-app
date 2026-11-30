import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module.js';
import { UsersModule } from '../users/users.module.js';
import { AdminHomeReportController, HomeReportService } from './home-report.js';
import { ReportScopeGuard } from './report-scope.guard.js';

/** D0: the reports' shared parts. Each report (D2, D4, D8–D17) adds its controller here. */
@Module({
  imports: [UsersModule, CatalogModule],
  controllers: [AdminHomeReportController],
  providers: [ReportScopeGuard, HomeReportService],
})
export class ReportsModule {}
