import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ResultSetHeader } from 'mysql2';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api, forgetSession } from '@/core/api/client';
import { SendPricesPage } from '@/features/settings/screens/SendPricesPage';
import { insertUser, resetDb, signInAs, sql } from '../utils/db';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => '/settings/send' }));

function renderWith(page: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{page}</QueryClientProvider>);
}

const zone = async (name: string, active = true) => (await sql<ResultSetHeader>('INSERT INTO zones (name, polygon, active) VALUES (?, ?, ?)', [name, '[]', active])).insertId;
let hadaqa: number;
let masalla: number;

beforeEach(async () => {
  forgetSession();
  await resetDb();
  await insertUser('admin', '01000000001');
  await signInAs('01000000001');
  hadaqa = await zone('الحادقة');
  masalla = await zone('المسلة');
  await zone('المقفولة', false);
  await sql('INSERT INTO send_prices (zone_a, zone_b, price) VALUES (?, ?, 35)', [hadaqa, masalla]);
});

describe('الإعدادات › أسعار ابعت أي حاجة (L7 #18; real API)', () => {
  it('lists every pair of switched-on zones once, with its price or empty for none, and the size extras', async () => {
    renderWith(<SendPricesPage />);
    expect(await screen.findByLabelText('سعر الحادقة ↔ المسلة')).toHaveValue(35);
    expect(screen.getByLabelText('سعر الحادقة ↔ الحادقة')).toHaveValue(null);
    expect(screen.getByLabelText('سعر المسلة ↔ المسلة')).toHaveValue(null);
    expect(screen.queryByLabelText('سعر المسلة ↔ الحادقة')).toBeNull();
    expect(screen.queryByText(/المقفولة/)).toBeNull();
    expect(screen.getByText('الحجم: صغير +0.00 ج.م · متوسط +10.00 ج.م · كبير +25.00 ج.م')).toBeInTheDocument();
  });

  it('saves a price, and an empty one takes the pair off', async () => {
    renderWith(<SendPricesPage />);
    const user = userEvent.setup();
    const inside = await screen.findByLabelText('سعر الحادقة ↔ الحادقة');
    await user.type(inside, '20');
    const row = screen.getByRole('row', { name: /الحادقة ↔ الحادقة/ });
    await user.click(within(row).getByRole('button', { name: 'حفظ' }));
    expect(await within(row).findByRole('status')).toHaveTextContent('تم الحفظ');

    const pair = screen.getByLabelText('سعر الحادقة ↔ المسلة');
    await user.clear(pair);
    const other = screen.getByRole('row', { name: /الحادقة ↔ المسلة/ });
    await user.click(within(other).getByRole('button', { name: 'حفظ' }));
    expect(await within(other).findByRole('status')).toHaveTextContent('تم الحفظ');
    expect(await sql('SELECT zone_a, zone_b, price FROM send_prices')).toEqual([{ zone_a: hadaqa, zone_b: hadaqa, price: '20.00' }]);
  });

  it('typing while a save runs keeps حفظ busy, so no second save starts over it (review #17)', async () => {
    const send = api.request.bind(api);
    let release: () => void = () => undefined;
    vi.spyOn(api, 'request').mockImplementation(((path: string, options?: { method?: string }) =>
      options?.method === 'PUT' ? new Promise((done) => (release = () => done(send(path, options as never)))) : send(path, options as never)) as typeof api.request);
    renderWith(<SendPricesPage />);
    const user = userEvent.setup();
    const input = await screen.findByLabelText('سعر الحادقة ↔ الحادقة');
    await user.type(input, '15');
    const row = screen.getByRole('row', { name: /الحادقة ↔ الحادقة/ });
    await user.click(within(row).getByRole('button', { name: 'حفظ' }));
    await user.type(input, '0');
    expect(within(row).getByRole('button', { name: 'حفظ' })).toBeDisabled();
    release();
    await waitFor(() => expect(within(row).getByRole('button', { name: 'حفظ' })).toBeEnabled());
    vi.restoreAllMocks();
  });

  it('a failed save shows its error until the price is edited again', async () => {
    renderWith(<SendPricesPage />);
    const user = userEvent.setup();
    const input = await screen.findByLabelText('سعر المسلة ↔ المسلة');
    // The zone is gone by the time the admin saves.
    await sql('DELETE FROM send_prices');
    await sql('DELETE FROM zones WHERE id = ?', [masalla]);
    await user.type(input, '15');
    const row = screen.getByRole('row', { name: /المسلة ↔ المسلة/ });
    await user.click(within(row).getByRole('button', { name: 'حفظ' }));
    expect(await within(row).findByRole('alert')).toBeInTheDocument();
    expect(within(row).queryByRole('status')).toBeNull();
    await user.type(input, '0');
    expect(within(row).queryByRole('alert')).toBeNull();
  });
});
