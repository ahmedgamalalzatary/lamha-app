import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetSession } from '@/core/api/client';
import { TicketReportPage } from '@/features/reports/screens/TicketReportPage';
import { insertUser, resetDb, signInAs, sql } from '../utils/db';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => '/reports/tickets' }));

const card = (label: string) => screen.getByText(label, { selector: 'dt' }).parentElement!.querySelector('dd')!.textContent;
const UTC = "CONVERT_TZ(?, '+00:00', @@session.time_zone)";
/** Now minus `minutes`, as UTC "YYYY-MM-DD HH:MM:SS". */
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString().slice(0, 19).replace('T', ' ');

const renderPage = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <TicketReportPage />
    </QueryClientProvider>,
  );

let customer: number;
let amany: number;

/** A ticket sent `created` minutes ago, taken and closed that many minutes after it was sent. */
async function insertTicket(text: string, created: number, take: number | null, close: number | null, by: number | null = amany): Promise<void> {
  const status = close !== null ? 'done' : take !== null ? 'taken' : 'open';
  await sql(
    `INSERT INTO tickets (customer_id, type, text, status, created_at, taken_at, taken_by_id, done_at, done_by_id) VALUES (?, 'complaint', ?, ?, ${UTC}, ?, ?, ?, ?)`,
    [customer, text, status, ago(created), take === null ? null : ago(created - take), by, close === null ? null : ago(created - close), close === null ? null : by],
  );
}

beforeEach(async () => {
  forgetSession();
  await resetDb();
  await insertUser('admin', '01000000001');
  amany = await insertUser('admin', '01000000005', 'أماني', 'علي');
  customer = await insertUser('customer', '01554459196', 'منى', 'السيد');
  await signInAs('01000000001');
});

describe('تقرير الشكاوى والاقتراحات (B2, item 13; real API)', () => {
  it('shows the counts and averages, splits each measure by its band, and a click on a block filters the table', async () => {
    await insertTicket('سريعة', 100, 3, 13); // accept 3, resolve 10, total 13: within
    await insertTicket('بطيئة', 200, 8, 38); // accept 8: above
    await insertTicket('لسه جديدة', 50, null, null, null);
    await insertTicket('قديمة', 300, null, 40); // closed before tracking
    renderPage();
    const user = userEvent.setup();

    await screen.findByRole('heading', { name: 'الالتزام بالنطاقات' });
    expect(card('إجمالي التذاكر')).toBe('4');
    expect(card('تذاكر جديدة')).toBe('1');
    expect(card('تذاكر مغلقة')).toBe('3');
    expect(card('متوسط وقت القبول')).toBe('5.5 د');

    const table = screen.getByRole('table', { name: 'تفاصيل التذاكر' });
    expect(within(table).getAllByRole('row')).toHaveLength(5);
    expect(within(table).getAllByText('قبل التتبع').length).toBeGreaterThan(0);

    await user.click(screen.getByRole('button', { name: 'وقت القبول: أعلى من النطاق، 1 تذكرة' }));
    await waitFor(() => expect(within(screen.getByRole('table', { name: 'تفاصيل التذاكر' })).getAllByRole('row')).toHaveLength(2));
    expect(within(screen.getByRole('table', { name: 'تفاصيل التذاكر' })).getByText('بطيئة')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'عرض التذكرة: بطيئة' }));
    const dialog = await screen.findByRole('dialog', { name: /^تذكرة رقم/ });
    expect(within(dialog).getByText('أماني علي')).toBeInTheDocument();
    expect(within(dialog).getByText('منى السيد')).toBeInTheDocument();
  });

  it('saves the bands; the split follows them', async () => {
    await insertTicket('بطيئة', 200, 8, 38);
    renderPage();
    const user = userEvent.setup();

    await screen.findByRole('button', { name: 'وقت القبول: أعلى من النطاق، 1 تذكرة' });
    const to = screen.getByLabelText('وقت القبول: إلى');
    // Editable once the account's keys are in (reports.tickets.bands).
    await waitFor(() => expect(to).toBeEnabled());
    await user.clear(to);
    await user.type(to, '10');
    await user.click(screen.getByRole('button', { name: 'حفظ النطاقات' }));
    expect(await screen.findByRole('button', { name: 'وقت القبول: ضمن النطاق، 1 تذكرة' })).toBeInTheDocument();
    expect(await sql("SELECT min_minutes, max_minutes FROM ticket_report_bands WHERE measure = 'accept'")).toEqual([{ min_minutes: 1, max_minutes: 10 }]);
  });
});
