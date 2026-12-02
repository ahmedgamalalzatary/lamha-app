import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetSession } from '@/core/api/client';
import { AppVersionsPage } from '@/features/reports/screens/AppVersionsPage';
import { insertUser, resetDb, signInAs, sql } from '../utils/db';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => '/reports/app-versions' }));

const card = (label: string) => screen.getByText(label, { selector: 'dt' }).parentElement!.querySelector('dd')!.textContent;

const renderPage = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AppVersionsPage />
    </QueryClientProvider>,
  );

const onBuild = async (role: 'customer' | 'driver' | 'partner', phone: string, build: number, platform: 'android' | 'ios', daysAgo = 0) => {
  const id = await insertUser(role, phone);
  await sql('UPDATE users SET app_build = ?, app_platform = ?, app_seen_at = UTC_TIMESTAMP() - INTERVAL ? DAY WHERE id = ?', [build, platform, daysAgo, id]);
};

beforeEach(async () => {
  forgetSession();
  await resetDb();
  await insertUser('admin', '01000000001');
  await signInAs('01000000001');
});

describe('إصدارات التطبيق (real API)', () => {
  it('shows each platform’s accounts per build, the roles in their own columns, and who an older lowest build would lock out', async () => {
    await onBuild('customer', '01100000001', 3, 'android');
    await onBuild('driver', '01100000002', 3, 'android');
    await onBuild('customer', '01100000003', 2, 'android', 10);
    await onBuild('partner', '01100000004', 7, 'ios');
    // Quiet for over 30 days: not counted.
    await onBuild('customer', '01100000005', 1, 'android', 40);
    renderPage();

    const android = await screen.findByRole('table', { name: 'Android' });
    const rows = within(android).getAllByRole('row');
    expect(rows).toHaveLength(3);
    const cells = (i: number) => within(rows[i]!).getAllByRole('cell').map((c) => c.textContent);
    // الإصدار، الحالة، العملاء، المندوبين، الموردين، الإجمالي، على إصدارات أقدم
    expect(cells(1)).toEqual(['3', 'أحدث نسخة', '1', '1', '0', '2', '1']);
    expect(cells(2)).toEqual(['2', 'أحدث نسخة', '1', '0', '0', '1', '0']);
    const ios = screen.getByRole('table', { name: 'iOS' });
    expect(within(ios).getAllByRole('row')).toHaveLength(2);

    expect(card('نشط على Android')).toBe('3');
    expect(card('نشط على iOS')).toBe('1');
    expect(screen.getByText(/آخر 30 يوم/)).toBeInTheDocument();
  });

  it('says so when no account has opened the app yet', async () => {
    renderPage();
    await screen.findByRole('heading', { name: 'Android' });
    expect(card('نشط على Android')).toBe('0');
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });
});
