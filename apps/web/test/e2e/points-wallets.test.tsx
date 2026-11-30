import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ExcelJS from 'exceljs';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetSession } from '@/core/api/client';
import { PointsPage } from '@/features/money/screens/PointsPage';
import { WalletMovementsPage } from '@/features/money/screens/WalletMovementsPage';
import { WalletsPage } from '@/features/money/screens/WalletsPage';
import { insertUser, resetDb, signInAs, sql } from '../utils/db';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => '/customers/points' }));

const UTC = "CONVERT_TZ(?, '+00:00', @@session.time_zone)";
const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 19).replace('T', ' ');
const card = (label: string) => screen.getByText(label, { selector: 'dt' }).parentElement!.querySelector('dd')!.textContent;

function renderWith(page: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{page}</QueryClientProvider>);
}

async function customer(phone: string, first: string, wallet: number, points: number) {
  const id = await insertUser('customer', phone, first);
  await sql('UPDATE users SET wallet_balance = ?, points_balance = ? WHERE id = ?', [wallet, points, id]);
  return id;
}
const move = (userId: number, kind: string, reason: string, amount: number, daysAgo: number, by: number | null, note = '') =>
  sql(`INSERT INTO wallet_transactions (user_id, kind, reason, amount, note, by_user_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ${UTC})`, [userId, kind, reason, amount, note, by, ago(daysAgo)]);

let adminId: number;
beforeEach(async () => {
  forgetSession();
  await resetDb();
  adminId = await insertUser('admin', '01000000001', 'سامي');
  await signInAs('01000000001');
});

describe('نقاط العملاء (D17; real API)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('lists who can redeem now with each balance in cash, and exports one customer\'s history', async () => {
    const mona = await customer('01100000001', 'منى', 0, 250);
    await customer('01100000002', 'سارة', 0, 40);
    await sql("INSERT INTO points_transactions (user_id, kind, reason, points, note) VALUES (?, 'add', 'order', 250, '')", [mona]);
    const blobs: Blob[] = [];
    URL.createObjectURL = vi.fn((b: Blob) => {
      blobs.push(b);
      return 'blob:x';
    });
    URL.revokeObjectURL = vi.fn();
    const names: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      names.push(this.download);
    });
    renderWith(<PointsPage />);
    const user = userEvent.setup();

    const table = await screen.findByRole('table', { name: 'يقدروا يستبدلوا دلوقتي' });
    expect(card('يقدروا يستبدلوا')).toBe('1');
    expect(card('قيمة نقاطهم')).toBe('25.00 ج.م');
    expect(screen.getByText('الحد الأدنى للاستبدال 100 نقطة، والنقطة بـ 0.10 ج.م.')).toBeInTheDocument();
    const row = within(table).getByRole('cell', { name: 'منى' }).closest('tr')!;
    expect(within(row).getByText('25.00 ج.م')).toBeInTheDocument();
    expect(within(table).queryByRole('cell', { name: 'سارة' })).toBeNull();

    await user.click(within(row).getByRole('button', { name: 'سجل نقاط منى' }));
    await waitFor(() => expect(names).toHaveLength(1));
    expect(names[0]).toMatch(/^سجل نقاط منى \d{4}-\d{2}-\d{2}\.xlsx$/);
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(await blobs[0]!.arrayBuffer());
    expect(book.worksheets[0]!.getRow(2).values).toEqual(expect.arrayContaining(['إضافة', 'طلب', 250]));
  });
});

describe('المحافظ and حركة المحافظ (D17; real API)', () => {
  it('lists the balances and the top top-ups', async () => {
    const mona = await customer('01100000001', 'منى', 150, 0);
    await customer('01100000002', 'عمر', 40, 0);
    await move(mona, 'add', 'admin', 150, 2, adminId);
    renderWith(<WalletsPage />);

    const balances = await screen.findByRole('table', { name: 'أرصدة المحافظ' });
    expect(card('إجمالي الأرصدة')).toBe('190.00 ج.م');
    expect(card('عملاء معاهم رصيد')).toBe('2');
    expect(within(balances).getAllByRole('row').map((r) => within(r).queryAllByRole('cell')[0]?.textContent ?? '').filter(Boolean)).toEqual(['منى', 'عمر']);
    const top = screen.getByRole('table', { name: 'أكثر العملاء شحناً' });
    expect(within(within(top).getByRole('cell', { name: 'منى' }).closest('tr')!).getByText('150.00 ج.م')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'حركة المحافظ' })).toHaveAttribute('href', '/customers/wallets/movements');
  });

  it('shows every movement with who did it, filtered by kind and reason', async () => {
    const mona = await customer('01100000001', 'منى', 90, 0);
    await move(mona, 'add', 'admin', 100, 3, adminId, 'تعويض');
    await move(mona, 'deduct', 'order', 10, 2, null);
    renderWith(<WalletMovementsPage />);
    const user = userEvent.setup();

    const table = await screen.findByRole('table', { name: 'حركة المحافظ' });
    expect(within(table).getAllByRole('row')).toHaveLength(3);
    const added = within(table).getByRole('cell', { name: 'تعويض' }).closest('tr')!;
    expect(within(added).getByText('سامي')).toBeInTheDocument();
    expect(within(added).getByText('الإدارة')).toBeInTheDocument();
    expect(within(within(table).getByRole('cell', { name: 'دفع طلب' }).closest('tr')!).getByText('التطبيق')).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('النوع'), 'deduct');
    await waitFor(() => expect(within(screen.getByRole('table', { name: 'حركة المحافظ' })).getAllByRole('row')).toHaveLength(2));
    await user.selectOptions(screen.getByLabelText('النوع'), 'all');
    await user.selectOptions(screen.getByLabelText('السبب'), 'admin');
    await waitFor(() => expect(within(screen.getByRole('table', { name: 'حركة المحافظ' })).queryByRole('cell', { name: 'دفع طلب' })).toBeNull());
  });
});
