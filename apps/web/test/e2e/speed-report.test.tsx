import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import type { ResultSetHeader } from 'mysql2/promise';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetSession } from '@/core/api/client';
import { SpeedReportPage } from '@/features/reports/screens/SpeedReportPage';
import { insertStore } from '../utils/catalog';
import { insertUser, resetDb, signInAs, sql } from '../utils/db';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => '/reports/speed' }));

const card = (label: string) => screen.getByText(label, { selector: 'dt' }).parentElement!.querySelector('dd')!.textContent;
const UTC = "CONVERT_TZ(?, '+00:00', @@session.time_zone)";
/** Now minus `minutes`, as UTC "YYYY-MM-DD HH:MM:SS". */
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString().slice(0, 19).replace('T', ' ');

const renderPage = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <SpeedReportPage />
    </QueryClientProvider>,
  );

beforeEach(async () => {
  forgetSession();
  await resetDb();
  await insertUser('admin', '01000000001');
  await signInAs('01000000001');
});

describe('تقرير سرعة القبول والتجهيز (D10; real API)', () => {
  it('shows the averages, the fastest and a row per store and courier', async () => {
    const customer = await insertUser('customer', '01554459196');
    const courier = await insertUser('driver', '01000000003', 'محمود', 'حسن');
    const store = await insertStore({ name: 'شاورما الساقية' });
    // Placed 60 minutes ago, accepted after 4, ready after 20, taken after 6.
    for (let i = 0; i < 3; i++) {
      const res = await sql<ResultSetHeader>(
        `INSERT INTO orders (customer_id, store_id, request_id, status, mode, items_total, delivery_fee, total, payout_option, app_percent, app_share, store_gets, store_from_driver, driver_id, taken_at, created_at)
         VALUES (?, ?, UUID(), 'ready', 'delivery', 0, 20, 100, 'app_share', 10, 10, 0, 0, ?, ?, ${UTC})`,
        [customer, store, courier, ago(54), ago(60)],
      );
      await sql(`INSERT INTO order_events (order_id, status, at) VALUES (?, 'preparing', ${UTC}), (?, 'ready', ${UTC})`, [res.insertId, ago(56), res.insertId, ago(40)]);
    }
    renderPage();

    await screen.findByRole('heading', { name: 'الموردين' });
    expect(card('متوسط وقت القبول')).toBe('4 دقيقة');
    expect(card('متوسط وقت التجهيز')).toBe('16 دقيقة');
    expect(card('متوسط وقت أخذ الطلب')).toBe('2 دقيقة');
    expect(card('أسرع مورد')).toBe('شاورما الساقية');
    expect(card('أبطأ مورد')).toBe('—');

    const stores = screen.getByRole('table', { name: 'الموردين' });
    expect(within(stores).getAllByRole('row')[1]!.textContent).toContain('شاورما الساقية');
    const couriers = screen.getByRole('table', { name: 'المندوبين' });
    expect(within(couriers).getByRole('cell', { name: 'محمود حسن' })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'تصدير Excel' })).toHaveLength(2);
  });

  it('shows dashes with no orders', async () => {
    renderPage();
    await screen.findByRole('heading', { name: 'الموردين' });
    expect(card('متوسط وقت القبول')).toBe('—');
    expect(card('أسرع مندوب')).toBe('—');
  });
});
