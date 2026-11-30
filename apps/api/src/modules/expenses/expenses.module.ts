import { Module } from '@nestjs/common';
import { AdminExpenseCategoriesController, AdminExpensesController, AdminExpensesReportController } from './expenses.controller.js';
import { ExpensesService } from './expenses.service.js';

/** D7: المصاريف, their categories and تقرير المصاريف. Audit is global. */
@Module({
  controllers: [AdminExpenseCategoriesController, AdminExpensesController, AdminExpensesReportController],
  providers: [ExpensesService],
})
export class ExpensesModule {}
