import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import type { ResultSetHeader } from 'mysql2/promise';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetSession } from '@/core/api/client';
import { PeakReportPage } from '@/features/reports/screens/PeakReportPage';
import { insertStore } from '../utils/catalog';
import { insertUser, resetDb, signInAs, sql } from '../utils/db';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => '/reports/peak-hours' }));

const card = (label: string) => screen.getByText(label, { selector: 'dt' }).parentElement!.querySelector('dd')!.textContent;
const UTC = "CONVERT_TZ(?, '+00:00', @@session.time_zone)";
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());
/** Today at 10:00 or 11:00 UTC: "YYYY-MM-DD HH:MM:SS", and its Cairo hour range. */
const utc = (hour: number) => `${today()} ${hour}:00:00`;
const two = (h: number) => String(h).padStart(2, '0');
const label = (hour: number) => {
  const h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', hourCycle: 'h23' }).format(new Date(`${today()}T${hour}:00:00Z`)));
  return `من ${two(h)}:00 لـ ${two((h + 1) % 24)}:00`;
};

const renderPage = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <PeakReportPage />
    </QueryClientProvider>,
  );

beforeEach(async () => {
  forgetSession();
  await resetDb();
  await insertUser('admin', '01000000001');
  await signInAs('01000000001');
});

describe('تقرير ساعات الذروة (D9; real API)', () => {
  it('shows the peak, the heat map and a row per hour', async () => {
    const customer = await insertUser('customer', '01554459196');
    const store = await insertStore({ name: 'شاورما الساقية' });
    const place = async (hour: number, status: string) => {
      const res = await sql<ResultSetHeader>(
        `INSERT INTO orders (customer_id, store_id, request_id, status, mode, items_total, delivery_fee, total, payout_option, app_percent, app_share, store_gets, store_from_driver, created_at)
         VALUES (?, ?, UUID(), ?, 'delivery', 0, 20, 100, 'app_share', 10, 10, 0, 0, ${UTC})`,
        [customer, store, status, utc(hour)],
      );
      return res.insertId;
    };
    await place(10, 'cancelled');
    await place(10, 'cancelled');
    await place(11, 'cancelled');
    renderPage();

    await screen.findByRole('heading', { name: 'الطلبات حسب اليوم والساعة' });
    expect(card('ساعة الذروة')).toBe(label(10));
    expect(card('تركيز الذروة')).toBe('100٪');
    const weekday = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'][new Date(`${today()}T12:00:00Z`).getUTCDay()]!;
    expect(card('أكتر يوم شغل')).toBe(weekday);

    const heat = screen.getByRole('table', { name: 'الطلبات حسب اليوم والساعة' });
    expect(within(heat).getByRole('cell', { name: `${weekday} ${label(10)}: 2 طلب` })).toHaveTextContent('2');

    const hours = screen.getByRole('table', { name: 'ساعة بساعة' });
    const row = within(hours).getByRole('cell', { name: label(11) }).closest('tr')!;
    expect(within(row).getAllByRole('cell').map((c) => c.textContent)).toContain('ذروة');
    expect(within(hours).getAllByRole('row')).toHaveLength(3);
  });

  it('says so when nothing was ordered', async () => {
    renderPage();
    expect(await screen.findByText('مفيش ملاحظات في الفترة دي.')).toBeInTheDocument();
    expect(card('ساعة الذروة')).toBe('—');
  });
});
