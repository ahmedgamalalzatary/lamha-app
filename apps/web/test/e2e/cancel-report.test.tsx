import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import type { ResultSetHeader } from 'mysql2/promise';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetSession } from '@/core/api/client';
import { CancelReportPage } from '@/features/reports/screens/CancelReportPage';
import { insertStore } from '../utils/catalog';
import { insertUser, resetDb, signInAs, sql } from '../utils/db';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => '/reports/cancellations' }));

/** The value of the card named `label`. */
const card = (label: string) => screen.getByText(label, { selector: 'dt' }).parentElement!.querySelector('dd')!.textContent;
/** Now, minus `minutes`, as MySQL's UTC "YYYY-MM-DD HH:MM:SS". */
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString().slice(0, 19).replace('T', ' ');
const UTC = "CONVERT_TZ(?, '+00:00', @@session.time_zone)";

beforeEach(async () => {
  forgetSession();
  await resetDb();
  await insertUser('admin', '01000000001');
  await signInAs('01000000001');
});

describe('تقرير الطلبات الملغية (D8; real API)', () => {
  it('shows the cards, the groups, the notes and a row per order', async () => {
    const customer = await insertUser('customer', '01554459196');
    const store = await insertStore({ name: 'شاورما الساقية' });
    const stop = async (party: string | null, reason: string | null, stage: string, total: number) => {
      const res = await sql<ResultSetHeader>(
        `INSERT INTO orders (customer_id, store_id, request_id, status, mode, items_total, delivery_fee, total, payout_option, app_percent, app_share, store_gets, store_from_driver,
           cancel_party, cancel_reason, cancel_stage, cancelled_at, created_at)
         VALUES (?, ?, UUID(), 'cancelled', 'delivery', 0, 20, ?, 'app_share', 10, ?, 0, 0, ?, ?, ?, ?, ${UTC})`,
        [customer, store, total, total / 10, party, reason, stage, ago(60), ago(90)],
      );
      return res.insertId;
    };
    const first = await stop('customer', 'changed_mind', 'pending_review', 200);
    await stop('supplier', null, 'preparing', 100);
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <CancelReportPage />
      </QueryClientProvider>,
    );

    await screen.findByRole('heading', { name: 'حسب المسؤول' });
    expect(card('الطلبات الملغية')).toBe('2');
    expect(card('نسبة الإلغاء')).toBe('100٪');
    expect(card('قيمة الطلبات الملغية')).toBe('300.00 ج.م');
    expect(card('حق التطبيق الضايع')).toBe('30.00 ج.م');
    expect(card('متوسط وقت الإلغاء')).toBe('30 دقيقة');
    expect(card('إلغاء متأخر')).toBe('1');
    expect(card('من غير سبب')).toBe('1');

    const notes = screen.getByRole('list', { name: 'ملاحظات واقتراحات' });
    expect(within(notes).getByText(/1 طلب ملغي من غير سبب/)).toBeInTheDocument();

    const party = screen.getByRole('table', { name: 'حسب المسؤول' });
    expect(within(party).getAllByRole('row').slice(1).map((r) => within(r).getAllByRole('cell').map((c) => c.textContent))).toEqual([
      ['العميل', '1', '50'],
      ['المورد', '1', '50'],
    ]);
    expect(within(screen.getByRole('table', { name: 'حسب السبب' })).getByText('بدون سبب')).toBeInTheDocument();

    const orders = screen.getByRole('table', { name: 'الطلبات الملغية' });
    const row = within(orders).getByRole('cell', { name: String(100000 + first) }).closest('tr')!;
    expect(within(row).getByText('غيرت رأيي')).toBeInTheDocument();
    expect(within(row).getByText('01554459196')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'تصدير Excel' })[0]).toBeEnabled();
  });

  it('says so when nothing was cancelled', async () => {
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <CancelReportPage />
      </QueryClientProvider>,
    );
    expect(await screen.findByText('مفيش ملاحظات في الفترة دي.')).toBeInTheDocument();
    expect(card('الطلبات الملغية')).toBe('0');
  });
});
