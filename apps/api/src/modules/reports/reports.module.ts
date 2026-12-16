import { Module } from '@nestjs/common';
import { AppVersionModule } from '../app-version/app-version.module.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import { PointsModule } from '../points/points.module.js';
import { UsersModule } from '../users/users.module.js';
import { AdminAppVersionsReportController, AppVersionsReportService } from './app-versions-report.js';
import { AdminCancelReportController, CancelReportService } from './cancel-report.js';
import { AdminCourierReportController, CourierReportService } from './courier-report.js';
import { AdminCustomerReportsController, CustomerReportsService } from './customer-reports.js';
import { AdminHomeReportController, HomeReportService } from './home-report.js';
import { AdminLoyaltyReportController, LoyaltyReportService } from './loyalty-report.js';
import { AdminMoneyReportController, MoneyReportService } from './money-report.js';
import { AdminPeakReportController, PeakReportService } from './peak-report.js';
import { ReportScopeGuard } from './report-scope.guard.js';
import { AdminRevenueReportController, RevenueReportService, StoreReportController } from './revenue-report.js';
import { AdminSpeedReportController, SpeedReportService } from './speed-report.js';
import { AdminTicketReportController, TicketReportService } from './ticket-report.js';

/** D0: the reports' shared parts. Each report (D2, D4, D8–D17) adds its controller here. */
@Module({
  imports: [UsersModule, CatalogModule, PointsModule, AppVersionModule],
  controllers: [
    AdminHomeReportController,
    AdminCancelReportController,
    AdminCustomerReportsController,
    AdminPeakReportController,
    AdminSpeedReportController,
    AdminLoyaltyReportController,
    AdminCourierReportController,
    AdminMoneyReportController,
    AdminRevenueReportController,
    StoreReportController,
    AdminAppVersionsReportController,
    AdminTicketReportController,
  ],
  providers: [ReportScopeGuard, HomeReportService, CancelReportService, CustomerReportsService, PeakReportService, SpeedReportService, RevenueReportService, LoyaltyReportService, CourierReportService, MoneyReportService, AppVersionsReportService, TicketReportService],
})
export class ReportsModule {}
