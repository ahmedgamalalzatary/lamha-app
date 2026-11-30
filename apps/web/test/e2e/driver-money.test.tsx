import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ResultSetHeader } from 'mysql2/promise';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetSession } from '@/core/api/client';
import { DriverRulesPage } from '@/features/drivers/screens/DriverRulesPage';
import { DriversPage } from '@/features/drivers/screens/DriversPage';
import { SettlementsPage } from '@/features/drivers/screens/SettlementsPage';
import { ComplaintsPage } from '@/features/support/screens/ComplaintsPage';
import { insertStore } from '../utils/catalog';
import { insertUser, resetDb, signInAs, sql } from '../utils/db';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => '/drivers' }));

function renderWith(page: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{page}</QueryClientProvider>);
}

let driver: number;
let customer: number;
let store: number;

/** One of his delivered orders: he earned 25 and `points` speed points. */
async function insertOrder(points = 0): Promise<number> {
  const res = await sql<ResultSetHeader>(
    `INSERT INTO orders (customer_id, store_id, request_id, status, mode, note, items_total, delivery_fee, total, payout_option, app_percent, app_share, store_gets, store_from_driver, driver_id, driver_fee, driver_points)
     VALUES (?, ?, UUID(), 'delivered', 'delivery', '', 170, 30, 200, 'app_share', 10, 17, 153, 153, ?, 25, ?)`,
    [customer, store, driver, points],
  );
  return res.insertId;
}

beforeEach(async () => {
  forgetSession();
  await resetDb();
  await insertUser('admin', '01000000001');
  driver = await insertUser('driver', '01011111111', 'كريم', 'سعيد');
  customer = await insertUser('customer', '01554459196');
  store = await insertStore({ name: 'شاورما الساقية' });
  await sql("INSERT INTO driver_settings (id, schedule, point_value) VALUES (1, '[null,null,null,null,null,null,null]', 2.5) ON DUPLICATE KEY UPDATE point_value = 2.5");
  await signInAs('01000000001');
});

describe('المندوبين › الحساب and الرسوم (contract §10, §8.7; real API)', () => {
  it('gives him his own fee rule, then back to the customer\'s fee', async () => {
    renderWith(<DriversPage />);
    const user = userEvent.setup();
    const row = (await screen.findByText('كريم سعيد')).closest('tr')!;
    expect(within(row).getByText('رسوم العميل')).toBeInTheDocument();

    await user.click(within(row).getByRole('button', { name: 'رسوم كريم سعيد' }));
    const dialog = screen.getByRole('dialog', { name: 'رسوم كريم سعيد' });
    await user.click(within(dialog).getByRole('switch', { name: 'رسوم خاصة به' }));
    await user.type(within(dialog).getByLabelText('الرسوم الأساسية (ج.م)'), '15');
    await user.type(within(dialog).getByLabelText('تشمل أول (كم)'), '2');
    expect(within(dialog).getByRole('button', { name: 'حفظ' })).toBeDisabled();
    await user.type(within(dialog).getByLabelText('لكل كيلو زيادة (ج.م)'), '4.5');
    await user.click(within(dialog).getByRole('button', { name: 'حفظ' }));
    expect(await within(row).findByText('رسوم خاصة')).toBeInTheDocument();
    expect(await sql('SELECT base_fee, base_km, per_km FROM drivers WHERE user_id = ?', [driver])).toEqual([{ base_fee: '15.00', base_km: '2.00', per_km: '4.50' }]);

    await user.click(within(row).getByRole('button', { name: 'رسوم كريم سعيد' }));
    await user.click(within(screen.getByRole('dialog', { name: 'رسوم كريم سعيد' })).getByRole('switch', { name: 'رسوم خاصة به' }));
    await user.click(screen.getByRole('button', { name: 'حفظ' }));
    expect(await within(row).findByText('رسوم العميل')).toBeInTheDocument();
  });

  it('shows his rewards and penalties (D5), links to them, and settles his balance (D6)', async () => {
    const order = await insertOrder(4);
    const late = (await sql<ResultSetHeader>("INSERT INTO regulations (name, kind, audience, amount) VALUES ('تأخير', 'penalty', 'driver', 5)")).insertId;
    const fast = (await sql<ResultSetHeader>("INSERT INTO regulations (name, kind, audience, amount) VALUES ('أسرع مندوب', 'reward', 'driver', 10)")).insertId;
    await sql("INSERT INTO reward_records (regulation_id, kind, audience, driver_id, amount, reason, order_id) VALUES (?, 'penalty', 'driver', ?, 5, 'تأخير في التوصيل', ?)", [late, driver, order]);
    await sql("INSERT INTO reward_records (regulation_id, kind, audience, driver_id, amount, reason) VALUES (?, 'reward', 'driver', ?, 10, 'أسرع الأسبوع')", [fast, driver]);
    renderWith(<DriversPage />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'حساب كريم سعيد' }));
    const dialog = screen.getByRole('dialog', { name: 'حساب كريم سعيد' });

    // 25 earned + 4 points × 2.5 + 10 reward − 5 penalty.
    expect(await within(dialog).findByText('40.00 ج.م')).toBeInTheDocument();
    expect(within(dialog).getByText('+ 10.00 ج.م')).toBeInTheDocument();
    expect(within(dialog).getByText('- 5.00 ج.م')).toBeInTheDocument();
    const penalty = within(dialog).getByText('تأخير في التوصيل').closest('tr')!;
    expect(within(penalty).getByText('مخالفة')).toBeInTheDocument();
    expect(within(penalty).getByText(`#${100000 + order}`)).toBeInTheDocument();
    expect(within(within(dialog).getByText('أسرع الأسبوع').closest('tr')!).getByText('مكافأة')).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: 'إضافة أو تعديل' })).toHaveAttribute('href', '/rewards-penalties?q=01011111111');

    // D6 التصفير: owed 10 points cash + 10 reward; he holds 22 from the order (200 collected, 153 to
    // the store, 25 his) + 5 penalty: he pays the app 7.
    const settle = within(dialog).getByRole('region', { name: 'التصفير' });
    expect(within(settle).getByLabelText('ليه')).toHaveTextContent('الإجمالي: 20.00 ج.م');
    expect(within(settle).getByLabelText('عليه')).toHaveTextContent('فلوس التطبيق معاه: 22.00 ج.م');
    expect(within(settle).getByText('كريم سعيد يدفع للتطبيق 7.00 ج.م')).toBeInTheDocument();
    expect(within(settle).getByText('لسه متعملش تصفير')).toBeInTheDocument();

    // Another order is delivered while the admin reads the question, and the page reads his money
    // again: the question keeps what it asked about, and the API refuses the changed balance.
    await user.click(within(settle).getByRole('button', { name: 'تصفير' }));
    expect(screen.getByText(/؟ بعد التصفير/)).toHaveTextContent('كريم سعيد يدفع للتطبيق 7.00 ج.م؟');
    const another = await insertOrder(0);
    act(() => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });
    await waitFor(() => expect(within(settle).getByText('كريم سعيد يدفع للتطبيق 29.00 ج.م')).toBeInTheDocument());
    expect(screen.getByText(/؟ بعد التصفير/)).toHaveTextContent('7.00 ج.م');
    await user.click(screen.getByRole('button', { name: 'تأكيد' }));
    expect(await within(settle).findByText('حساب المندوب اتغير، راجعه تاني قبل التصفير')).toBeInTheDocument();

    await user.click(within(settle).getByRole('button', { name: 'تصفير' }));
    await user.click(screen.getByRole('button', { name: 'تأكيد' }));
    expect(await within(settle).findByText('مفيش فرق، محدش يدفع لحد')).toBeInTheDocument();
    expect(within(settle).getByRole('button', { name: 'تصفير' })).toBeDisabled();
    const row = within(settle).getByRole('cell', { name: 'المندوب' }).closest('tr')!;
    expect(within(row).getByText('29.00 ج.م')).toBeInTheDocument();
    expect(await sql('SELECT driver_settlement_id IS NOT NULL AS settled FROM orders WHERE id IN (?, ?)', [order, another])).toEqual([{ settled: 1 }, { settled: 1 }]);
    expect(await sql('SELECT points, value FROM driver_payouts')).toEqual([{ points: 4, value: '10.00' }]);
  });
});

describe('المندوبين › التصفير (D6; real API)', () => {
  it("lists each courier's open balance and opens his account", async () => {
    await insertOrder(0);
    renderWith(<SettlementsPage />);
    const user = userEvent.setup();
    const row = (await screen.findByRole('cell', { name: 'كريم سعيد' })).closest('tr')!;
    // 200 collected, 153 to the store, 25 his: he holds 22 of the app's.
    expect(within(row).getByText('كريم سعيد يدفع للتطبيق 22.00 ج.م')).toBeInTheDocument();
    await user.click(within(row).getByRole('button', { name: 'حساب كريم سعيد' }));
    expect(await screen.findByRole('region', { name: 'التصفير' })).toBeInTheDocument();
  });
});

describe('نوبات العمل والقواعد › نقاط السرعة (contract §10; real API)', () => {
  it('sets the speed levels and what a point is worth', async () => {
    renderWith(<DriverRulesPage />);
    const user = userEvent.setup();
    expect(await screen.findByLabelText('قيمة النقطة (ج.م)')).toHaveValue(2.5);
    await user.click(screen.getByRole('button', { name: 'إضافة مستوى' }));
    await user.type(screen.getByLabelText('حتى (دقيقة لكل كم)'), '10');
    expect(screen.getByRole('button', { name: 'حفظ' })).toBeDisabled();
    await user.type(screen.getByLabelText('النقاط'), '5');
    await user.clear(screen.getByLabelText('قيمة النقطة (ج.م)'));
    await user.type(screen.getByLabelText('قيمة النقطة (ج.م)'), '3');
    await user.click(screen.getByRole('button', { name: 'حفظ' }));
    expect(await screen.findByText('تم حفظ التغييرات')).toBeInTheDocument();
    expect(await sql('SELECT speed_levels, point_value FROM driver_settings')).toEqual([{ speed_levels: [{ maxMinutesPerKm: 10, points: 5 }], point_value: '3.00' }]);
  });
});

describe('الشكاوى والاقتراحات (contract §10; real API)', () => {
  it("marks a delivery man's complaint and shows its number", async () => {
    const order = await insertOrder();
    const ticket = (await sql<ResultSetHeader>("INSERT INTO tickets (customer_id, type, order_id, text) VALUES (?, 'complaint', ?, 'المحل اتأخر ساعة')", [driver, order])).insertId;
    renderWith(<ComplaintsPage />);
    const row = (await screen.findByText('المحل اتأخر ساعة')).closest('tr')!;
    // D5: the number a reward or penalty names it by.
    expect(within(row).getByText(`#${ticket}`)).toBeInTheDocument();
    expect(within(row).getByText('مندوب')).toBeInTheDocument();
    expect(within(row).getByText('كريم سعيد')).toBeInTheDocument();
  });
});
