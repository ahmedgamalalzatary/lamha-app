import { describe, expect, it } from 'vitest';
import { EXPENSE_AMOUNT_MAX, EXPENSE_CATEGORY_NAME_LIMIT, EXPENSE_NOTES_LIMIT, expenseCategoryProblem, expenseProblem, expensesByMonth, monthLabel } from '../../src/expense.js';

const TODAY = '2026-11-30';

describe('expenseCategoryProblem (D7)', () => {
  it('takes a name, trimmed, up to the limit', () => {
    expect(expenseCategoryProblem('  إيجار ')).toBeNull();
    expect(expenseCategoryProblem('   ')).toBe('name');
    expect(expenseCategoryProblem('ا'.repeat(EXPENSE_CATEGORY_NAME_LIMIT + 1))).toBe('name');
  });
});

describe('expenseProblem (D7)', () => {
  const ok = { amount: 1500, day: '2026-11-15', notes: '' };

  it('takes an amount over 0, a real day up to today, and optional notes', () => {
    expect(expenseProblem(ok, TODAY)).toBeNull();
    expect(expenseProblem({ ...ok, day: TODAY, notes: 'فاتورة الكهربا' }, TODAY)).toBeNull();
    expect(expenseProblem({ amount: 0.5, day: '2025-12-01' }, TODAY)).toBeNull();
  });

  it('refuses no amount, too much, or more than two decimals', () => {
    expect(expenseProblem({ ...ok, amount: 0 }, TODAY)).toBe('amount');
    expect(expenseProblem({ ...ok, amount: EXPENSE_AMOUNT_MAX + 1 }, TODAY)).toBe('amount');
    expect(expenseProblem({ ...ok, amount: 10.001 }, TODAY)).toBe('amount');
  });

  it('refuses a day that is not real or is after today', () => {
    expect(expenseProblem({ ...ok, day: '2026-02-30' }, TODAY)).toBe('day');
    expect(expenseProblem({ ...ok, day: '2026-12-01' }, TODAY)).toBe('day');
    expect(expenseProblem({ ...ok, day: '30/11/2026' }, TODAY)).toBe('day');
  });

  it('keeps the notes short', () => {
    expect(expenseProblem({ ...ok, notes: 'ا'.repeat(EXPENSE_NOTES_LIMIT + 1) }, TODAY)).toBe('notes');
  });
});

describe('expensesByMonth and monthLabel (D7)', () => {
  it('adds the expenses of each month, oldest first, to the cent', () => {
    expect(
      expensesByMonth([
        { day: '2026-11-02', amount: 100.1 },
        { day: '2026-10-31', amount: 50 },
        { day: '2026-11-30', amount: 0.2 },
      ]),
    ).toEqual([
      { month: '2026-10', amount: 50, count: 1 },
      { month: '2026-11', amount: 100.3, count: 2 },
    ]);
    expect(expensesByMonth([])).toEqual([]);
  });

  it('names a month in Arabic', () => {
    expect(monthLabel('2026-11')).toBe('نوفمبر 2026');
    expect(monthLabel('2027-01')).toBe('يناير 2027');
  });
});
