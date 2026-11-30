import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ResultSetHeader } from 'mysql2/promise';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetSession } from '@/core/api/client';
import { HomePage } from '@/features/reports/screens/HomePage';
import { insertStore } from '../utils/catalog';
import { insertUser, resetDb, signInAs, sql } from '../utils/db';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => '/' }));

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <HomePage />
    </QueryClientProvider>,
  );
}

let store: number;
let customer: number;

/** An order placed now, at a status; delivered now when it is. */
async function order(status: string, total = 100, appShare = 10) {
  const res = await sql<ResultSetHeader>(
    `INSERT INTO orders (customer_id, store_id, request_id, status, mode, items_total, delivery_fee, total, payout_option, app_percent, app_share, store_gets, store_from_driver)
     VALUES (?, ?, UUID(), ?, 'delivery', 0, 0, ?, 'app_share', 10, ?, 0, 0)`,
    [customer, store, status, total, appShare],
  );
  await sql('INSERT INTO order_events (order_id, status) VALUES (?, ?)', [res.insertId, 'pending_review']);
  if (status === 'delivered') await sql('INSERT INTO order_events (order_id, status) VALUES (?, ?)', [res.insertId, 'delivered']);
}

/** The value of the card named `label`. */
const card = (label: string) => screen.getByText(label, { selector: 'dt' }).parentElement!.querySelector('dd')!.textContent;

beforeEach(async () => {
  forgetSession();
  await resetDb();
  await insertUser('admin', '01000000001');
  store = await insertStore({ name: 'شاورما الساقية' });
  customer = await insertUser('customer', '01554459196', 'منى', 'علي');
  await signInAs('01000000001');
});

describe('الرئيسية (D2; real API)', () => {
  it('shows the orders going now, each opening الطلبات on its tab, and the period\'s numbers', async () => {
    await order('pending_review');
    await order('preparing');
    await order('preparing');
    await order('delivered', 150.5, 15.05);
    renderPage();

    const now = await screen.findByRole('region', { name: 'الطلبات الحالية' });
    expect(await within(now).findByRole('link', { name: 'قيد التجهيز 2' })).toHaveAttribute('href', '/orders?status=preparing');
    expect(within(now).getByRole('link', { name: 'قيد المراجعة 1' })).toHaveAttribute('href', '/orders?status=pending_review');
    expect(within(now).getByText('3 طلب شغال دلوقتي')).toBeInTheDocument();

    expect(screen.getByRole('combobox', { name: 'الفترة' })).toHaveValue('last30');
    expect(card('المستلمة')).toBe('1');
    expect(card('الطلبات')).toBe('4');
    expect(card('المبيعات')).toBe('150.50 ج.م');
    expect(card('عمولة التطبيق')).toBe('15.05 ج.م');
    expect(card('تسجيلات جديدة')).toBe('1');
    expect(card('أول طلب')).toBe('1');
  });

  it('counts again for another period', async () => {
    await order('delivered');
    renderPage();
    await screen.findByRole('region', { name: 'الطلبات الحالية' });
    await vi.waitFor(() => expect(card('المستلمة')).toBe('1'));
    await userEvent.setup().selectOptions(screen.getByRole('combobox', { name: 'الفترة' }), 'lastMonth');
    await vi.waitFor(() => expect(card('المستلمة')).toBe('0'));
    expect(card('تسجيلات جديدة')).toBe('0');
  });
});
