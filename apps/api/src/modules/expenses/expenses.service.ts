import { BadRequestException, HttpStatus, Injectable } from '@nestjs/common';
import {
  cairoDay,
  type Expense,
  type ExpenseCategory,
  expenseCategoryProblem,
  type ExpenseInput,
  expenseProblem,
  type ExpensesPage,
  type ExpensesReport,
  expensesByMonth,
} from '@tawsela/shared';
import { and, count, desc, eq, gte, lte, ne, sum } from 'drizzle-orm';
import { ApiException } from '../../common/api-exception.js';
import { type Db, InjectDb } from '../../core/db/db.module.js';
import { zones } from '../addresses/addresses.schema.js';
import { orders } from '../orders/orders.schema.js';
import { reportPeriod } from '../reports/report-period.js';
import { deliveredIn } from '../reports/revenue-report.js';
import { users } from '../users/users.schema.js';
import { expenseCategories, expenses } from './expenses.schema.js';

const cents = (n: unknown) => Math.round(Number(n ?? 0) * 100) / 100;
const LIST_LIMIT = 1000;
const notFound = (what: string) => new ApiException(HttpStatus.NOT_FOUND, 'NOT_FOUND', `No ${what} has this id`);
const taken = () => new ApiException(HttpStatus.CONFLICT, 'EXPENSE_CATEGORY_TAKEN', 'Another expense category has this name');

/** المصاريف (D7): the Admin's categories, the expenses, and تقرير المصاريف. */
@Injectable()
export class ExpensesService {
  constructor(@InjectDb() private readonly db: Db) {}

  // Categories.

  async categories(): Promise<ExpenseCategory[]> {
    const rows = await this.db
      .select({ id: expenseCategories.id, name: expenseCategories.name, uses: count(expenses.id) })
      .from(expenseCategories)
      .leftJoin(expenses, eq(expenses.categoryId, expenseCategories.id))
      .groupBy(expenseCategories.id, expenseCategories.name)
      .orderBy(expenseCategories.name);
    return rows;
  }

  async addCategory(name: string): Promise<ExpenseCategory> {
    const clean = await this.checkName(name, null);
    const [made] = await this.db.insert(expenseCategories).values({ name: clean }).$returningId();
    return this.category(made!.id);
  }

  async renameCategory(id: number, name: string): Promise<ExpenseCategory> {
    await this.category(id);
    const clean = await this.checkName(name, id);
    await this.db.update(expenseCategories).set({ name: clean }).where(eq(expenseCategories.id, id));
    return this.category(id);
  }

  /** One with expenses stays (409 EXPENSE_CATEGORY_USED): they would lose their category. */
  async removeCategory(id: number): Promise<ExpenseCategory> {
    const found = await this.category(id);
    if (found.uses > 0) throw new ApiException(HttpStatus.CONFLICT, 'EXPENSE_CATEGORY_USED', 'This category has expenses');
    await this.db.delete(expenseCategories).where(eq(expenseCategories.id, id));
    return found;
  }

  private async category(id: number): Promise<ExpenseCategory> {
    const [row] = await this.db
      .select({ id: expenseCategories.id, name: expenseCategories.name, uses: count(expenses.id) })
      .from(expenseCategories)
      .leftJoin(expenses, eq(expenses.categoryId, expenseCategories.id))
      .where(eq(expenseCategories.id, id))
      .groupBy(expenseCategories.id, expenseCategories.name);
    if (!row) throw notFound('expense category');
    return row;
  }

  private async checkName(name: string, own: number | null): Promise<string> {
    if (expenseCategoryProblem(name)) throw new BadRequestException('name is not valid');
    const clean = name.trim();
    const [other] = await this.db
      .select({ id: expenseCategories.id })
      .from(expenseCategories)
      .where(and(eq(expenseCategories.name, clean), own === null ? undefined : ne(expenseCategories.id, own)));
    if (other) throw taken();
    return clean;
  }

  // Expenses.

  /** The expenses spent in the period, newest day first, maybe of one category. */
  async list(query: { from?: string; to?: string; categoryId?: number }): Promise<ExpensesPage> {
    const range = reportPeriod(query);
    const where = and(gte(expenses.day, range.days.from), lte(expenses.day, range.days.to), query.categoryId ? eq(expenses.categoryId, query.categoryId) : undefined);
    const list = await this.rows(where);
    const [total] = await this.db.select({ total: sum(expenses.amount) }).from(expenses).where(where);
    return { days: range.days, expenses: list, total: cents(total?.total) };
  }

  async add(adminId: number, input: ExpenseInput): Promise<Expense> {
    const value = await this.check(input);
    const [made] = await this.db
      .insert(expenses)
      .values({ ...value, byId: adminId })
      .$returningId();
    return this.one(made!.id);
  }

  async update(id: number, input: ExpenseInput): Promise<Expense> {
    await this.one(id);
    const value = await this.check(input);
    await this.db.update(expenses).set(value).where(eq(expenses.id, id));
    return this.one(id);
  }

  async remove(id: number): Promise<Expense> {
    const found = await this.one(id);
    await this.db.delete(expenses).where(eq(expenses.id, id));
    return found;
  }

  async one(id: number): Promise<Expense> {
    const [row] = await this.rows(eq(expenses.id, id));
    if (!row) throw notFound('expense');
    return row;
  }

  // تقرير المصاريف.

  async report(query: { from?: string; to?: string }): Promise<ExpensesReport> {
    const range = reportPeriod(query);
    const where = and(gte(expenses.day, range.days.from), lte(expenses.day, range.days.to));
    const spent = await this.db
      .select({ categoryId: expenses.categoryId, name: expenseCategories.name, day: expenses.day, amount: expenses.amount })
      .from(expenses)
      .innerJoin(expenseCategories, eq(expenseCategories.id, expenses.categoryId))
      .where(where);
    const total = cents(spent.reduce((n, e) => n + e.amount, 0));
    const byId = new Map<number, { id: number; name: string; amount: number; count: number; share: number }>();
    for (const e of spent) {
      const c = byId.get(e.categoryId) ?? { id: e.categoryId, name: e.name, amount: 0, count: 0, share: 0 };
      c.amount = cents(c.amount + e.amount);
      c.count += 1;
      byId.set(e.categoryId, c);
    }
    const byCategory = [...byId.values()]
      .map((c) => ({ ...c, share: total > 0 ? Math.round((c.amount / total) * 1000) / 10 : 0 }))
      .sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name, 'ar'));
    const [money] = await this.db.select({ commission: sum(orders.appShare) }).from(orders).where(deliveredIn(range));
    const commission = cents(money?.commission);
    return { days: range.days, total, count: spent.length, byCategory, byMonth: expensesByMonth(spent), commission, net: cents(commission - total) };
  }

  // Helpers.

  private async check(input: ExpenseInput) {
    const problem = expenseProblem(input, cairoDay(new Date()));
    if (problem) throw new BadRequestException(`${problem} is not valid`);
    const [cat] = await this.db.select({ id: expenseCategories.id }).from(expenseCategories).where(eq(expenseCategories.id, input.categoryId));
    if (!cat) throw notFound('expense category');
    const zoneId = input.zoneId ?? null;
    if (zoneId !== null) {
      const [zone] = await this.db.select({ id: zones.id }).from(zones).where(eq(zones.id, zoneId));
      if (!zone) throw notFound('zone');
    }
    const notes = input.notes?.trim();
    return { categoryId: input.categoryId, amount: input.amount, day: input.day, zoneId, notes: notes ? notes : null, receipt: input.receipt ?? null };
  }

  private async rows(where: ReturnType<typeof and>): Promise<Expense[]> {
    const rows = await this.db
      .select({ e: expenses, category: expenseCategories.name, zone: zones.name, first: users.firstName, last: users.lastName })
      .from(expenses)
      .innerJoin(expenseCategories, eq(expenseCategories.id, expenses.categoryId))
      .leftJoin(zones, eq(zones.id, expenses.zoneId))
      .leftJoin(users, eq(users.id, expenses.byId))
      .where(where)
      .orderBy(desc(expenses.day), desc(expenses.id))
      .limit(LIST_LIMIT);
    return rows.map(({ e, category, zone, first, last }) => ({
      id: e.id,
      category: { id: e.categoryId, name: category },
      amount: e.amount,
      day: e.day,
      zone: e.zoneId === null ? null : { id: e.zoneId, name: zone ?? '' },
      notes: e.notes,
      receipt: e.receipt,
      by: e.byId === null ? null : { id: e.byId, name: `${first ?? ''} ${last ?? ''}`.trim() },
      createdAt: e.createdAt.toISOString(),
      updatedAt: e.updatedAt.toISOString(),
    }));
  }
}
