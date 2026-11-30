import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ResultSetHeader } from 'mysql2/promise';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetSession } from '@/core/api/client';
import { LoyaltyReportPage } from '@/features/reports/screens/LoyaltyReportPage';
import { insertStore } from '../utils/catalog';
import { insertUser, resetDb, signInAs, sql } from '../utils/db';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => '/reports/loyal-customers' }));

const UTC = "CONVERT_TZ(?, '+00:00', @@session.time_zone)";
const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 19).replace('T', ' ');
const card = (label: string) => screen.getByText(label, { selector: 'dt' }).parentElement!.querySelector('dd')!.textContent;

let store: number;
async function order(customer: number, status: string, daysAgo: number, total = 100) {
  const res = await sql<ResultSetHeader>(
    `INSERT INTO orders (customer_id, store_id, request_id, status, mode, items_total, delivery_fee, total, payout_option, app_percent, app_share, store_gets, store_from_driver, created_at)
     VALUES (?, ?, UUID(), ?, 'delivery', 0, 20, ?, 'app_share', 10, 10, 0, 0, ${UTC})`,
    [customer, store, status, total, ago(daysAgo)],
  );
  return res.insertId;
}

beforeEach(async () => {
  forgetSession();
  await resetDb();
  await insertUser('admin', '01000000001');
  await signInAs('01000000001');
  store = await insertStore({ name: 'شاورما الساقية' });
  await insertStore({ name: 'كشري التحرير' });
});

describe('العملاء الأوفياء لكل مورد (D15; real API)', () => {
  it("picks a supplier and shows its customers in segments, with the rules, a filter, the rating and complaints", async () => {
    const mona = await insertUser('customer', '01100000001', 'منى');
    for (const d of [2, 3, 4]) await order(mona, 'delivered', d, 200);
    const omar = await insertUser('customer', '01100000002', 'عمر');
    const bad = await order(omar, 'delivered', 5, 80);
    await sql("INSERT INTO ratings (order_id, customer_id, store_id, stars, tags) VALUES (?, ?, ?, 1, '[]')", [bad, omar, store]);
    await sql("INSERT INTO tickets (customer_id, type, order_id, text) VALUES (?, 'complaint', ?, 'بارد')", [omar, bad]);
    const hala = await insertUser('customer', '01100000003', 'هالة');
    await order(hala, 'delivered', 90);
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <LoyaltyReportPage />
      </QueryClientProvider>,
    );
    const user = userEvent.setup();

    expect(screen.getByText('اختار مورد علشان تشوف عملاءه.')).toBeInTheDocument();
    expect(screen.getByText('متسرب: طلب قبل كده ومطلبش من المورد في آخر 60 يوم')).toBeInTheDocument();
    const picker = screen.getByLabelText('المورد');
    await screen.findByRole('option', { name: 'شاورما الساقية' });
    await user.selectOptions(picker, String(store));

    const table = await screen.findByRole('table', { name: 'عملاء شاورما الساقية' });
    expect(card('متكرر')).toBe('1');
    expect(card('متعثر')).toBe('1');
    expect(card('متسرب')).toBe('1');
    const omarRow = within(table).getByRole('cell', { name: 'عمر' }).closest('tr')!;
    expect(within(omarRow).getByText('جديد، متعثر')).toBeInTheDocument();
    expect(within(omarRow).getAllByRole('cell').map((c) => c.textContent)).toEqual(expect.arrayContaining(['1', '1']));
    const monaRow = within(table).getByRole('cell', { name: 'منى' }).closest('tr')!;
    expect(within(monaRow).getByText(/متكرر/)).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('الشريحة'), 'lapsed');
    expect(within(table).queryByRole('cell', { name: 'منى' })).toBeNull();
    expect(within(table).getByRole('cell', { name: 'هالة' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'إرسال إشعار للكل (1)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /تصدير Excel/ })).toBeInTheDocument();
  });
});
