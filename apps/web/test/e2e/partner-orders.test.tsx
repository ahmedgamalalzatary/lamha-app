import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ResultSetHeader } from 'mysql2/promise';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetSession } from '@/core/api/client';
import { PartnerAccountPage } from '@/features/account/screens/PartnerAccountPage';
import { PartnerOrderAlerts } from '@/features/partner/components/PartnerOrderAlerts';
import { PartnerOrdersPage } from '@/features/partner/screens/PartnerOrdersPage';
import { PartnerProductsPage } from '@/features/partner/screens/PartnerProductsPage';
import { PartnerStorePage } from '@/features/partner/screens/PartnerStorePage';
import { insertCategory, insertProduct, insertStore, linkPartner } from '../utils/catalog';
import { insertUser, PASSWORD, resetDb, signInAs, sql } from '../utils/db';
import { API_URL } from '../utils/env';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => '/partner/orders' }));

let client: QueryClient;
function renderWith(page: ReactNode) {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{page}</QueryClientProvider>);
}

/** A partner page as the partner area shows it: the new-order popup, ring and printing sit around every page. */
const inArea = (page: ReactNode) => (
  <>
    <PartnerOrderAlerts />
    {page}
  </>
);
const ordersPage = () => inArea(<PartnerOrdersPage />);

/** The browser's print window: records what the page would print, then closes at once. */
function fakePrint(): string[] {
  const sheets: string[] = [];
  vi.spyOn(window, 'print').mockImplementation(() => {
    sheets.push(document.body.textContent ?? '');
    window.dispatchEvent(new Event('afterprint'));
  });
  return sheets;
}

let store: number;
let shawarma: number;
let customer: number;

/** The customer orders 2 × شاورما فراخ (85) for pickup through the real API, as the phone app does. */
async function placePickup(note = '01021327197 ده رقم الاستلام'): Promise<number> {
  const call = async (path: string, method: string, token: string | null, body?: unknown) => {
    const res = await fetch(`${API_URL}${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`);
    return res.json();
  };
  const { accessToken } = await call('/auth/login', 'POST', null, { phone: '01554459196', password: PASSWORD });
  const { cart } = await call('/me/cart/lines', 'POST', accessToken, { productId: shawarma, quantity: 2, optionIds: [], removedIngredientIds: [] });
  await call('/me/cart', 'PATCH', accessToken, { cartId: cart.id, mode: 'pickup', note });
  const bill = await call('/me/checkout/quote', 'POST', accessToken, { cartId: cart.id });
  const requestId = crypto.randomUUID();
  const { order } = await call('/me/orders', 'POST', accessToken, { cartId: bill.cartId, slot: null, expectedTotal: bill.total, requestId });
  return order.id;
}

/** An order straight in the table, at a status the test needs. */
async function insertOrder(status: string, mode = 'delivery'): Promise<number> {
  const res = await sql<ResultSetHeader>(
    `INSERT INTO orders (customer_id, store_id, request_id, status, mode, address_text, phone, note, items_total, delivery_fee, total, payout_option, app_percent, app_share, store_gets, store_from_driver)
     VALUES (?, ?, UUID(), ?, ?, 'شارع 2، مبنى 2', '01554459196', '', 170, 30, 200, 'app_share', 10, 17, 153, 153)`,
    [customer, store, status, mode],
  );
  await sql("INSERT INTO order_lines (order_id, product_id, name, options, removed_ingredients, unit_price, quantity) VALUES (?, ?, 'شاورما فراخ', '[]', '[]', 85, 2)", [
    res.insertId,
    shawarma,
  ]);
  return res.insertId;
}

const statusOf = async (id: number) => (await sql<{ status: string }[]>('SELECT status FROM orders WHERE id = ?', [id]))[0]!.status;

beforeEach(async () => {
  forgetSession();
  window.localStorage.clear();
  await resetDb();
  store = await insertStore({ name: 'شاورما الساقية' });
  await sql('UPDATE stores SET pickup_allowed = true WHERE id = ?', [store]);
  shawarma = await insertProduct(store, await insertCategory(store, 'سندوتشات'), 'شاورما فراخ', 85);
  customer = await insertUser('customer', '01554459196', 'منى', 'علي');
  const partner = await insertUser('partner', '01000000002', 'مطعم', 'الفيومي');
  await linkPartner(partner, store);
  await signInAs('01000000002');
});

afterEach(async () => {
  await waitFor(() => expect(client.isFetching() + client.isMutating()).toBe(0));
  vi.restoreAllMocks();
});

describe('/partner/orders (contract §9, §11.1; real API and live socket)', () => {
  it('a new order pops up as it arrives; قبول starts preparing it', async () => {
    renderWith(ordersPage());
    expect(await screen.findByText('لا توجد طلبات')).toBeInTheDocument();
    await screen.findByText('متصل');

    const id = await placePickup();
    const popup = await screen.findByRole('dialog', { name: `طلب رقم # ${100000 + id}` }, { timeout: 5000 });
    expect(within(popup).getByText('هل تريد قبول أو رفض الطلب ?')).toBeInTheDocument();
    expect(within(popup).getByText('01021327197 ده رقم الاستلام')).toBeInTheDocument();
    expect(within(popup).getByText('المنتجات 1')).toBeInTheDocument();
    expect(within(popup).getByText('شاورما فراخ')).toBeInTheDocument();
    expect(within(popup).getByText('2 عناصر')).toBeInTheDocument();
    expect(within(popup).getByText('الدفع عند الاستلام')).toBeInTheDocument();
    expect(within(popup).getByText('170.00 ج.م')).toBeInTheDocument();

    await userEvent.click(within(popup).getByRole('button', { name: 'قبول' }));
    await waitFor(async () => expect(await statusOf(id)).toBe('preparing'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await screen.findByText('لا توجد طلبات')).toBeInTheDocument();
  });

  it('rings on any partner page until the order is answered: closing its popup does not stop it (A3; owner 2026-12-23)', async () => {
    document.title = 'وصّل';
    const id = await insertOrder('pending_review');
    // Not the orders page: the popup and the ring come wherever the partner is.
    renderWith(inArea(<PartnerProductsPage />));
    await screen.findByRole('dialog', { name: `طلب رقم # ${100000 + id}` });
    await waitFor(() => expect(document.title).toBe('(1) طلب جديد'), { timeout: 3000 });
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    // Seen, not answered: it still rings.
    await waitFor(() => expect(document.title).toBe('(1) طلب جديد'), { timeout: 3000 });

    // Answered (here from another screen): the ring stops.
    await sql("UPDATE orders SET status = 'preparing' WHERE id = ?", [id]);
    await client.invalidateQueries();
    await waitFor(() => expect(document.title).toBe('وصّل'), { timeout: 3000 });
    await new Promise((r) => setTimeout(r, 1200));
    expect(document.title).toBe('وصّل');
  });

  it('طباعة الطلبات تلقائيًا: off at first and kept in this browser; on, each new order opens the print window once, before any answer', async () => {
    const sheets = fakePrint();
    const first = await placePickup();
    const page = renderWith(ordersPage());
    await screen.findByRole('dialog', { name: `طلب رقم # ${100000 + first}` });
    const toggle = await screen.findByRole('switch', { name: 'طباعة الطلبات تلقائيًا' });
    expect(toggle).not.toBeChecked();
    await new Promise((r) => setTimeout(r, 500));
    expect(sheets).toHaveLength(0);

    // On: the order already waiting prints, alone on the sheet with the store's name.
    await userEvent.click(toggle);
    await waitFor(() => expect(sheets).toHaveLength(1));
    expect(sheets[0]).toContain('شاورما الساقية');
    expect(sheets[0]).toContain(`الطلب # ${100000 + first}`);
    expect(sheets[0]).toContain('01021327197 ده رقم الاستلام');

    // The next order prints as it arrives, still in قيد المراجعة.
    await screen.findByText('متصل');
    const second = await placePickup('');
    await waitFor(() => expect(sheets).toHaveLength(2), { timeout: 5000 });
    expect(sheets[1]).toContain(`الطلب # ${100000 + second}`);
    expect(await statusOf(second)).toBe('pending_review');
    await new Promise((r) => setTimeout(r, 1000));
    expect(sheets).toHaveLength(2);

    // Opened again in this browser: still on, and nothing prints twice.
    page.unmount();
    renderWith(ordersPage());
    expect(await screen.findByRole('switch', { name: 'طباعة الطلبات تلقائيًا' })).toBeChecked();
    // Both still wait; the popup shows the oldest.
    await screen.findByRole('dialog', { name: `طلب رقم # ${100000 + first}` });
    await new Promise((r) => setTimeout(r, 500));
    expect(sheets).toHaveLength(2);
  });

  it("رفض asks why, from the store's list, then refuses the order (D1)", async () => {
    const id = await placePickup();
    renderWith(ordersPage());
    const popup = await screen.findByRole('dialog', { name: `طلب رقم # ${100000 + id}` });
    await userEvent.click(within(popup).getByRole('button', { name: 'رفض' }));
    const confirm = within(popup).getByRole('button', { name: 'رفض الطلب' });
    expect(confirm).toBeDisabled();
    await userEvent.selectOptions(within(popup).getByLabelText('السبب'), 'other');
    expect(confirm).toBeDisabled();
    await userEvent.type(within(popup).getByLabelText('ملاحظات'), 'الفرن عطلان');
    // Changed their mind: back to accept or reject, nothing sent.
    await userEvent.click(within(popup).getByRole('button', { name: 'رجوع' }));
    expect(within(popup).getByRole('button', { name: 'قبول' })).toBeInTheDocument();
    expect(await statusOf(id)).toBe('pending_review');

    await userEvent.click(within(popup).getByRole('button', { name: 'رفض' }));
    await userEvent.selectOptions(within(popup).getByLabelText('السبب'), 'item_unavailable');
    await userEvent.click(within(popup).getByRole('button', { name: 'رفض الطلب' }));
    await waitFor(async () => expect(await statusOf(id)).toBe('rejected'));
    const [row] = await sql<Record<string, string>[]>('SELECT cancel_party, cancel_reason FROM orders WHERE id = ?', [id]);
    expect(row).toEqual({ cancel_party: 'supplier', cancel_reason: 'item_unavailable' });
  });

  it('the details show what the store collects; تم التجهيز, then a pickup is handed over; print opens the browser\'s print', async () => {
    const delivery = await insertOrder('preparing');
    const pickup = await insertOrder('ready', 'pickup');
    await sql("UPDATE order_lines SET note = 'من غير بصل' WHERE order_id = ?", [delivery]);
    const sheets = fakePrint();
    renderWith(ordersPage());
    const user = userEvent.setup();
    await user.click(await screen.findByRole('tab', { name: 'قيد التجهيز' }));
    const row = (await screen.findByText(`#${100000 + delivery}`)).closest('tr')!;
    await user.click(within(row).getByRole('button', { name: 'التفاصيل' }));

    const details = await screen.findByRole('dialog', { name: `الطلب # ${100000 + delivery}` });
    expect(within(details).getByText('منى علي')).toBeInTheDocument();
    expect(within(details).getByText('01554459196')).toBeInTheDocument();
    expect(within(details).getByText('شارع 2، مبنى 2')).toBeInTheDocument();
    expect(within(details).getByText('الآن')).toBeInTheDocument();
    expect(within(details).getByText('2 × شاورما فراخ')).toBeInTheDocument();
    // The customer's note on the item (L2 #6).
    expect(within(details).getByText('ملاحظة: من غير بصل')).toBeInTheDocument();
    expect(within(details).getByText('30.00 ج.م')).toBeInTheDocument();
    expect(within(details).getByText('استلم من المندوب')).toBeInTheDocument();
    expect(within(details).getByText('153.00 ج.م')).toBeInTheDocument();
    // طباعة prints the order's own sheet, not the page.
    await user.click(within(details).getByRole('button', { name: 'طباعة' }));
    await waitFor(() => expect(sheets).toHaveLength(1));
    expect(sheets[0]).toContain('شاورما الساقية');
    expect(sheets[0]).toContain('2 × شاورما فراخ');
    expect(sheets[0]).toContain('ملاحظة: من غير بصل');
    expect(sheets[0]).toContain('شارع 2، مبنى 2');
    await user.click(within(details).getByRole('button', { name: 'تم التجهيز' }));
    await waitFor(async () => expect(await statusOf(delivery)).toBe('ready'));
    // A delivery leaves with the delivery man; the store has nothing more to do.
    expect(within(details).queryByRole('button', { name: 'تم الاستلام' })).toBeNull();
    await user.keyboard('{Escape}');

    await user.click(screen.getByRole('tab', { name: 'تم التجهيز' }));
    const pickupRow = (await screen.findByText(`#${100000 + pickup}`)).closest('tr')!;
    await user.click(within(pickupRow).getByRole('button', { name: 'التفاصيل' }));
    const pickupDetails = await screen.findByRole('dialog', { name: `الطلب # ${100000 + pickup}` });
    expect(within(pickupDetails).queryByText('استلم من المندوب')).toBeNull();
    await user.click(within(pickupDetails).getByRole('button', { name: 'تم الاستلام' }));
    await waitFor(async () => expect(await statusOf(pickup)).toBe('delivered'));
  });

  it('a store delivering itself sends a ready order out and closes it (Phase 13)', async () => {
    await sql("UPDATE stores SET delivered_by = 'store' WHERE id = ?", [store]);
    const id = await insertOrder('ready');
    renderWith(ordersPage());
    const user = userEvent.setup();
    await user.click(await screen.findByRole('tab', { name: 'تم التجهيز' }));
    await user.click(within((await screen.findByText(`#${100000 + id}`)).closest('tr')!).getByRole('button', { name: 'التفاصيل' }));
    const details = await screen.findByRole('dialog', { name: `الطلب # ${100000 + id}` });
    expect(within(details).queryByText('استلم من المندوب')).toBeNull();
    await user.click(within(details).getByRole('button', { name: 'خارج للتوصيل' }));
    await user.click(await within(details).findByRole('button', { name: 'تم التوصيل' }));
    await waitFor(async () => expect(await statusOf(id)).toBe('delivered'));
  });
});

describe('/partner/products and /partner/store (contract §11.1; real API)', () => {
  it('lists only the partner\'s own menu and switches a product off', async () => {
    const other = await insertStore({ name: 'كشري الحادقة' });
    await insertProduct(other, await insertCategory(other, 'كشري'), 'كشري وسط', 30);
    renderWith(<PartnerProductsPage />);
    expect(await screen.findByText('شاورما فراخ')).toBeInTheDocument();
    expect(screen.queryByText('كشري وسط')).toBeNull();
    expect(screen.queryByLabelText('المتجر')).toBeNull();
    await userEvent.click(screen.getByRole('switch', { name: 'متاح' }));
    await waitFor(async () => expect((await sql<{ active: number }[]>('SELECT active FROM products WHERE id = ?', [shawarma]))[0]!.active).toBe(0));
  });

  it('sets the hours and closes the store now, and offers nothing the admin sets', async () => {
    renderWith(<PartnerStorePage />);
    const user = userEvent.setup();
    const opens = await screen.findByLabelText('يفتح الساعة');
    expect(screen.queryByLabelText(/الحد الأدنى/)).toBeNull();
    // A time field takes its value whole, as the browser's time picker sets it.
    fireEvent.change(opens, { target: { value: '10:00' } });
    await user.click(screen.getByRole('switch', { name: 'مغلق الآن' }));
    await user.click(screen.getByRole('button', { name: 'حفظ' }));
    expect(await screen.findByText('تم حفظ التغييرات')).toBeInTheDocument();
    const [row] = await sql<{ opens_at: string; closed_now: number }[]>('SELECT opens_at, closed_now FROM stores WHERE id = ?', [store]);
    expect(row).toEqual({ opens_at: '10:00:00', closed_now: 1 });
  });

  it('the account shows how many orders the store has made', async () => {
    await insertOrder('delivered');
    await insertOrder('delivered', 'pickup');
    await insertOrder('rejected');
    renderWith(<PartnerAccountPage />);
    const row = (await screen.findByText('الطلبات اللي اتعملت')).parentElement!;
    expect(await within(row).findByText('2')).toBeInTheDocument();
  });

  it('a prescription is priced only after the pharmacy ticks that it checked it (store review S8 f)', async () => {
    const res = await sql<ResultSetHeader>(
      `INSERT INTO orders (customer_id, store_id, request_id, status, mode, address_text, phone, note, items_total, delivery_fee, total,
         payout_option, app_percent, app_share, store_gets, store_from_driver, request_kind, request_image, request_text)
       VALUES (?, ?, UUID(), 'pending_review', 'delivery', 'شارع 2', '01554459196', '', 0, 30, 30, 'app_share', 10, 0, 0, 0, 'prescription', '/uploads/requests/r1.jpg', '')`,
      [customer, store],
    );
    renderWith(ordersPage());
    const popup = await screen.findByRole('dialog', { name: `طلب رقم # ${100000 + res.insertId}` });
    const accept = within(popup).getByRole('button', { name: 'قبول' });
    await userEvent.type(within(popup).getByLabelText(/سعر الطلب/), '120');
    expect(accept).toBeDisabled();
    await userEvent.click(within(popup).getByRole('checkbox', { name: 'راجعت الروشتة: سليمة وتخص الأدوية اللي بسعّرها' }));
    expect(accept).toBeEnabled();
    await userEvent.click(accept);
    await waitFor(async () => expect(await statusOf(res.insertId)).toBe('awaiting_approval'));
  });

  it('a pharmacy request shows its text; قبول waits for the price, which fixes the bill and waits for the customer (§8.11, L7 #19)', async () => {
    const res = await sql<ResultSetHeader>(
      `INSERT INTO orders (customer_id, store_id, request_id, status, mode, address_text, phone, note, items_total, delivery_fee, total,
         payout_option, app_percent, app_share, store_gets, store_from_driver, request_kind, request_text)
       VALUES (?, ?, UUID(), 'pending_review', 'delivery', 'شارع 2', '01554459196', '', 0, 30, 30, 'app_share', 10, 0, 0, 0, 'product', 'علبة بنادول')`,
      [customer, store],
    );
    renderWith(ordersPage());
    const popup = await screen.findByRole('dialog', { name: `طلب رقم # ${100000 + res.insertId}` });
    expect(within(popup).getByText('صورة المنتج')).toBeInTheDocument();
    expect(within(popup).getByText('علبة بنادول')).toBeInTheDocument();
    expect(within(popup).queryByText('المنتجات 0')).toBeNull();
    const accept = within(popup).getByRole('button', { name: 'قبول' });
    expect(accept).toBeDisabled();
    await userEvent.type(within(popup).getByLabelText(/سعر الطلب/), '55.5');
    expect(accept).toBeEnabled();
    await userEvent.click(accept);
    await waitFor(async () => expect(await statusOf(res.insertId)).toBe('awaiting_approval'));
    const [row] = await sql<Record<string, string>[]>('SELECT items_total, total FROM orders WHERE id = ?', [res.insertId]);
    expect(row).toMatchObject({ items_total: '55.50', total: '85.50' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    await userEvent.click(screen.getByRole('tab', { name: 'بانتظار موافقة العميل' }));
    await userEvent.click(within((await screen.findByText(`#${100000 + res.insertId}`)).closest('tr')!).getByRole('button', { name: 'التفاصيل' }));
    const waiting = await screen.findByRole('dialog', { name: `الطلب # ${100000 + res.insertId}` });
    expect(within(waiting).getByRole('status')).toHaveTextContent('مستني موافقة العميل على السعر (30 دقيقة)');
    // Not accepted yet: nothing to print (as on the partner app).
    expect(within(waiting).queryByRole('button', { name: 'طباعة' })).toBeNull();
    await userEvent.click(within(waiting).getByRole('button', { name: 'رفض' }));
    await userEvent.selectOptions(within(waiting).getByLabelText('السبب'), 'too_busy');
    await userEvent.click(within(waiting).getByRole('button', { name: 'رفض الطلب' }));
    await waitFor(async () => expect(await statusOf(res.insertId)).toBe('rejected'));
  });
});
