import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseIntPipe, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Expense, ExpenseCategory, ExpensesPage, ExpensesReport } from '@tawsela/shared';
import { type AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { AuditService } from '../audit/audit.service.js';
import { ReportPeriodQuery } from '../reports/report-query.dto.js';
import { ExpenseCategoryDto, ExpenseDto, ExpensesQuery } from './expenses.dto.js';
import { ExpensesService } from './expenses.service.js';
import { LookupFor, Permission } from '../../common/decorators/permission.decorator.js';

/** المصاريف › الأقسام (D7). */
@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin')
@Controller('admin/expense-categories')
export class AdminExpenseCategoriesController {
  constructor(
    private readonly expenses: ExpensesService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @LookupFor('expenseCategories')
  list(): Promise<ExpenseCategory[]> {
    return this.expenses.categories();
  }

  @Post()
  @ApiOperation({ summary: 'A new category (409 EXPENSE_CATEGORY_TAKEN)' })
  @Permission('expenses.categories')
  async add(@CurrentUser() me: AuthUser, @Body() body: ExpenseCategoryDto): Promise<ExpenseCategory> {
    const made = await this.expenses.addCategory(body.name);
    await this.audit.record(me.id, 'expense_category.create', { type: 'expense_category', id: made.id, name: made.name });
    return made;
  }

  @Put(':id')
  @Permission('expenses.categories')
  async rename(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() body: ExpenseCategoryDto): Promise<ExpenseCategory> {
    const saved = await this.expenses.renameCategory(id, body.name);
    await this.audit.record(me.id, 'expense_category.update', { type: 'expense_category', id, name: saved.name });
    return saved;
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Deletes a category without expenses (409 EXPENSE_CATEGORY_USED)' })
  @Permission('expenses.categories')
  async remove(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number): Promise<void> {
    const gone = await this.expenses.removeCategory(id);
    await this.audit.record(me.id, 'expense_category.delete', { type: 'expense_category', id, name: gone.name });
  }
}

/** المصاريف (D7). */
@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin')
@Controller('admin/expenses')
export class AdminExpensesController {
  constructor(
    private readonly expenses: ExpensesService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'The expenses spent in the period (?from=&to=, 400 REPORT_PERIOD), maybe of one category' })
  @Permission('expenses.read')
  list(@Query() query: ExpensesQuery): Promise<ExpensesPage> {
    return this.expenses.list(query);
  }

  @Post()
  @Permission('expenses.create')
  async add(@CurrentUser() me: AuthUser, @Body() body: ExpenseDto): Promise<Expense> {
    const made = await this.expenses.add(me.id, body);
    await this.audit.record(me.id, 'expense.create', this.target(made), this.details(made));
    return made;
  }

  @Put(':id')
  @Permission('expenses.update')
  async update(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() body: ExpenseDto): Promise<Expense> {
    const saved = await this.expenses.update(id, body);
    await this.audit.record(me.id, 'expense.update', this.target(saved), this.details(saved));
    return saved;
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Permission('expenses.delete')
  async remove(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number): Promise<void> {
    const gone = await this.expenses.remove(id);
    await this.audit.record(me.id, 'expense.delete', this.target(gone), this.details(gone));
  }

  private target(e: Expense) {
    return { type: 'expense' as const, id: e.id, name: `${e.category.name} ${e.day}` };
  }

  private details(e: Expense) {
    return { categoryId: e.category.id, amount: e.amount, day: e.day, zoneId: e.zone?.id ?? null, notes: e.notes, receipt: e.receipt };
  }
}

/** التقارير › تقرير المصاريف (D7). */
@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin')
@Controller('admin/reports')
@Permission('reports.expenses')
export class AdminExpensesReportController {
  constructor(private readonly expenses: ExpensesService) {}

  @Get('expenses')
  @ApiOperation({ summary: "D7: the period's expenses by category and by month, and the app's net (commission − expenses)" })
  report(@Query() query: ReportPeriodQuery): Promise<ExpensesReport> {
    return this.expenses.report(query);
  }
}
