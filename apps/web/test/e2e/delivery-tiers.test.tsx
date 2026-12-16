import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetSession } from '@/core/api/client';
import { DeliveryTiersPage } from '@/features/settings/screens/DeliveryTiersPage';
import { insertStore } from '../utils/catalog';
import { insertUser, resetDb, setPermissions, signInAs, sql } from '../utils/db';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => '/settings/delivery-tiers' }));

function renderWith(page: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{page}</QueryClientProvider>);
}

beforeEach(async () => {
  forgetSession();
  await resetDb();
  await insertUser('admin', '01000000001');
  await signInAs('01000000001');
});

describe('الإعدادات › جدول مسافات التوصيل (C1; real API)', () => {
  it('adds rows, shows the price after the discount, refuses an overlap and saves the table', async () => {
    await insertStore({ name: 'شاورما الساقية' });
    await insertStore({ name: 'كشري الحادقة' });
    renderWith(<DeliveryTiersPage />);
    const user = userEvent.setup();

    expect(await screen.findByText('الجدول فاضي: كل المتاجر بتتحسب بقاعدة رسوم التوصيل.')).toBeInTheDocument();
    expect(screen.getByText('مفعّل في 0 من 2 متجر')).toBeInTheDocument();
    const fill = async (row: number, values: Record<string, string>) => {
      for (const [label, value] of Object.entries(values)) {
        const input = screen.getByLabelText(`${label} - صف ${row}`);
        await user.clear(input);
        await user.type(input, value);
      }
    };

    // The actions show once the account's keys are in.
    await user.click(await screen.findByRole('button', { name: 'إضافة صف' }));
    await fill(1, { 'أقل مسافة (كم)': '1', 'أقصى مسافة (كم)': '2', 'تكلفة الكابتن': '17', 'تكلفة العميل': '12', 'رسوم الخدمة': '6.99' });
    await user.click(screen.getByRole('button', { name: 'إضافة صف' }));
    // A new row starts where the last one ended.
    expect(screen.getByLabelText('أقل مسافة (كم) - صف 2')).toHaveValue(2);
    await fill(2, { 'أقل مسافة (كم)': '1.5', 'أقصى مسافة (كم)': '3', 'تكلفة الكابتن': '25', 'تكلفة العميل': '15', 'رسوم الخدمة': '9.99' });
    expect(screen.getByText('الصف 2: المسافة بتبدأ قبل نهاية الصف اللي قبله')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'حفظ الجدول' })).toBeDisabled();

    await fill(2, { 'أقل مسافة (كم)': '2' });
    await user.click(screen.getByRole('switch', { name: 'خصم؟ - صف 2' }));
    await fill(2, { الخصم: '3' });
    expect(screen.getByLabelText('التكلفة بعد الخصم - صف 2')).toHaveValue('12.00');
    await user.click(screen.getByRole('button', { name: 'حفظ الجدول' }));
    expect(await screen.findByText('تم حفظ الجدول')).toBeInTheDocument();
    const rows = await sql<Record<string, string | null>[]>('SELECT from_km, to_km, driver_amount, client_fee, service_fee, discount FROM delivery_tiers ORDER BY sort');
    expect(rows).toEqual([
      { from_km: '1.00', to_km: '2.00', driver_amount: '17.00', client_fee: '12.00', service_fee: '6.99', discount: null },
      { from_km: '2.00', to_km: '3.00', driver_amount: '25.00', client_fee: '15.00', service_fee: '9.99', discount: '3.00' },
    ]);

    await user.click(screen.getByRole('button', { name: 'حذف صف 1' }));
    expect(screen.queryByLabelText('أقل مسافة (كم) - صف 2')).toBeNull();
  });

  it('switches every store on and off; without the keys it only reads', async () => {
    await insertStore({ name: 'شاورما الساقية' });
    renderWith(<DeliveryTiersPage />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'تفعيل لكل المتاجر' }));
    expect(await screen.findByText('مفعّل في 1 من 1 متجر')).toBeInTheDocument();
    expect(await sql('SELECT uses_tiers FROM stores')).toEqual([{ uses_tiers: 1 }]);
    await user.click(screen.getByRole('button', { name: 'إلغاء التفعيل لكل المتاجر' }));
    expect(await screen.findByText('مفعّل في 0 من 1 متجر')).toBeInTheDocument();
  });

  it('a reader sees the table without saving or switching', async () => {
    const staff = await insertUser('admin', '01000000005', 'سارة');
    await setPermissions(staff, ['pricing.tiers.read']);
    forgetSession();
    await signInAs('01000000005');
    renderWith(<DeliveryTiersPage />);
    expect(await screen.findByText('مفعّل في 0 من 0 متجر')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'حفظ الجدول' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'إضافة صف' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'تفعيل لكل المتاجر' })).toBeNull();
  });
});
