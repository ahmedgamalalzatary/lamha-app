'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Expense, ExpenseCategory, ExpenseInput, ExpensesPage, ExpensesReport, ReportPeriod } from '@tawsela/shared';
import { api } from '@/core/api/client';
import { reportSearch } from '@/features/reports/period';

const CATEGORIES = ['admin', 'expense-categories'] as const;
const EXPENSES = ['admin', 'expenses'] as const;
const REPORT = ['admin', 'reports', 'expenses'] as const;

/** المصاريف › الأقسام (D7). */
export const useExpenseCategories = () => useQuery({ queryKey: CATEGORIES, queryFn: () => api.request<ExpenseCategory[]>('/admin/expense-categories') });

/** المصاريف (D7): the period and maybe one category; the last list stays while the next loads. */
export const useExpenses = (period: ReportPeriod, categoryId: number | null) => {
  const q = reportSearch(period) + (categoryId ? `&categoryId=${categoryId}` : '');
  return useQuery({ queryKey: [...EXPENSES, q], queryFn: () => api.request<ExpensesPage>(`/admin/expenses?${q}`), placeholderData: keepPreviousData });
};

/** التقارير › تقرير المصاريف (D7). */
export const useExpensesReport = (period: ReportPeriod) =>
  useQuery({ queryKey: [...REPORT, period.from, period.to], queryFn: () => api.request<ExpensesReport>(`/admin/reports/expenses?${reportSearch(period)}`), placeholderData: keepPreviousData });

/** Every change reads the categories, the list and the report again. */
function useChange<A, R>(fn: (args: A) => Promise<R>) {
  const client = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: () => Promise.all([CATEGORIES, EXPENSES, REPORT].map((queryKey) => client.invalidateQueries({ queryKey }))) });
}

export const useSaveCategory = () =>
  useChange(({ id, name }: { id: number | null; name: string }) =>
    api.request<ExpenseCategory>(id === null ? '/admin/expense-categories' : `/admin/expense-categories/${id}`, { method: id === null ? 'POST' : 'PUT', body: { name } }),
  );

export const useRemoveCategory = () => useChange((id: number) => api.request<void>(`/admin/expense-categories/${id}`, { method: 'DELETE' }));

export const useSaveExpense = () =>
  useChange(({ id, body }: { id: number | null; body: ExpenseInput }) =>
    api.request<Expense>(id === null ? '/admin/expenses' : `/admin/expenses/${id}`, { method: id === null ? 'POST' : 'PUT', body }),
  );

export const useRemoveExpense = () => useChange((id: number) => api.request<void>(`/admin/expenses/${id}`, { method: 'DELETE' }));
