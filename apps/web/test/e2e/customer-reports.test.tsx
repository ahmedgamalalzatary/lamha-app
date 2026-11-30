import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ResultSetHeader } from 'mysql2/promise';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetSession } from '@/core/api/client';
import { CustomerReportsPage } from '@/features/reports/screens/CustomerReportsPage';
import { insertStore } from '../utils/catalog';
import { insertUser, resetDb, signInAs, sql } from '../utils/db';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => '/reports/customers' }));

const UTC = "CONVERT_TZ(?, '+00:00', @@session.time_zone)";
/** Now minus `days`, as UTC "YYYY-MM-DD HH:MM:SS". */
const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 19).replace('T', ' ');
const card = (label: string) => screen.getByText(label, { selector: 'dt' }).parentElement!.querySelector('dd')!.textContent;

const renderPage = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <CustomerReportsPage />
    </QueryClientProvider>,
  );

let store: number;
async function order(customer: number, daysAgo: number, total = 100, lines: [string, number, number][] = []) {
  const res = await sql<ResultSetHeader>(
    `INSERT INTO orders (customer_id, store_id, request_id, status, mode, items_total, delivery_fee, total, payout_option, app_percent, app_share, store_gets, store_from_driver, created_at)
     VALUES (?, ?, UUID(), 'delivered', 'delivery', 0, 20, ?, 'app_share', 10, 10, 0, 0, ${UTC})`,
    [customer, store, total, ago(daysAgo)],
  );
  for (const [name, quantity, price] of lines) {
    await sql("INSERT INTO order_lines (order_id, name, options, removed_ingredients, unit_price, quantity) VALUES (?, ?, '[]', '[]', ?, ?)", [res.insertId, name, price, quantity]);
  }
}

beforeEach(async () => {
  forgetSession();
  await resetDb();
  await insertUser('admin', '01000000001');
  await signInAs('01000000001');
  store = await insertStore({ name: 'شاورما الساقية' });
});

describe('تقارير العملاء (D11; real API)', () => {
  it('lists the inactive customers with the 🔔, and selects rows', async () => {
    const old = await insertUser('customer', '01100000001', 'أحمد', 'علي');
    await insertUser('customer', '01100000002', 'بسمة');
    await sql("INSERT INTO push_tokens (user_id, token) VALUES (?, 'token-old')", [old]);
    await order(old, 45);
    renderPage();
    const user = userEvent.setup();

    expect(screen.getByRole('tab', { name: 'العملاء غير النشطين' })).toHaveAttribute('aria-selected', 'true');
    const table = await screen.findByRole('table', { name: 'العملاء غير النشطين' });
    const row = within(table).getByRole('cell', { name: 'أحمد علي' }).closest('tr')!;
    expect(within(row).getByRole('img', { name: 'يوصله إشعارات' })).toBeInTheDocument();
    expect(within(row).getByText('45')).toBeInTheDocument();
    expect(card('عملاء غير نشطين')).toBe('1');

    await user.click(within(row).getByRole('checkbox', { name: 'اختيار أحمد علي' }));
    expect(screen.getByText('تم اختيار 1')).toBeInTheDocument();
  });

  it('shows the customers who never ordered, and the top ones', async () => {
    await insertUser('customer', '01100000003', 'كريم');
    const busy = await insertUser('customer', '01100000004', 'دينا');
    await order(busy, 1, 200);
    await order(busy, 2, 100);
    renderPage();
    const user = userEvent.setup();

    await user.click(screen.getByRole('tab', { name: 'العملاء اللي لم يطلبوا' }));
    const never = await screen.findByRole('table', { name: 'العملاء اللي لم يطلبوا' });
    expect(within(never).getByRole('cell', { name: 'كريم' })).toBeInTheDocument();
    expect(within(never).queryByRole('cell', { name: 'دينا' })).toBeNull();
    expect(within(within(never).getByRole('cell', { name: 'كريم' }).closest('tr')!).getByRole('img', { name: 'لا يوصله إشعارات' })).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'الأكثر طلباً' }));
    const top = await screen.findByRole('table', { name: 'الأكثر طلباً' });
    const row = within(top).getByRole('cell', { name: 'دينا' }).closest('tr')!;
    expect(within(row).getByText('300.00 ج.م')).toBeInTheDocument();
  });

  it("finds a customer by phone and shows their orders and what they bought", async () => {
    const ahmed = await insertUser('customer', '01100000005', 'أحمد');
    await order(ahmed, 3, 120, [
      ['شاورما', 2, 50],
      ['بيبسي', 1, 20],
    ]);
    renderPage();
    const user = userEvent.setup();

    await user.click(screen.getByRole('tab', { name: 'العملاء ومشترياتهم' }));
    await user.type(screen.getByLabelText('ابحث بالاسم أو رقم الموبايل'), '01100000005');
    await user.click(await screen.findByRole('button', { name: 'أحمد 01100000005' }));

    const items = await screen.findByRole('table', { name: 'اللي اشتراه' });
    const row = within(items).getByRole('cell', { name: 'شاورما' }).closest('tr')!;
    expect(within(row).getAllByRole('cell').map((c) => c.textContent)).toEqual(['شاورما', '2', '100.00 ج.م']);
    expect(within(screen.getByRole('table', { name: 'طلباته' })).getByText('شاورما الساقية')).toBeInTheDocument();
    expect(card('المشتريات')).toBe('120.00 ج.م');
  });

  it('shows the active-after-a-week numbers', async () => {
    renderPage();
    const user = userEvent.setup();
    await user.click(screen.getByRole('tab', { name: 'النشطين بعد أسبوع' }));
    expect(await screen.findByText('نشطين بعد أسبوع', { selector: 'dt' })).toBeInTheDocument();
    expect(card('نشطين بعد أسبوع')).toBe('0');
  });
});
