import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import type { ResultSetHeader } from 'mysql2/promise';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetSession } from '@/core/api/client';
import { PartnerReportsPage } from '@/features/reports/screens/PartnerReportsPage';
import { RevenuePage } from '@/features/reports/screens/RevenuePage';
import { insertStore, linkPartner } from '../utils/catalog';
import { insertUser, resetDb, signInAs, sql } from '../utils/db';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => '/reports/revenue' }));

function renderWith(page: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{page}</QueryClientProvider>);
}

/** The value of the card named `label`. */
const card = (label: string) => screen.getByText(label, { selector: 'dt' }).parentElement!.querySelector('dd')!.textContent;

let shawarma: number;
let koshary: number;
let customer: number;
let courier: number;

/** A delivery placed and delivered now by the app's courier, with its lines. */
async function delivered(store: number, items: number, appShare: number, storeGets: number, lines: [string, number, number][]) {
  const res = await sql<ResultSetHeader>(
    `INSERT INTO orders (customer_id, store_id, request_id, status, mode, items_total, delivery_fee, total, payout_option, app_percent, app_share, store_gets, store_from_driver, driver_id)
     VALUES (?, ?, UUID(), 'delivered', 'delivery', ?, 20, ?, 'app_share', 10, ?, ?, ?, ?)`,
    [customer, store, items, items + 20, appShare, storeGets, storeGets, courier],
  );
  await sql('INSERT INTO order_events (order_id, status) VALUES (?, ?), (?, ?)', [res.insertId, 'pending_review', res.insertId, 'delivered']);
  for (const [name, quantity, price] of lines) {
    await sql("INSERT INTO order_lines (order_id, name, options, removed_ingredients, unit_price, quantity) VALUES (?, ?, '[]', '[]', ?, ?)", [res.insertId, name, price, quantity]);
  }
}

beforeEach(async () => {
  forgetSession();
  await resetDb();
  customer = await insertUser('customer', '01554459196', 'منى', 'علي');
  courier = await insertUser('driver', '01000000077');
  shawarma = await insertStore({ name: 'شاورما الساقية' });
  koshary = await insertStore({ name: 'كشري الحادقة' });
  await delivered(shawarma, 200, 20, 180, [
    ['شاورما', 2, 85],
    ['بطاطس', 1, 30],
  ]);
  await delivered(koshary, 50, 5, 45, [['كشري', 1, 50]]);
  // D5: a penalty on the shawarma store today.
  const slow = (await sql<ResultSetHeader>("INSERT INTO regulations (name, kind, audience, amount) VALUES ('تأخير التجهيز', 'penalty', 'store', 30)")).insertId;
  await sql("INSERT INTO reward_records (regulation_id, kind, audience, store_id, amount, reason) VALUES (?, 'penalty', 'store', ?, 30, 'اتأخر في التجهيز')", [slow, shawarma]);
});

describe('تقرير الإيرادات (D4; real API)', () => {
  it('shows the totals and a row per supplier that sold, most sales first, with Excel', async () => {
    await insertUser('admin', '01000000001');
    await signInAs('01000000001');
    renderWith(<RevenuePage />);
    const table = await screen.findByRole('table');
    expect(card('موردين باعوا')).toBe('2');
    expect(card('الطلبات المستلمة')).toBe('2');
    expect(card('المبيعات')).toBe('250.00 ج.م');
    expect(card('ربح التطبيق')).toBe('25.00 ج.م');
    expect(card('ربح الموردين')).toBe('225.00 ج.م');
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows.map((r) => within(r).getAllByRole('cell')[0]!.textContent)).toEqual(['شاورما الساقية', 'كشري الحادقة']);
    expect(within(rows[0]!).getByRole('cell', { name: '180.00 ج.م' })).toBeInTheDocument();
    // D5: its penalty, and its net after it.
    expect(card('مخالفات الموردين')).toBe('30.00 ج.م');
    expect(within(rows[0]!).getByRole('cell', { name: '150.00 ج.م' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'تصدير Excel' })).toBeEnabled();
  });
});

describe('/partner/reports (D4, demo #22; real API)', () => {
  it("shows the partner's own store only: counts, the statement, the top items and the busy hours", async () => {
    const partner = await insertUser('partner', '01000000002');
    await linkPartner(partner, shawarma);
    await signInAs('01000000002');
    renderWith(<PartnerReportsPage />);

    expect(await screen.findByRole('heading', { name: 'التقارير: شاورما الساقية' })).toBeInTheDocument();
    expect(card('الطلبات')).toBe('1');
    expect(card('اتسلمت')).toBe('1');
    expect(card('المبيعات')).toBe('200.00 ج.م');
    expect(card('حق التطبيق')).toBe('20.00 ج.م');
    expect(card('صافي المتجر')).toBe('180.00 ج.م');
    expect(card('استلمته من المناديب')).toBe('180.00 ج.م');
    expect(card('المخالفات')).toBe('30.00 ج.م');
    expect(card('الصافي بعد المكافآت والمخالفات')).toBe('150.00 ج.م');
    expect(within(screen.getByRole('table', { name: 'المكافآت والمخالفات' })).getByText('- 30.00 ج.م')).toBeInTheDocument();
    expect(screen.queryByText('كشري')).toBeNull();

    const top = screen.getByRole('table', { name: 'الأكثر طلباً' });
    const rows = within(top).getAllByRole('row').slice(1);
    expect(rows.map((r) => within(r).getAllByRole('cell').map((c) => c.textContent))).toEqual([
      ['شاورما', '2', '170.00 ج.م'],
      ['بطاطس', '1', '30.00 ج.م'],
    ]);
    const hours = screen.getByRole('table', { name: 'أوقات الذروة' });
    expect(within(hours).getAllByRole('row').slice(1)).toHaveLength(24);
    expect(within(hours).getByRole('row', { name: /1 طلب/ })).toBeInTheDocument();
  });
});
