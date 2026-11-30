// المصاريف (D7). Owner's answer (2026-11-30): the Admin makes the categories. An expense has a
// category, an amount, a day, an optional zone, notes and an optional receipt photo; the reports add
// them by category and by month, and the app's net is its commission less its expenses.
import { isDayString } from './driver-money.js';
import type { ReportPeriod } from './report.js';

const cents = (n: number) => Math.round(n * 100) / 100;
const hasCents = (n: number) => Number.isFinite(n) && Math.abs(n * 100 - Math.round(n * 100)) < 1e-6;

export const EXPENSE_CATEGORY_NAME_LIMIT = 60;
export const EXPENSE_NOTES_LIMIT = 500;
export const EXPENSE_AMOUNT_MAX = 1_000_000;

export function expenseCategoryProblem(name: string): 'name' | null {
  const n = name.trim();
  return !n || n.length > EXPENSE_CATEGORY_NAME_LIMIT ? 'name' : null;
}

export interface ExpenseInput {
  categoryId: number;
  amount: number;
  /** The Cairo day it was spent, "YYYY-MM-DD"; not after today. */
  day: string;
  zoneId?: number | null;
  notes?: string;
  /** A photo path from /v1/admin/uploads. */
  receipt?: string | null;
}

export function expenseProblem(input: Pick<ExpenseInput, 'amount' | 'day' | 'notes'>, today: string): 'amount' | 'day' | 'notes' | null {
  if (!(input.amount > 0) || input.amount > EXPENSE_AMOUNT_MAX || !hasCents(input.amount)) return 'amount';
  if (!isDayString(input.day) || input.day > today) return 'day';
  if ((input.notes ?? '').trim().length > EXPENSE_NOTES_LIMIT) return 'notes';
  return null;
}

const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

/** "2026-11" → "نوفمبر 2026". */
export const monthLabel = (month: string) => `${MONTHS[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;

/** Each month's total and count, oldest first. */
export function expensesByMonth(list: readonly { day: string; amount: number }[]): ExpenseMonth[] {
  const months = new Map<string, ExpenseMonth>();
  for (const e of list) {
    const month = e.day.slice(0, 7);
    const m = months.get(month) ?? { month, amount: 0, count: 0 };
    m.amount = cents(m.amount + e.amount);
    m.count += 1;
    months.set(month, m);
  }
  return [...months.values()].sort((a, b) => a.month.localeCompare(b.month));
}

// API shapes.

export interface ExpenseCategory {
  id: number;
  name: string;
  /** How many expenses use it: a used one is not deleted. */
  uses: number;
}

export interface Expense {
  id: number;
  category: { id: number; name: string };
  amount: number;
  day: string;
  zone: { id: number; name: string } | null;
  notes: string | null;
  receipt: string | null;
  by: { id: number; name: string } | null;
  createdAt: string;
  updatedAt: string;
}

/** GET /v1/admin/expenses?from=&to=&categoryId= */
export interface ExpensesPage {
  days: ReportPeriod;
  expenses: Expense[];
  total: number;
}

export interface ExpenseMonth {
  /** "2026-11". */
  month: string;
  amount: number;
  count: number;
}

/** GET /v1/admin/reports/expenses?from=&to= (التقارير › تقرير المصاريف). */
export interface ExpensesReport {
  days: ReportPeriod;
  total: number;
  count: number;
  /** Most spent first; only the categories with expenses in the period. */
  byCategory: { id: number; name: string; amount: number; count: number; share: number }[];
  byMonth: ExpenseMonth[];
  /** حق التطبيق from the orders delivered in the period (as تقرير الإيرادات). */
  commission: number;
  /** commission − total. */
  net: number;
}
