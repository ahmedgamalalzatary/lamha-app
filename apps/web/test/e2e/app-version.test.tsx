import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetSession } from '@/core/api/client';
import { AppVersionPage } from '@/features/settings/screens/AppVersionPage';
import { insertUser, resetDb, signInAs, sql } from '../utils/db';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => '/settings/app-version' }));

function renderWith(page: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{page}</QueryClientProvider>);
}

const STORE = 'https://play.google.com/store/apps/details?id=com.wassal.app';

beforeEach(async () => {
  forgetSession();
  await resetDb();
  await sql("INSERT INTO app_versions (platform, min_build, latest_build, store_url) VALUES ('android', 1, 1, ''), ('ios', 1, 1, '')");
  await insertUser('admin', '01000000001');
  await signInAs('01000000001');
});

describe('الإعدادات › إصدار التطبيق (L13; real API)', () => {
  it('sets Android\'s minimum, latest and link; a latest below the minimum or no link is caught first', async () => {
    renderWith(<AppVersionPage />);
    const user = userEvent.setup();
    const android = await screen.findByRole('region', { name: 'أندرويد' });
    const save = screen.getByRole('button', { name: 'حفظ' });

    await user.clear(within(android).getByLabelText('أقل إصدار مسموح'));
    await user.type(within(android).getByLabelText('أقل إصدار مسموح'), '10');
    expect(within(android).getByText('آخر إصدار لا يكون أقل من أقل إصدار مسموح')).toBeInTheDocument();
    expect(save).toBeDisabled();

    await user.clear(within(android).getByLabelText('آخر إصدار'));
    await user.type(within(android).getByLabelText('آخر إصدار'), '14');
    expect(within(android).getByText('أضف رابط التحديث (https://…) قبل طلب التحديث')).toBeInTheDocument();
    await user.type(within(android).getByLabelText('رابط التحديث'), STORE);
    expect(save).toBeEnabled();

    await user.click(save);
    expect(await screen.findByRole('status')).toHaveTextContent('تم حفظ التغييرات');
    await waitFor(async () =>
      expect(await sql('SELECT platform, min_build, latest_build, store_url FROM app_versions ORDER BY platform')).toEqual([
        { platform: 'android', min_build: 10, latest_build: 14, store_url: STORE },
        { platform: 'ios', min_build: 1, latest_build: 1, store_url: '' },
      ]),
    );
  });
});
