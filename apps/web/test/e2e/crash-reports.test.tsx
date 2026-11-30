import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetSession } from '@/core/api/client';
import { CrashReportsPage } from '@/features/crash-reports/screens/CrashReportsPage';
import { insertUser, resetDb, signInAs, sql } from '../utils/db';

vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn() }), usePathname: () => '/settings/crash-reports' }));

const renderPage = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <CrashReportsPage />
    </QueryClientProvider>,
  );

const DEVICE = {
  brand: 'TECNO',
  manufacturer: 'TECNO MOBILE LIMITED',
  model: 'TECNO KJ5',
  modelId: 'KJ5',
  osName: 'Android',
  osVersion: '14',
  apiLevel: 34,
  totalMemory: 4 * 1024 ** 3,
  isDevice: true,
  screenWidth: 382,
  screenHeight: 850,
  pixelRatio: 2.75,
  locale: 'ar-EG',
  timeZone: 'Africa/Cairo',
};

/** A report as the API keeps it (UTC). */
const reported = (over: { userId?: number | null; message?: string; fatal?: boolean; device?: object; stack?: string | null } = {}) =>
  sql(
    'INSERT INTO crash_reports (user_id, name, message, stack, component_stack, screen, fatal, platform, build, version, happened_at, device, received_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [
      over.userId ?? null,
      'TypeError',
      over.message ?? "Cannot read property 'id' of undefined",
      over.stack === undefined ? 'TypeError: boom\n    at HomeScreen (index.android.bundle:1:2)' : over.stack,
      '\n    in HomeScreen\n    in RootLayout',
      '/(customer)/(tabs)/home',
      over.fatal ?? true,
      'android',
      104,
      '1.0.0',
      '2026-11-29 22:08:00',
      JSON.stringify(over.device ?? DEVICE),
      '2026-11-29 22:08:05',
    ],
  );

let customer: number;

beforeEach(async () => {
  forgetSession();
  await resetDb();
  await insertUser('admin', '01000000001', 'أحمد');
  customer = await insertUser('customer', '01554459196', 'سارة');
  await signInAs('01000000001');
});

describe('تقارير الأعطال (owner 2026-11-30; real API)', () => {
  it('lists each crash: when (Cairo time), who, which phone and build, what failed', async () => {
    await reported({ userId: customer });
    await reported({ message: 'second', fatal: false, device: {} });
    renderPage();

    const rows = (await screen.findAllByRole('row')).slice(1);
    expect(rows).toHaveLength(2);
    const [signedOut, signedIn] = rows as [HTMLElement, HTMLElement];
    expect(within(signedIn).getByText('2026/11/30 00:08')).toBeInTheDocument();
    expect(within(signedIn).getByText(/سارة/)).toBeInTheDocument();
    expect(within(signedIn).getByText('TECNO TECNO KJ5 · Android 14')).toBeInTheDocument();
    expect(within(signedIn).getByText('104')).toBeInTheDocument();
    expect(within(signedIn).getByText('وقف التطبيق')).toBeInTheDocument();
    expect(within(signedIn).getByText("TypeError: Cannot read property 'id' of undefined")).toBeInTheDocument();
    // Signed out, a phone that said nothing about itself, and one the app got past.
    expect(within(signedOut).getByText('غير مسجل')).toBeInTheDocument();
    expect(within(signedOut).getByText('—')).toBeInTheDocument();
    expect(within(signedOut).getByText('كمّل')).toBeInTheDocument();
  });

  it('opens one with the full details: account, screen, phone, and where in the code', async () => {
    await reported({ userId: customer });
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'التفاصيل' }));

    const dialog = screen.getByRole('dialog', { name: "TypeError: Cannot read property 'id' of undefined" });
    expect(within(dialog).getByText(/01554459196/)).toBeInTheDocument();
    expect(within(dialog).getByText('/(customer)/(tabs)/home')).toBeInTheDocument();
    expect(within(dialog).getByText('Android build 104 (1.0.0)')).toBeInTheDocument();
    expect(within(dialog).getByText('TECNO MOBILE LIMITED')).toBeInTheDocument();
    expect(within(dialog).getByText('4.0 GB')).toBeInTheDocument();
    expect(within(dialog).getByText('382×850 @2.75x')).toBeInTheDocument();
    expect(within(dialog).getByText(/at HomeScreen \(index\.android\.bundle:1:2\)/)).toBeInTheDocument();
    expect(within(dialog).getByText(/in RootLayout/)).toBeInTheDocument();

    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('says so when there are none', async () => {
    renderPage();
    expect(await screen.findByText('مفيش أعطال')).toBeInTheDocument();
  });

  it('loads older reports on request', async () => {
    for (let i = 0; i < 52; i++) await reported({ message: `crash ${i}` });
    renderPage();
    expect(await screen.findByText('TypeError: crash 51')).toBeInTheDocument();
    expect(screen.queryByText('TypeError: crash 1')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'عرض المزيد' }));
    expect(await screen.findByText('TypeError: crash 0')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'عرض المزيد' })).toBeNull();
  });
});
