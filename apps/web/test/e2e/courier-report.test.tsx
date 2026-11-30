import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import type { ResultSetHeader } from 'mysql2/promise';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetSession } from '@/core/api/client';
import { CourierReportPage } from '@/features/reports/screens/CourierReportPage';
import { insertStore } from '../utils/catalog';
import { insertUser, resetDb, signInAs, sql } from '../utils/db';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => '/reports/couriers' }));

const UTC = "CONVERT_TZ(?, '+00:00', @@session.time_zone)";
const utc = (ms: number) => new Date(ms).toISOString().slice(0, 19).replace('T', ' ');
const card = (label: string) => screen.getByText(label, { selector: 'dt' }).parentElement!.querySelector('dd')!.textContent;

let store: number;
let customer: number;
async function courier(phone: string, first: string) {
  const id = await insertUser('driver', phone, first);
  await sql('INSERT INTO drivers (user_id) VALUES (?)', [id]);
  return id;
}
async function delivery(driver: number, daysAgo: number, minutes: number, fee = 20, earning = 15) {
  const taken = Date.now() - daysAgo * 86_400_000 - 3 * 3600_000;
  const res = await sql<ResultSetHeader>(
    `INSERT INTO orders (customer_id, store_id, request_id, status, mode, items_total, delivery_fee, total, payout_option, app_percent, app_share, store_gets, store_from_driver, driver_id, taken_at, driver_fee)
     VALUES (?, ?, UUID(), 'delivered', 'delivery', 100, ?, 120, 'app_share', 10, 10, 0, 0, ?, ?, ?)`,
    [customer, store, fee, driver, utc(taken), earning],
  );
  await sql(`INSERT INTO order_events (order_id, status, at) VALUES (?, 'delivered', ${UTC})`, [res.insertId, utc(taken + minutes * 60_000)]);
}

beforeEach(async () => {
  forgetSession();
  await resetDb();
  await insertUser('admin', '01000000001');
  await signInAs('01000000001');
  store = await insertStore({ name: 'شاورما الساقية' });
  customer = await insertUser('customer', '01100000001');
});

describe('إحصائيات المندوبين (D16; real API)', () => {
  it('shows the eight cards, the top couriers, zones, daily groups and a table with each one\'s speed', async () => {
    const karim = await courier('01200000001', 'كريم');
    const sameh = await courier('01200000002', 'سامح');
    for (const d of [2, 2, 3]) await delivery(karim, d, 20);
    for (let i = 0; i < 3; i++) await delivery(sameh, 4, 40, 30, 20);
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <CourierReportPage />
      </QueryClientProvider>,
    );

    const table = await screen.findByRole('table', { name: 'كل المندوبين' });
    expect(card('الطلبات المسلّمة')).toBe('6');
    expect(card('المندوبين')).toBe('2');
    expect(card('قيمة التوصيل')).toBe('150.00 ج.م');
    expect(screen.getByText('حق التطبيق منها 45.00 ج.م')).toBeInTheDocument();
    expect(card('متوسط رسوم التوصيل')).toBe('25.00 ج.م');
    expect(card('متوسط وقت التوصيل')).toBe('30 دقيقة');
    expect(card('طلبات المندوب في اليوم')).toBe('2');
    expect(card('تركيز الشغل')).toBe('50٪');
    expect(card('الأبطأ')).toBe('سامح');

    const karimRow = within(table).getByRole('cell', { name: 'كريم' }).closest('tr')!;
    expect(within(karimRow).getByText('سريع')).toBeInTheDocument();
    expect(within(within(table).getByRole('cell', { name: 'سامح' }).closest('tr')!).getByText('بطيء')).toBeInTheDocument();
    expect(within(screen.getByRole('table', { name: 'الأسرع' })).getAllByRole('row')).toHaveLength(3);
    const zones = screen.getByRole('table', { name: 'المناطق' });
    expect(within(zones).getAllByRole('row')).toHaveLength(2);
    expect(within(zones).getByRole('cell', { name: '6' })).toBeInTheDocument();
    const groups = screen.getByRole('table', { name: 'المندوبين حسب طلباتهم في اليوم' });
    expect(within(within(groups).getByRole('cell', { name: 'أقل من 3 طلبات في اليوم' }).closest('tr')!).getByRole('cell', { name: '1' })).toBeInTheDocument();
  });
});
