import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cairoDay } from '@tawsela/shared';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ResultSetHeader } from 'mysql2/promise';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetSession } from '@/core/api/client';
import { OrdersPage } from '@/features/orders/screens/OrdersPage';
import { CustomerReportsPage } from '@/features/reports/screens/CustomerReportsPage';
import { insertStore } from '../utils/catalog';
import { insertUser, resetDb, signInAs, sql } from '../utils/db';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => '/reports/customers' }));

const UTC = "CONVERT_TZ(?, '+00:00', @@session.time_zone)";
const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 19).replace('T', ' ');
const dayAgo = (days: number) => cairoDay(new Date(Date.now() - days * 86_400_000));
const card = (label: string) => screen.getByText(label, { selector: 'dt' }).parentElement!.querySelector('dd')!.textContent;

function renderWith(page: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{page}</QueryClientProvider>);
}

let store: number;
async function order(customer: number, status: string, daysAgo: number) {
  const res = await sql<ResultSetHeader>(
    `INSERT INTO orders (customer_id, store_id, request_id, status, mode, items_total, delivery_fee, total, payout_option, app_percent, app_share, store_gets, store_from_driver, created_at)
     VALUES (?, ?, UUID(), ?, 'delivery', 0, 20, 100, 'app_share', 10, 10, 0, 0, ${UTC})`,
    [customer, store, status, ago(daysAgo)],
  );
  return res.insertId;
}

beforeEach(async () => {
  forgetSession();
  await resetDb();
  await insertUser('admin', '01000000001');
  await signInAs('01000000001');
  store = await insertStore({ name: 'شاورما الساقية' });
});

describe('نشاط العملاء (D14; real API)', () => {
  it('shows who opened the app and who ordered, a suggested action each, filters, and a customer\'s details', async () => {
    const mona = await insertUser('customer', '01100000001', 'منى');
    await sql('INSERT INTO app_opens (user_id, day) VALUES (?, ?), (?, ?)', [mona, dayAgo(2), mona, dayAgo(3)]);
    const omar = await insertUser('customer', '01100000002', 'عمر');
    await order(omar, 'delivered', 2);
    await order(omar, 'cancelled', 3);
    renderWith(<CustomerReportsPage />);
    const user = userEvent.setup();

    await user.click(screen.getByRole('tab', { name: 'نشاط العملاء' }));
    const table = await screen.findByRole('table', { name: 'نشاط العملاء' });
    expect(card('فتحوا التطبيق')).toBe('1');
    expect(card('طلبوا')).toBe('1');
    expect(card('فتحوا ومطلبوش')).toBe('1');
    const monaRow = within(table).getByRole('button', { name: 'تفاصيل منى' }).closest('tr')!;
    expect(within(monaRow).getByText('ابعتله كوبون')).toBeInTheDocument();
    const omarRow = within(table).getByRole('button', { name: 'تفاصيل عمر' }).closest('tr')!;
    expect(within(omarRow).getByText('ابعتله عرض علشان يطلب تاني')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'إرسال إشعار للكل (2)' })).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('عرض'), 'browsed');
    expect(within(table).queryByRole('button', { name: 'تفاصيل عمر' })).toBeNull();
    expect(screen.getByRole('button', { name: 'إرسال إشعار للكل (1)' })).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('عرض'), 'all');

    await user.click(within(table).getByRole('button', { name: 'تفاصيل عمر' }));
    const dialog = screen.getByRole('dialog', { name: 'عمر' });
    expect(within(dialog).getByText('الإجراء المقترح: ابعتله عرض علشان يطلب تاني')).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: 'الطلبات المكتملة (1)' })).toHaveAttribute('href', `/orders?status=delivered&customer=${omar}`);
    expect(within(dialog).getByRole('link', { name: 'الطلبات الملغية (1)' })).toHaveAttribute('href', `/orders?status=cancelled&customer=${omar}`);
    await user.click(within(dialog).getByRole('button', { name: 'إرسال إشعار' }));
    expect(screen.getByRole('dialog', { name: 'إرسال إشعار' })).toBeInTheDocument();
  });

  it("الطلبات shows one customer's orders, with a way back to everyone's", async () => {
    const mona = await insertUser('customer', '01100000001', 'منى');
    const omar = await insertUser('customer', '01100000002', 'عمر');
    const mine = await order(mona, 'delivered', 1);
    await order(omar, 'delivered', 1);
    renderWith(<OrdersPage initialTab="delivered" customerId={mona} />);

    expect(await screen.findByText(`#${100000 + mine}`)).toBeInTheDocument();
    expect(screen.queryByText('عمر')).toBeNull();
    expect(screen.getByText('طلبات عميل واحد: منى')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'كل العملاء' })).toHaveAttribute('href', '/orders?status=delivered');
  });
});
