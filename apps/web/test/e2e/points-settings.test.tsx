import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetSession } from '@/core/api/client';
import { PointsSettingsPage } from '@/features/settings/screens/PointsSettingsPage';
import { insertUser, resetDb, signInAs, sql } from '../utils/db';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => '/settings/points' }));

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

describe('الإعدادات › النقاط (contract §8.16, §11 A21, rebuilt in D17; real API)', () => {
  it('checks each value, previews the rule and asks before saving [Owner: two settings]', async () => {
    renderWith(<PointsSettingsPage />);
    const user = userEvent.setup();
    const earn = await screen.findByLabelText('كل كم ج.م = نقطة واحدة');
    const value = screen.getByLabelText('قيمة النقطة (ج.م)');
    const minimum = screen.getByLabelText('الحد الأدنى للاستبدال (نقطة)');
    expect(earn).toHaveValue(10);
    expect(value).toHaveValue(0.1);
    expect(minimum).toHaveValue(100);
    expect(screen.getByText('طلب بـ 200.00 ج.م يكسب 20 نقطة، قيمتها 2.00 ج.م')).toBeInTheDocument();

    await user.clear(minimum);
    await user.type(minimum, '2.5');
    expect(screen.getByText('اكتب عدد نقاط صحيح، صفر أو أكتر')).toBeInTheDocument();
    expect(minimum).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('button', { name: 'حفظ' })).toBeDisabled();
    await user.clear(minimum);
    await user.type(minimum, '240');

    await user.clear(value);
    await user.type(value, '10');
    expect(screen.getByText('قيمة النقطة لازم تكون أقل من المبلغ اللي بيكسبها، وإلا العميل ياخد أكتر من اللي دفعه')).toBeInTheDocument();
    await user.clear(value);
    await user.type(value, '1.5');
    expect(screen.getByText('يرجع للعميل 15٪ من مشترياته: ده كتير، اتأكد إنه مقصود.')).toBeInTheDocument();
    await user.clear(value);
    await user.type(value, '0.25');
    expect(screen.getByText('طلب بـ 200.00 ج.م يكسب 20 نقطة، قيمتها 5.00 ج.م')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'حفظ' }));
    const dialog = screen.getByRole('dialog', { name: 'تأكيد قواعد النقاط' });
    expect(within(dialog).getByText('يستبدل من 240 نقطة (60.00 ج.م)، يعني بعد مشتريات 2400.00 ج.م تقريباً')).toBeInTheDocument();
    expect(await sql('SELECT minimum FROM points_settings')).toEqual([{ minimum: 100 }]);
    await user.click(within(dialog).getByRole('button', { name: 'تأكيد' }));
    expect(await screen.findByRole('status')).toHaveTextContent('تم حفظ التغييرات');
    expect(await sql('SELECT earn_every, point_value, minimum FROM points_settings')).toEqual([{ earn_every: '10.00', point_value: '0.2500', minimum: 240 }]);
  });
});
