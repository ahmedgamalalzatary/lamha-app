import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ResultSetHeader } from 'mysql2/promise';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetSession } from '@/core/api/client';
import { ExpenseCategoriesPage } from '@/features/expenses/screens/ExpenseCategoriesPage';
import { ExpensesPage } from '@/features/expenses/screens/ExpensesPage';
import { ExpensesReportPage } from '@/features/expenses/screens/ExpensesReportPage';
import { insertStore } from '../utils/catalog';
import { insertUser, resetDb, signInAs, sql } from '../utils/db';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => '/expenses' }));

function renderWith(page: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{page}</QueryClientProvider>);
}

/** The value of the card named `label`. */
const card = (label: string) => screen.getByText(label, { selector: 'dt' }).parentElement!.querySelector('dd')!.textContent;
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());

const category = async (name: string) => (await sql<ResultSetHeader>('INSERT INTO expense_categories (name) VALUES (?)', [name])).insertId;
const expense = (categoryId: number, amount: number, day: string) => sql('INSERT INTO expenses (category_id, amount, day) VALUES (?, ?, ?)', [categoryId, amount, day]);

beforeEach(async () => {
  forgetSession();
  await resetDb();
  await insertUser('admin', '01000000001');
  await signInAs('01000000001');
});

describe('أقسام المصاريف (D7; real API)', () => {
  it('adds and renames a category; one with expenses cannot be deleted', async () => {
    const rent = await category('إيجار');
    await expense(rent, 100, today());
    renderWith(<ExpenseCategoriesPage />);
    const user = userEvent.setup();
    const row = (await screen.findByRole('cell', { name: 'إيجار' })).closest('tr')!;
    expect(within(row).getByRole('button', { name: 'حذف إيجار' })).toBeDisabled();

    await user.type(screen.getByLabelText('قسم جديد'), 'إيجار');
    await user.click(screen.getByRole('button', { name: 'إضافة القسم' }));
    expect(await screen.findByText('فيه قسم مصاريف بنفس الاسم')).toBeInTheDocument();
    await user.clear(screen.getByLabelText('قسم جديد'));
    await user.type(screen.getByLabelText('قسم جديد'), 'إعلانات');
    await user.click(screen.getByRole('button', { name: 'إضافة القسم' }));
    const ads = (await screen.findByRole('cell', { name: 'إعلانات' })).closest('tr')!;

    await user.click(within(ads).getByRole('button', { name: 'تعديل إعلانات' }));
    const dialog = screen.getByRole('dialog', { name: 'تعديل إعلانات' });
    await user.clear(within(dialog).getByLabelText('اسم القسم'));
    await user.type(within(dialog).getByLabelText('اسم القسم'), 'إعلانات فيسبوك');
    await user.click(within(dialog).getByRole('button', { name: 'حفظ' }));
    const renamed = (await screen.findByRole('cell', { name: 'إعلانات فيسبوك' })).closest('tr')!;

    await user.click(within(renamed).getByRole('button', { name: 'حذف إعلانات فيسبوك' }));
    await user.click(screen.getByRole('button', { name: 'تأكيد' }));
    await vi.waitFor(() => expect(screen.queryByRole('cell', { name: 'إعلانات فيسبوك' })).toBeNull());
    expect(await sql('SELECT name FROM expense_categories')).toEqual([{ name: 'إيجار' }]);
  });
});

describe('المصاريف (D7; real API)', () => {
  it('adds an expense with its zone, lists it with the total, edits and deletes it', async () => {
    await category('إيجار');
    const zone = (await sql<ResultSetHeader>("INSERT INTO zones (name, polygon) VALUES ('الفيوم', '[]')")).insertId;
    renderWith(<ExpensesPage />);
    const user = userEvent.setup();
    expect(await screen.findByText('مفيش بيانات في الفترة دي')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'إضافة مصروف' }));
    const dialog = screen.getByRole('dialog', { name: 'إضافة مصروف' });
    await vi.waitFor(() => expect(within(within(dialog).getByLabelText('القسم')).getAllByRole('option')).toHaveLength(2));
    await user.selectOptions(within(dialog).getByLabelText('القسم'), within(dialog).getByRole('option', { name: 'إيجار' }));
    expect(within(dialog).getByLabelText('اليوم')).toHaveValue(today());
    expect(within(dialog).getByRole('button', { name: 'حفظ' })).toBeDisabled();
    await user.type(within(dialog).getByLabelText('المبلغ (ج.م)'), '5000');
    await vi.waitFor(() => expect(within(within(dialog).getByLabelText('المنطقة (اختياري)')).getAllByRole('option')).toHaveLength(2));
    await user.selectOptions(within(dialog).getByLabelText('المنطقة (اختياري)'), String(zone));
    await user.type(within(dialog).getByLabelText('ملاحظات (اختياري)'), 'إيجار المكتب');
    await user.click(within(dialog).getByRole('button', { name: 'حفظ' }));

    const row = (await screen.findByRole('cell', { name: 'إيجار المكتب' })).closest('tr')!;
    expect(within(row).getByText('الفيوم')).toBeInTheDocument();
    expect(card('إجمالي المصاريف')).toBe('5000.00 ج.م');
    expect(screen.getByRole('button', { name: 'تصدير Excel' })).toBeEnabled();

    await user.click(within(row).getByRole('button', { name: `تعديل مصروف إيجار ${today()}` }));
    const edit = screen.getByRole('dialog', { name: 'تعديل مصروف' });
    await user.clear(within(edit).getByLabelText('المبلغ (ج.م)'));
    await user.type(within(edit).getByLabelText('المبلغ (ج.م)'), '4500');
    await user.click(within(edit).getByRole('button', { name: 'حفظ' }));
    await vi.waitFor(() => expect(card('إجمالي المصاريف')).toBe('4500.00 ج.م'));

    await user.click(within(row).getByRole('button', { name: `حذف مصروف إيجار ${today()}` }));
    await user.click(screen.getByRole('button', { name: 'تأكيد' }));
    expect(await screen.findByText('مفيش بيانات في الفترة دي')).toBeInTheDocument();
    expect(await sql('SELECT action FROM audit_log ORDER BY id')).toEqual([{ action: 'expense.create' }, { action: 'expense.update' }, { action: 'expense.delete' }]);
  });

  it('without categories, says to add one first', async () => {
    renderWith(<ExpensesPage />);
    expect(await screen.findByRole('link', { name: 'أقسام المصاريف' })).toHaveAttribute('href', '/expenses/categories');
    expect(screen.getByRole('button', { name: 'إضافة مصروف' })).toBeDisabled();
  });
});

describe('تقرير المصاريف (D7; real API)', () => {
  it("shows the app's net, and the expenses by category and by month", async () => {
    const rent = await category('إيجار');
    const ads = await category('إعلانات');
    await expense(rent, 3000, today());
    await expense(ads, 1000, today());
    const customer = await insertUser('customer', '01554459196');
    const store = await insertStore({ name: 'شاورما الساقية' });
    const res = await sql<ResultSetHeader>(
      `INSERT INTO orders (customer_id, store_id, request_id, status, mode, items_total, delivery_fee, total, payout_option, app_percent, app_share, store_gets, store_from_driver)
       VALUES (?, ?, UUID(), 'delivered', 'delivery', 0, 0, 0, 'app_share', 10, 4500, 0, 0)`,
      [customer, store],
    );
    await sql("INSERT INTO order_events (order_id, status) VALUES (?, 'delivered')", [res.insertId]);
    renderWith(<ExpensesReportPage />);

    await screen.findByRole('heading', { name: 'حسب القسم' });
    expect(card('حق التطبيق')).toBe('4500.00 ج.م');
    expect(card('المصاريف')).toBe('4000.00 ج.م');
    expect(card('صافي التطبيق')).toBe('500.00 ج.م');
    const [byCategory, byMonth] = screen.getAllByRole('table');
    const rows = within(byCategory!).getAllByRole('row').slice(1);
    expect(rows.map((r) => within(r).getAllByRole('cell').map((c) => c.textContent))).toEqual([
      ['إيجار', '1', '3000.00 ج.م', '75'],
      ['إعلانات', '1', '1000.00 ج.م', '25'],
    ]);
    expect(within(byMonth!).getAllByRole('row')).toHaveLength(2);
  });
});
