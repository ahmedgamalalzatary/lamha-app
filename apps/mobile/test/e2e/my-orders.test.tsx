import AsyncStorage from '@react-native-async-storage/async-storage';
import { type QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { fireEvent, screen, waitFor, within } from 'expo-router/testing-library';
import type { ResultSetHeader } from 'mysql2/promise';
import { ToastHost, toast } from '@/components/Toast';
import { session } from '@/core/auth/session';
import { cartApi } from '@/features/cart/api/cart';
import { CartScreen } from '@/features/cart/screens/CartScreen';
import { OrdersScreen } from '@/features/checkout/screens/OrdersScreen';
import { CustomerLive } from '@/features/orders/components/CustomerLive';
import { CustomerOrderScreen } from '@/features/orders/screens/CustomerOrderScreen';
import { insertProduct, insertStore, linkPartner } from '../utils/catalog';
import { insertUser, resetDb, signInAs, sql } from '../utils/db';
import { API_URL } from '../utils/env';
import { renderApp, testQueryClient } from '../utils/render';

let client: QueryClient;
function Root() {
  return (
    <QueryClientProvider client={client}>
      <Stack screenOptions={{ headerShown: false }} />
      <CustomerLive />
      <ToastHost />
    </QueryClientProvider>
  );
}
const ROUTES = {
  _layout: Root,
  'customer/orders': OrdersScreen,
  'cart/[storeId]': CartScreen,
  'order/[id]': CustomerOrderScreen,
};

const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));
let customer: number;
let store: number;
let shawarma: number;
let fries: number;

/** An order straight in the table, at the status the test needs: 2 × شاورما فراخ and 1 × بطاطس. */
async function insertOrder(status: string, driverId: number | null = null): Promise<number> {
  const res = await sql<ResultSetHeader>(
    `INSERT INTO orders (customer_id, store_id, request_id, status, mode, address_text, phone, note, items_total, delivery_fee, total, payout_option, app_percent, app_share, store_gets, store_from_driver, driver_id)
     VALUES (?, ?, UUID(), ?, 'delivery', 'شارع 2، مبنى 2، قهوه الشيماء', '01554459196', '', 195, 30, 225, 'app_share', 10, 19.5, 175.5, 175.5, ?)`,
    [customer, store, status, driverId],
  );
  for (const [product, name, price, quantity] of [
    [shawarma, 'شاورما فراخ', 85, 2],
    [fries, 'بطاطس', 25, 1],
  ] as const) {
    await sql(
      `INSERT INTO order_lines (order_id, product_id, name, options, removed_ingredients, option_ids, removed_ingredient_ids, unit_price, quantity)
       VALUES (?, ?, ?, '[]', '[]', '[]', '[]', ?, ?)`,
      [res.insertId, product, name, price, quantity],
    );
  }
  return res.insertId;
}

beforeEach(async () => {
  client = testQueryClient();
  await AsyncStorage.clear();
  await session.signOutLocally();
  toast.clear();
  await resetDb();
  customer = await insertUser('customer', '01554459196');
  store = await insertStore('بطاطس & دوريتوس');
  shawarma = await insertProduct(store, 'شاورما فراخ', 85);
  fries = await insertProduct(store, 'بطاطس', 25);
  await session.signIn(await signInAs('01554459196'));
});

afterEach(async () => {
  await waitFor(() => expect(client.isFetching() + client.isMutating()).toBe(0));
});

describe('طلباتي: the list (contract §8.8, L4; real API)', () => {
  it('splits the orders into "شغالة دلوقتي" and "اللي فات", with the items\' names and "ملغي"', async () => {
    const running = await insertOrder('preparing');
    const done = await insertOrder('delivered');
    const cancelled = await insertOrder('cancelled');
    await renderApp(ROUTES, { initialUrl: '/customer/orders' });

    expect(await screen.findByText('شغالة دلوقتي')).toBeTruthy();
    expect(screen.getByText('اللي فات')).toBeTruthy();
    const live = screen.getByRole('button', { name: `طلب رقم #${100000 + running}` });
    expect(within(live).getByText('قيد التجهيز')).toBeTruthy();
    expect(within(live).getByLabelText('بيتجهز')).toBeTruthy();
    const past = screen.getByRole('button', { name: `طلب رقم #${100000 + done}` });
    expect(within(past).getByText(/• شاورما فراخ، بطاطس$/)).toBeTruthy();
    expect(within(past).queryByText('ملغي')).toBeNull();
    expect(within(screen.getByRole('button', { name: `طلب رقم #${100000 + cancelled}` })).getByText('ملغي')).toBeTruthy();
    // ↻ on each finished order; none on the one still running.
    expect(screen.getAllByRole('button', { name: 'اطلب بطاطس & دوريتوس تاني' })).toHaveLength(2);
  });

  it('↻ puts a finished order back in its cart and opens it', async () => {
    await insertOrder('delivered');
    await renderApp(ROUTES, { initialUrl: '/customer/orders' });
    fireEvent.press(await screen.findByRole('button', { name: 'اطلب بطاطس & دوريتوس تاني' }));

    expect(await screen.findByText('الفاتورة')).toBeTruthy();
    expect(screen).toHavePathname(`/cart/${store}`);
    expect((await cartApi.get(store)).cart?.count).toBe(3);
  });

  it('says "لسه مطلبتش حاجة" with no orders', async () => {
    await renderApp(ROUTES, { initialUrl: '/customer/orders' });
    expect(await screen.findByText('لسه مطلبتش حاجة')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'اطلب دلوقتي' })).toBeTruthy();
  });
});

describe('طلباتي: an order\'s details (contract §8.8; real API)', () => {
  it('a delivered order opens the plain details view: store, address, captain, lines and totals', async () => {
    const driver = await insertUser('driver', '01011111111', { firstName: 'محمود', lastName: 'صبري احمد محمد' });
    const id = await insertOrder('delivered', driver);
    await sql("UPDATE order_lines SET note = 'الصوص على جنب' WHERE order_id = ? AND name = 'بطاطس'", [id]);
    await renderApp(ROUTES, { initialUrl: '/customer/orders' });
    fireEvent.press(await screen.findByRole('button', { name: `طلب رقم #${100000 + id}` }));

    expect(await screen.findByText('محمود صبري احمد محمد')).toBeTruthy();
    // The item's note for the store (L2 #6).
    expect(screen.getByText('ملاحظة: الصوص على جنب')).toBeTruthy();
    expect(screen.getByRole('header', { name: 'تفاصيل الطلب' })).toBeTruthy();
    expect(screen.getByText('تم التوصيل')).toBeTruthy();
    expect(screen.getByText('بطاطس & دوريتوس')).toBeTruthy();
    expect(screen.getByText(`رقم الطلب ${100000 + id}`)).toBeTruthy();
    expect(screen.getByText('عنوان التوصيل')).toBeTruthy();
    expect(screen.getByText('شارع 2، مبنى 2، قهوه الشيماء')).toBeTruthy();
    expect(screen.getByText('معلومات المندوب')).toBeTruthy();
    expect(screen.getByText('2 × شاورما فراخ')).toBeTruthy();
    expect(screen.getByText('170.00 ج.م')).toBeTruthy();
    expect(screen.getByText('1 × بطاطس')).toBeTruthy();
    expect(screen.getByText('195.00 ج.م')).toBeTruthy();
    expect(screen.getByText('30.00 ج.م')).toBeTruthy();
    expect(screen.getByText('قيمة الطلب')).toBeTruthy();
    expect(screen.getByText('225.00 ج.م')).toBeTruthy();
    expect(screen.getByText('الدفع عند الاستلام')).toBeTruthy();
    expect(screen.getByText('الآن')).toBeTruthy();
    // No service fee (owner, 2026-11-25), and no steps once it is delivered.
    expect(screen.queryByText('رسوم الخدمة')).toBeNull();
    expect(screen.queryByText('حالة الطلب')).toBeNull();
    expect(screen.getByRole('button', { name: 'اطلبه تاني' })).toBeTruthy();
  });

  it('an active order shows where it is, moves on live when the store accepts, and has no "اطلبه تاني"', async () => {
    const partner = await insertUser('partner', '01000000002');
    await linkPartner(partner, store);
    const id = await insertOrder('pending_review');
    await renderApp(ROUTES, { initialUrl: `/order/${id}` });

    expect(await screen.findByText('طلبك اتبعت للمحل')).toBeTruthy();
    expect(screen.getByLabelText('اتبعت')).toBeTruthy();
    expect(screen.getByLabelText('قيد المراجعة').props.accessibilityState).toMatchObject({ selected: true });
    expect(screen.getByLabelText('قيد التجهيز').props.accessibilityState).toMatchObject({ selected: false });
    expect(screen.queryByText('معلومات المندوب')).toBeNull();
    expect(screen.queryByRole('button', { name: 'اطلبه تاني' })).toBeNull();

    const { accessToken } = await signInAs('01000000002');
    const res = await fetch(`${API_URL}/partner/orders/${id}/accept`, { method: 'POST', headers: { authorization: `Bearer ${accessToken}` } });
    expect(res.status).toBe(200);
    await waitFor(() => expect(screen.getByLabelText('قيد التجهيز').props.accessibilityState).toMatchObject({ selected: true }));
    expect(screen.getByText('طلبك بيتجهز')).toBeTruthy();
  });

  it('"في مشكلة؟" stays open with what was typed when the order goes out for delivery and the live map takes over', async () => {
    const driver = await insertUser('driver', '01011111111');
    const id = await insertOrder('ready', driver);
    await renderApp(ROUTES, { initialUrl: `/order/${id}` });
    press(await screen.findByRole('button', { name: 'في مشكلة؟' }).then((b) => b.props.accessibilityLabel ?? 'في مشكلة؟'));
    fireEvent.changeText(await screen.findByLabelText('اكتب حصل إيه'), 'الأكل وصل بارد');

    await sql("UPDATE orders SET status = 'out_for_delivery' WHERE id = ?", [id]);
    await client.invalidateQueries();
    expect(await screen.findByText('مباشر')).toBeTruthy();
    expect(screen.getByText('إيه المشكلة؟')).toBeTruthy();
    expect(screen.getByLabelText('اكتب حصل إيه').props.value).toBe('الأكل وصل بارد');
  });

  it('"إلغاء الطلب" while قيد المراجعة asks why, cancels it and tells the store (D1)', async () => {
    const partner = await insertUser('partner', '01000000002');
    await linkPartner(partner, store);
    const id = await insertOrder('pending_review');
    await renderApp(ROUTES, { initialUrl: `/order/${id}` });
    await screen.findByRole('button', { name: 'إلغاء الطلب' });
    await press('إلغاء الطلب');

    expect(await screen.findByText('ليه عايز تلغي الطلب؟')).toBeTruthy();
    const confirm = () => screen.getByRole('button', { name: 'تأكيد الإلغاء' });
    expect(confirm().props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.press(screen.getByRole('radio', { name: 'الطلب اتأخر' }));
    expect(confirm().props.accessibilityState).toMatchObject({ disabled: false });
    await fireEvent.press(confirm());

    expect(await screen.findByText('اتلغى طلبك')).toBeTruthy();
    const [row] = await sql<Record<string, string>[]>('SELECT status, cancel_party, cancel_reason, cancel_stage FROM orders WHERE id = ?', [id]);
    expect(row).toEqual({ status: 'cancelled', cancel_party: 'customer', cancel_reason: 'too_slow', cancel_stage: 'pending_review' });
    const [told] = await sql<{ kind: string }[]>('SELECT kind FROM notifications WHERE user_id = ?', [partner]);
    expect(told).toEqual({ kind: 'order_cancelled_store' });
    await waitFor(() => expect(screen.queryByRole('button', { name: 'إلغاء الطلب' })).toBeNull());
  });

  it('cannot cancel once the store accepted it', async () => {
    const id = await insertOrder('preparing');
    await renderApp(ROUTES, { initialUrl: `/order/${id}` });
    expect(await screen.findByText('طلبك بيتجهز')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'إلغاء الطلب' })).toBeNull();
  });

  it('"اطلبه تاني" puts the order back in the cart and opens it, saying what was left out', async () => {
    const id = await insertOrder('delivered');
    await sql('UPDATE products SET active = 0 WHERE id = ?', [fries]);
    await renderApp(ROUTES, { initialUrl: `/order/${id}` });
    await screen.findByText('قيمة الطلب');
    press('اطلبه تاني');

    expect(await screen.findByText('الفاتورة')).toBeTruthy();
    expect(await screen.findByText('لم نضف 1 منتج لم يعد متاحاً')).toBeTruthy();
    const { cart } = await cartApi.get(store);
    expect(cart?.lines.map((l) => [l.product.id, l.quantity])).toEqual([[shawarma, 2]]);
  });

  it("goes into the order's own store cart and keeps another store's cart (contract §8.6)", async () => {
    const other = await insertStore('كشري الحادقة');
    await cartApi.add({ productId: await insertProduct(other, 'كشري', 40), quantity: 2, optionIds: [], removedIngredientIds: [] });
    const id = await insertOrder('delivered');
    await renderApp(ROUTES, { initialUrl: `/order/${id}` });
    await screen.findByText('قيمة الطلب');
    press('اطلبه تاني');

    expect(await screen.findByText('الفاتورة')).toBeTruthy();
    expect(screen).toHavePathname(`/cart/${store}`);
    expect((await cartApi.get(store)).cart?.count).toBe(3);
    expect((await cartApi.get(other)).cart?.count).toBe(2);
  });
});
