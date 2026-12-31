import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ResultSetHeader } from 'mysql2/promise';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetSession } from '@/core/api/client';
import { OrdersPage } from '@/features/orders/screens/OrdersPage';
import { OrdersRoute } from '@/features/orders/screens/OrdersRoute';
import { DeliverySettingsPage } from '@/features/settings/screens/DeliverySettingsPage';
import { insertStore } from '../utils/catalog';
import { insertUser, resetDb, setPermissions, signInAs, sql } from '../utils/db';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/orders',
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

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

describe('الإعدادات › رسوم التوصيل والدفع (contract §8.7; real API)', () => {
  it('shows the fee rule with an example, and saves it with the global payment option', async () => {
    renderWith(<DeliverySettingsPage />);
    const user = userEvent.setup();
    const base = await screen.findByLabelText('الرسوم الأساسية (ج.م)');
    expect(base).toHaveValue(20);
    expect(screen.getByLabelText('تشمل أول (كم)')).toHaveValue(2);
    expect(screen.getByLabelText('لكل كيلو زيادة (ج.م)')).toHaveValue(10);
    // 3.3 km: 20 for the first 2 km, then 2 started km at 10.
    expect(screen.getByText('مثال: 3.3 كم = 40.00 ج.م')).toBeInTheDocument();

    await user.clear(screen.getByLabelText('نسبة التطبيق من المنتجات (%)'));
    await user.type(screen.getByLabelText('نسبة التطبيق من المنتجات (%)'), '120');
    expect(screen.getByRole('button', { name: 'حفظ' })).toBeDisabled();
    await user.clear(screen.getByLabelText('نسبة التطبيق من المنتجات (%)'));
    await user.type(screen.getByLabelText('نسبة التطبيق من المنتجات (%)'), '7.5');
    await user.clear(base);
    await user.type(base, '15');
    await user.selectOptions(screen.getByLabelText('ما يدفعه المندوب للمتجر'), 'fee_only');
    await user.click(screen.getByRole('button', { name: 'حفظ' }));

    expect(await screen.findByText('تم حفظ التغييرات')).toBeInTheDocument();
    const [row] = await sql<Record<string, string>[]>('SELECT base_fee, base_km, per_km, payout_option, app_percent FROM delivery_settings');
    expect(row).toEqual({ base_fee: '15.00', base_km: '2.00', per_km: '10.00', payout_option: 'fee_only', app_percent: '7.50' });
  });
});

describe('الطلبات: the orders table (contract §11; real API)', () => {
  async function insertOrder(values: { storeId: number; customerId: number; status?: string; note?: string; mode?: string; total?: number }) {
    const res = await sql<ResultSetHeader>(
      `INSERT INTO orders (customer_id, store_id, request_id, status, mode, phone, note, items_total, delivery_fee, total, payout_option, app_percent, app_share, store_gets, store_from_driver)
       VALUES (?, ?, UUID(), ?, ?, '01554459196', ?, 170, 30, ?, 'app_share', 10, 17, 153, 153)`,
      [values.customerId, values.storeId, values.status ?? 'pending_review', values.mode ?? 'delivery', values.note ?? '', values.total ?? 200],
    );
    return res.insertId;
  }

  it('lists every order with its code, status, flags, store, customer and total; filters by statuses and searches as you type', async () => {
    const store = await insertStore({ name: 'شاورما الساقية' });
    const customer = await insertUser('customer', '01554459196', 'منى', 'علي');
    const flagged = await insertOrder({ storeId: store, customerId: customer, note: 'بدون بصل' });
    await insertOrder({ storeId: store, customerId: customer, mode: 'pickup', total: 85 });
    await insertOrder({ storeId: store, customerId: customer, status: 'delivered', total: 300 });
    renderWith(<OrdersPage />);

    const row = (await screen.findByText(`#${100000 + flagged}`)).closest('tr')!;
    expect(within(row).getByText('بدون كابتن')).toBeInTheDocument();
    expect(within(row).getByText('ملاحظات')).toBeInTheDocument();
    expect(within(row).getByText('بدون بصل')).toBeInTheDocument();
    expect(within(row).getByText('شاورما الساقية')).toBeInTheDocument();
    expect(within(row).getByText('منى علي')).toBeInTheDocument();
    expect(within(row).getByText('200.00 ج.م')).toBeInTheDocument();
    expect(within(row).getByText('الدفع عند الاستلام')).toBeInTheDocument();
    // A pickup needs no captain.
    const pickup = screen.getByText('85.00 ج.م').closest('tr')!;
    expect(within(pickup).queryByText('بدون كابتن')).toBeNull();
    expect(within(pickup).getByText('استلام من المحل')).toBeInTheDocument();
    // One table: every status, each row with its own.
    const delivered = screen.getByText('300.00 ج.م').closest('tr')!;
    expect(within(delivered).getByText('تم التوصيل')).toBeInTheDocument();
    expect(within(row).getByText('قيد المراجعة')).toBeInTheDocument();

    const user = userEvent.setup();
    // The tabs (owner, 2026-12-31), each with its count; الكل at first.
    const tabs = screen.getByRole('tablist', { name: 'حالات الطلبات' });
    expect(within(tabs).getAllByRole('tab').map((t) => t.getAttribute('aria-label'))).toEqual(['الكل 3', 'قيد المراجعة 2', 'قيد التجهيز 0', 'جارية التوصيل 0', 'تم التسليم 1', 'ملغاة 0']);
    expect(within(tabs).getByRole('tab', { name: 'الكل 3' })).toHaveAttribute('aria-selected', 'true');
    await user.click(within(tabs).getByRole('tab', { name: 'تم التسليم 1' }));
    await waitFor(() => expect(screen.queryByText('200.00 ج.م')).toBeNull());
    expect(screen.getByText('300.00 ج.م')).toBeInTheDocument();
    await user.click(within(tabs).getByRole('tab', { name: 'الكل 3' }));
    expect(await screen.findByText('200.00 ج.م')).toBeInTheDocument();

    // The search narrows the rows while typing, by the code among the rest.
    await user.type(screen.getByRole('searchbox', { name: 'بحث في الطلبات' }), String(100000 + flagged));
    await waitFor(() => expect(screen.queryByText('300.00 ج.م')).toBeNull());
    expect(screen.getByText(`#${100000 + flagged}`)).toBeInTheDocument();
    await user.clear(screen.getByRole('searchbox', { name: 'بحث في الطلبات' }));
    await user.type(screen.getByRole('searchbox', { name: 'بحث في الطلبات' }), 'nobody');
    expect(await screen.findByText('لا توجد طلبات بالبحث ده')).toBeInTheDocument();
  });

  it('cancels an order with who is responsible, a reason and a note, and shows why on its row (D1)', async () => {
    const store = await insertStore({ name: 'شاورما الساقية' });
    const customer = await insertUser('customer', '01554459196', 'منى', 'علي');
    const id = await insertOrder({ storeId: store, customerId: customer, status: 'preparing' });
    await sql('INSERT INTO order_events (order_id, status) VALUES (?, ?)', [id, 'preparing']);
    renderWith(<OrdersPage />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: `إلغاء الطلب #${100000 + id}` }));

    const dialog = screen.getByRole('dialog', { name: `إلغاء الطلب #${100000 + id}` });
    const confirm = within(dialog).getByRole('button', { name: 'إلغاء الطلب' });
    expect(confirm).toBeDisabled();
    await user.selectOptions(within(dialog).getByLabelText('المسؤول عن الإلغاء'), 'supplier');
    await user.selectOptions(within(dialog).getByLabelText('السبب'), 'other');
    expect(within(dialog).getByText('اكتب السبب')).toBeInTheDocument();
    expect(confirm).toBeDisabled();
    await user.type(within(dialog).getByLabelText('ملاحظات'), 'المحل قفل فجأة');
    await user.click(confirm);

    await vi.waitFor(async () => {
      const [row] = await sql<Record<string, string>[]>('SELECT status, cancel_party, cancel_reason, cancel_note, cancel_stage FROM orders WHERE id = ?', [id]);
      expect(row).toEqual({ status: 'cancelled', cancel_party: 'supplier', cancel_reason: 'other', cancel_note: 'المحل قفل فجأة', cancel_stage: 'preparing' });
    });
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    const row = (await screen.findByText(`#${100000 + id}`)).closest('tr')!;
    expect(await within(row).findByRole('cell', { name: 'المورد' })).toBeInTheDocument();
    expect(within(row).getByRole('cell', { name: 'المحل قفل فجأة' })).toBeInTheDocument();
    expect(within(row).queryByRole('button', { name: `إلغاء الطلب #${100000 + id}` })).toBeNull();
  });

  it('opens filtered on the status its link names, as الرئيسية sends it (D2)', async () => {
    const store = await insertStore({ name: 'شاورما الساقية' });
    const customer = await insertUser('customer', '01554459196', 'منى', 'علي');
    await insertOrder({ storeId: store, customerId: customer, status: 'preparing', total: 410 });
    await insertOrder({ storeId: store, customerId: customer, status: 'delivered', total: 275 });
    window.history.pushState({}, '', '/orders?status=preparing');
    try {
      renderWith(<OrdersRoute />);
      expect(await screen.findByText('410.00 ج.م')).toBeInTheDocument();
      expect(screen.queryByText('275.00 ج.م')).toBeNull();
      expect(await screen.findByRole('tab', { name: 'قيد التجهيز 1' })).toHaveAttribute('aria-selected', 'true');
    } finally {
      window.history.pushState({}, '', '/');
    }
  });

  it('a tab holds every status that belongs to it: waiting for approval, ready and rejected are never lost', async () => {
    const store = await insertStore({ name: 'شاورما الساقية' });
    const customer = await insertUser('customer', '01554459196', 'منى', 'علي');
    const totals = { pending_review: 101, awaiting_approval: 102, preparing: 103, ready: 104, out_for_delivery: 105, delivered: 106, rejected: 107, cancelled: 108 };
    for (const [status, total] of Object.entries(totals)) await insertOrder({ storeId: store, customerId: customer, status, total });
    renderWith(<OrdersPage />);
    const user = userEvent.setup();
    const shown = () => Object.values(totals).filter((n) => screen.queryByText(`${n}.00 ج.م`));
    await screen.findByText('101.00 ج.م');
    for (const [name, rows] of [
      ['قيد المراجعة 2', [101, 102]],
      ['قيد التجهيز 2', [103, 104]],
      ['جارية التوصيل 1', [105]],
      ['تم التسليم 1', [106]],
      ['ملغاة 2', [107, 108]],
      ['الكل 8', Object.values(totals)],
    ] as const) {
      await user.click(await screen.findByRole('tab', { name }));
      await waitFor(() => expect(shown()).toEqual(rows));
    }
  });

  it('shows when an order was handed over and how long it took', async () => {
    const store = await insertStore({ name: 'شاورما الساقية' });
    const customer = await insertUser('customer', '01554459196', 'منى', 'علي');
    const id = await insertOrder({ storeId: store, customerId: customer, status: 'delivered' });
    await sql("UPDATE orders SET created_at = FROM_UNIXTIME(?) WHERE id = ?", [Date.parse('2026-12-01T14:27:00Z') / 1000, id]);
    await sql("INSERT INTO order_events (order_id, status, at) VALUES (?, 'delivered', FROM_UNIXTIME(?))", [id, Date.parse('2026-12-01T15:19:00Z') / 1000]);
    renderWith(<OrdersPage />);
    const row = (await screen.findByText(`#${100000 + id}`)).closest('tr')!;
    expect(within(row).getByText('5:19 PM')).toBeInTheDocument();
    expect(within(row).getByText('52 د')).toBeInTheDocument();
    // التوصيل comes before الموعد.
    const heads = screen.getAllByRole('columnheader').map((h) => h.textContent);
    expect(heads.findIndex((h) => h?.includes('التوصيل'))).toBeLessThan(heads.findIndex((h) => h?.includes('الموعد')));
  });

  it('sets any status with a note; a refused step shows why in Arabic (C2)', async () => {
    const store = await insertStore({ name: 'شاورما الساقية' });
    const customer = await insertUser('customer', '01554459196', 'منى', 'علي');
    const id = await insertOrder({ storeId: store, customerId: customer, status: 'preparing' });
    const code = 100000 + id;
    renderWith(<OrdersPage />);
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: `تغيير حالة الطلب #${code}` }));
    let dialog = screen.getByRole('dialog', { name: `تغيير حالة الطلب #${code}` });
    await user.selectOptions(within(dialog).getByLabelText('الحالة الجديدة'), 'delivered');
    expect(within(dialog).getByText('العميل هياخد نقاط الطلب، وصاحب الدعوة مكافأته لو ده أول طلب.')).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText('ملاحظة'), 'اتسلم والتطبيق وقع');
    await user.click(within(dialog).getByRole('button', { name: 'حفظ' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await sql('SELECT status FROM orders WHERE id = ?', [id])).toEqual([{ status: 'delivered' }]);

    // Back from delivered while the customer already spent the points it earned.
    await sql('UPDATE orders SET points_earned = 30 WHERE id = ?', [id]);
    await user.click(await screen.findByRole('button', { name: `تغيير حالة الطلب #${code}` }));
    dialog = screen.getByRole('dialog', { name: `تغيير حالة الطلب #${code}` });
    await user.selectOptions(within(dialog).getByLabelText('الحالة الجديدة'), 'preparing');
    await user.click(within(dialog).getByRole('button', { name: 'حفظ' }));
    expect(await within(dialog).findByText('العميل صرف النقاط اللي هتترجع، مينفعش نرجّع الحالة')).toBeInTheDocument();
  });

  it('shows when an order should arrive and flags a late one (C2)', async () => {
    const store = await insertStore({ name: 'شاورما الساقية' });
    const customer = await insertUser('customer', '01554459196', 'منى', 'علي');
    const late = await insertOrder({ storeId: store, customerId: customer, status: 'preparing' });
    await sql('UPDATE orders SET created_at = UTC_TIMESTAMP() - INTERVAL 2 HOUR WHERE id = ?', [late]);
    renderWith(<OrdersPage />);
    const row = (await screen.findByText(`#${100000 + late}`)).closest('tr')!;
    expect(within(row).getByText(/^متأخر \d+ س/)).toBeInTheDocument();
    expect(within(row).getByText('لم يتم التسليم')).toBeInTheDocument();
    expect(within(row).getByText(/^متوقع /)).toBeInTheDocument();
  });

  it("reads the driver–customer chat of an order, with orders.chat.read only (B3)", async () => {
    const store = await insertStore({ name: 'شاورما الساقية' });
    const customer = await insertUser('customer', '01554459196', 'منى', 'علي');
    const driver = await insertUser('driver', '01000000003', 'كريم', 'حسن');
    const id = await insertOrder({ storeId: store, customerId: customer, status: 'preparing' });
    await sql('UPDATE orders SET driver_id = ? WHERE id = ?', [driver, id]);
    await sql(
      "INSERT INTO order_messages (order_id, sender, sender_id, text, quick, created_at) VALUES (?, 'customer', ?, 'الدور التالت', NULL, UTC_TIMESTAMP()), (?, 'driver', ?, '', 'downstairs', UTC_TIMESTAMP())",
      [id, customer, id, driver],
    );
    const first = renderWith(<OrdersPage />);
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: `محادثة المندوب والعميل للطلب #${100000 + id}` }));
    const dialog = await screen.findByRole('dialog', { name: `محادثة المندوب والعميل #${100000 + id}` });
    expect(await within(dialog).findByText('الدور التالت')).toBeInTheDocument();
    expect(within(dialog).getByText('أنا تحت البيت')).toBeInTheDocument();
    expect(within(dialog).getByText('منى علي · العميل')).toBeInTheDocument();
    expect(within(dialog).getByText('كريم حسن · المندوب')).toBeInTheDocument();
    expect(within(dialog).queryByRole('textbox')).toBeNull();

    // Without the key the button is not there.
    const staff = await insertUser('admin', '01000000005', 'سارة');
    await setPermissions(staff, ['orders.read']);
    forgetSession();
    await signInAs('01000000005');
    first.unmount();
    renderWith(<OrdersPage />);
    expect(await screen.findByText(`#${100000 + id}`)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: `محادثة المندوب والعميل للطلب #${100000 + id}` })).toBeNull();
  });

  it('the receipt shows the bill of the items on it, though the table still has the old total', async () => {
    const store = await insertStore({ name: 'شاورما الساقية' });
    const customer = await insertUser('customer', '01554459196', 'منى', 'علي');
    const id = await insertOrder({ storeId: store, customerId: customer, status: 'preparing' });
    await sql("INSERT INTO order_lines (order_id, name, options, removed_ingredients, unit_price, quantity) VALUES (?, 'شاورما', '[]', '[]', 85, 2)", [id]);
    renderWith(<OrdersPage />);
    const open = await screen.findByRole('button', { name: `فاتورة الطلب #${100000 + id}` });

    // Another admin edits the order after this table was read.
    await sql('UPDATE order_lines SET quantity = 3 WHERE order_id = ?', [id]);
    await sql('UPDATE orders SET items_total = 255, total = 285 WHERE id = ?', [id]);
    await userEvent.setup().click(open);
    const dialog = await screen.findByRole('dialog', { name: `فاتورة الطلب #${100000 + id}` });
    expect(await within(dialog).findByText('285.00 ج.م')).toBeInTheDocument();
    expect(within(dialog).getAllByText('255.00 ج.م')).toHaveLength(2);
    expect(within(dialog).queryByText('200.00 ج.م')).toBeNull();
  });

  it("follows the bell's link to another order while the page stays open (A2 review fix)", async () => {
    const store = await insertStore({ name: 'شاورما الساقية' });
    const customer = await insertUser('customer', '01554459196', 'منى', 'علي');
    const first = await insertOrder({ storeId: store, customerId: customer, status: 'preparing', total: 410 });
    const second = await insertOrder({ storeId: store, customerId: customer, status: 'delivered', total: 275 });
    window.history.pushState({}, '', `/orders?id=${first}`);
    try {
      const { rerender } = renderWith(<OrdersRoute />);
      expect(await screen.findByText('410.00 ج.م')).toBeInTheDocument();
      window.history.pushState({}, '', `/orders?id=${second}`);
      rerender(
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
          <OrdersRoute />
        </QueryClientProvider>,
      );
      expect(await screen.findByText(`طلب واحد #${100000 + second}`)).toBeInTheDocument();
      expect(await screen.findByText('275.00 ج.م')).toBeInTheDocument();
      expect(screen.queryByText('410.00 ج.م')).toBeNull();
    } finally {
      window.history.pushState({}, '', '/');
    }
  });
});
