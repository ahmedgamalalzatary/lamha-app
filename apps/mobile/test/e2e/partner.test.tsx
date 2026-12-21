import AsyncStorage from '@react-native-async-storage/async-storage';
import { type QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { createAudioPlayer } from 'expo-audio';
import * as Notifications from 'expo-notifications';
import * as Print from 'expo-print';
import { fireEvent, screen, waitFor, within } from 'expo-router/testing-library';
import type { ResultSetHeader } from 'mysql2/promise';
import { Vibration } from 'react-native';
import { ToastHost, toast } from '@/components/Toast';
import { session } from '@/core/auth/session';
import { AccountScreen } from '@/features/account/screens/AccountScreen';
import { SupportChatScreen } from '@/features/chat/screens/SupportChatScreen';
import { PartnerHomeScreen } from '@/features/partner/screens/PartnerHomeScreen';
import { PartnerLive } from '@/features/partner/components/PartnerLive';
import { useAutoPrint } from '@/features/partner/auto-print';
import { PartnerOrderScreen } from '@/features/partner/screens/PartnerOrderScreen';
import { PartnerOrdersScreen } from '@/features/partner/screens/PartnerOrdersScreen';
import { PartnerProductsScreen } from '@/features/partner/screens/PartnerProductsScreen';
import { PartnerReportsScreen } from '@/features/partner/screens/PartnerReportsScreen';
import { PartnerReviewsScreen } from '@/features/partner/screens/PartnerReviewsScreen';
import { insertCategory, insertMenuItem, insertStore } from '../utils/catalog';
import { insertUser, PASSWORD, resetDb, signInAs, sql } from '../utils/db';
import { API_URL } from '../utils/env';
import { renderApp, testQueryClient } from '../utils/render';

let client: QueryClient;
function Root() {
  return (
    <QueryClientProvider client={client}>
      <Stack screenOptions={{ headerShown: false }} />
      <PartnerLive />
      <ToastHost />
    </QueryClientProvider>
  );
}
const ROUTES = {
  _layout: Root,
  'partner/index': PartnerHomeScreen,
  'partner/orders': PartnerOrdersScreen,
  'partner/products': PartnerProductsScreen,
  'partner/account': AccountScreen,
  'partner-order/[id]': PartnerOrderScreen,
  'partner-reviews': PartnerReviewsScreen,
  'partner-reports': PartnerReportsScreen,
  'support-chat': SupportChatScreen,
};

const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));
let store: number;
let shawarma: number;
let customer: number;

/** The customer orders 2 × شاورما فراخ (85) for pickup through the real API, as their phone does. */
async function placePickup(): Promise<number> {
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
  await call('/me/cart', 'PATCH', accessToken, { cartId: cart.id, mode: 'pickup', note: '01021327197 ده رقم الاستلام' });
  const bill = await call('/me/checkout/quote', 'POST', accessToken, { cartId: cart.id });
  const requestId = `00000000-0000-4000-8000-${String(Date.now()).slice(-12)}`;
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
  client = testQueryClient();
  await AsyncStorage.clear();
  useAutoPrint.setState({ on: false, printed: [] });
  jest.mocked(Print.printAsync).mockClear();
  await session.signOutLocally();
  toast.clear();
  await resetDb();
  store = await insertStore('شاورما الساقية', 'restaurant', { pickupAllowed: true });
  const sandwiches = await insertCategory(store, 'سندوتشات');
  shawarma = await insertMenuItem(store, sandwiches, 'شاورما فراخ', 85);
  await insertMenuItem(store, await insertCategory(store, 'مشروبات', 1), 'كولا', 15);
  customer = await insertUser('customer', '01554459196', { firstName: 'منى', lastName: 'علي' });
  const partner = await insertUser('partner', '01000000002');
  await sql('UPDATE users SET store_id = ? WHERE id = ?', [store, partner]);
  await session.signIn(await signInAs('01000000002'));
});

afterEach(async () => {
  await waitFor(() => expect(client.isFetching() + client.isMutating()).toBe(0));
});

describe('the partner app (contract §9; real API and live socket)', () => {
  it('a new order rings and pops up as it arrives; قبول starts preparing it', async () => {
    const vibrate = jest.spyOn(Vibration, 'vibrate');
    const player = createAudioPlayer(null);
    expect(player.playing).toBe(false);
    await renderApp(ROUTES, { initialUrl: '/partner' });
    expect(await screen.findByText('الطلبات الجديده')).toBeTruthy();
    expect(await screen.findByText('لا توجد طلبات جديدة')).toBeTruthy();
    await screen.findByLabelText('متصل');

    const id = await placePickup();
    expect(await screen.findByText(`طلب رقم # ${100000 + id}`, {}, { timeout: 5000 })).toBeTruthy();
    // It rings and buzzes over and over (owner, 2026-12-21), with a notification too.
    expect(vibrate).toHaveBeenCalledWith(expect.any(Array), true);
    expect(player).toMatchObject({ playing: true, loop: true });
    expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledWith(
      expect.objectContaining({ content: expect.objectContaining({ title: 'طلب جديد', data: expect.objectContaining({ path: `/partner-order/${id}` }) }) }),
    );
    expect(screen.getByText('هل تريد قبول أو رفض الطلب ?')).toBeTruthy();
    expect(screen.getAllByText('01021327197 ده رقم الاستلام').length).toBeGreaterThan(0);
    expect(screen.getByText('المنتجات 1')).toBeTruthy();
    expect(screen.getByText('2 عناصر')).toBeTruthy();
    expect(screen.getByText('الدفع عند الاستلام')).toBeTruthy();
    // The card under the popup.
    expect(screen.getByText(`#${100000 + id} - قيد المراجعة`)).toBeTruthy();

    await press('قبول');
    await waitFor(async () => expect(await statusOf(id)).toBe('preparing'));
    expect(await screen.findByText('لا توجد طلبات جديدة')).toBeTruthy();
    expect(screen.queryByText('هل تريد قبول أو رفض الطلب ?')).toBeNull();
    expect(player.playing).toBe(false);
  });

  it('on an iPhone, which has no back button, ✕ leaves the popup for later (jest runs as iOS)', async () => {
    const id = await placePickup();
    await renderApp(ROUTES, { initialUrl: '/partner' });
    expect(await screen.findByText(`طلب رقم # ${100000 + id}`)).toBeTruthy();
    await press('لاحقاً');
    // Later is not an answer: it keeps ringing.
    expect(createAudioPlayer(null).playing).toBe(true);
    await waitFor(() => expect(screen.queryByText(`طلب رقم # ${100000 + id}`)).toBeNull());
    expect(await statusOf(id)).toBe('pending_review');
  });

  describe('printing orders (owner, 2026-12-21)', () => {
    const sheets = () => jest.mocked(Print.printAsync).mock.calls.map(([o]) => o.html!.match(/# (\d{6})/)?.[1]);

    it('طباعة on an accepted order prints it; one not accepted yet has no button', async () => {
      const id = await insertOrder('preparing');
      await renderApp(ROUTES, { initialUrl: `/partner-order/${id}` });
      await fireEvent.press(await screen.findByRole('button', { name: 'طباعة' }));
      await waitFor(() => expect(sheets()).toEqual([String(100000 + id)]));
      expect(jest.mocked(Print.printAsync).mock.calls[0]![0].html).toContain('شاورما الساقية');
    });

    it('an order still waiting has no طباعة', async () => {
      const id = await insertOrder('pending_review');
      await renderApp(ROUTES, { initialUrl: `/partner-order/${id}` });
      expect((await screen.findAllByRole('button', { name: 'قبول' })).length).toBeGreaterThan(0);
      expect(screen.queryByRole('button', { name: 'طباعة' })).toBeNull();
    });

    it('off at first: a new order opens no print window', async () => {
      const id = await placePickup();
      await renderApp(ROUTES, { initialUrl: '/partner' });
      expect(await screen.findByText(`طلب رقم # ${100000 + id}`)).toBeTruthy();
      expect(sheets()).toEqual([]);
    });

    it('switched on in حسابي, new orders print before any answer, one after the other, each once', async () => {
      await renderApp(ROUTES, { initialUrl: '/partner/account' });
      await fireEvent.press(await screen.findByRole('switch', { name: 'طباعة الطلبات تلقائيًا' }));
      const first = await insertOrder('pending_review');
      const second = await insertOrder('pending_review');
      await client.invalidateQueries();
      await waitFor(() => expect(sheets()).toEqual([String(100000 + first), String(100000 + second)]));
      expect(await statusOf(first)).toBe('pending_review');
      await client.invalidateQueries();
      await waitFor(() => expect(client.isFetching()).toBe(0));
      expect(sheets()).toHaveLength(2);
      // Kept on this phone.
      expect(await AsyncStorage.getItem('tawsela.autoPrint')).toContain('"on":true');
    });
  });

  it('رفض asks why, then refuses an order waiting when the app opens (D1)', async () => {
    const id = await placePickup();
    await renderApp(ROUTES, { initialUrl: '/partner' });
    expect(await screen.findByText(`طلب رقم # ${100000 + id}`)).toBeTruthy();
    await press('رفض');
    expect(screen.getByRole('button', { name: 'رفض الطلب' }).props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.press(screen.getByRole('radio', { name: 'غير ذلك' }));
    expect(screen.getByRole('button', { name: 'رفض الطلب' }).props.accessibilityState).toMatchObject({ disabled: true });
    // Changed their mind: back to قبول and رفض, nothing sent.
    await press('رجوع');
    expect(screen.getByRole('button', { name: 'قبول' })).toBeTruthy();
    expect(await statusOf(id)).toBe('pending_review');

    await press('رفض');
    await fireEvent.press(screen.getByRole('radio', { name: 'غير ذلك' }));
    await fireEvent.changeText(screen.getByLabelText('ملاحظات'), 'الفرن عطلان');
    await press('رفض الطلب');
    await waitFor(async () => expect(await statusOf(id)).toBe('rejected'));
    const [row] = await sql<Record<string, string>[]>('SELECT cancel_party, cancel_reason, cancel_note FROM orders WHERE id = ?', [id]);
    expect(row).toEqual({ cancel_party: 'supplier', cancel_reason: 'other', cancel_note: 'الفرن عطلان' });
  });

  it('the details show what the store collects from the delivery man, and تم التجهيز', async () => {
    const id = await insertOrder('preparing');
    await renderApp(ROUTES, { initialUrl: '/partner/orders' });
    await press('قيد التجهيز');
    const card = await screen.findByLabelText(`طلب رقم #${100000 + id}`);
    await fireEvent.press(within(card).getByRole('button', { name: 'التفاصيل' }));

    expect(await screen.findByText(`الطلب # ${100000 + id}`)).toBeTruthy();
    expect(screen.getByText('منى علي')).toBeTruthy();
    expect(screen.getByText('01554459196')).toBeTruthy();
    expect(screen.getByText('شارع 2، مبنى 2')).toBeTruthy();
    expect(screen.getByText('الآن')).toBeTruthy();
    expect(screen.getByText('2 × شاورما فراخ')).toBeTruthy();
    expect(screen.getByText('30.00 ج.م')).toBeTruthy();
    expect(screen.getByText('استلم من المندوب')).toBeTruthy();
    expect(screen.getByText('153.00 ج.م')).toBeTruthy();
    expect(screen.getByText(/يرجى إرسال تجهيز الطلب قبل ٥ دقائق/)).toBeTruthy();
    await press('تم التجهيز');
    await waitFor(async () => expect(await statusOf(id)).toBe('ready'));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'تم التجهيز' })).toBeNull());
  });

  it('"احصل على مساعدة" on an order card opens the chat with the team about that order', async () => {
    const id = await insertOrder('preparing');
    await renderApp(ROUTES, { initialUrl: '/partner/orders' });
    await press('قيد التجهيز');
    const card = await screen.findByLabelText(`طلب رقم #${100000 + id}`);
    await fireEvent.press(within(card).getByRole('button', { name: 'احصل على مساعدة' }));

    expect(await screen.findByText(`عن طلب #${100000 + id}`)).toBeTruthy();
    // The store's own ready messages, not the customer's.
    expect(screen.queryByRole('button', { name: 'فين طلبي؟' })).toBeNull();
    await press('العميل مش بيرد');
    await waitFor(async () => expect(await sql('SELECT text, order_id FROM support_messages')).toEqual([{ text: 'العميل مش بيرد', order_id: id }]));
  });

  it('a ready pickup is handed over with تم الاستلام', async () => {
    const id = await insertOrder('ready', 'pickup');
    await renderApp(ROUTES, { initialUrl: `/partner-order/${id}` });
    expect(await screen.findByText('استلام من المحل')).toBeTruthy();
    expect(screen.queryByText('استلم من المندوب')).toBeNull();
    await press('تم الاستلام');
    await waitFor(async () => expect(await statusOf(id)).toBe('delivered'));
  });

  it('a store delivering itself sends a ready order out and closes it (Phase 13)', async () => {
    await sql("UPDATE stores SET delivered_by = 'store' WHERE id = ?", [store]);
    const id = await insertOrder('ready');
    await renderApp(ROUTES, { initialUrl: `/partner-order/${id}` });
    expect(await screen.findByRole('button', { name: 'خارج للتوصيل' })).toBeTruthy();
    expect(screen.queryByText('استلم من المندوب')).toBeNull();
    await press('خارج للتوصيل');
    await fireEvent.press(await screen.findByRole('button', { name: 'تم التوصيل' }));
    await waitFor(async () => expect(await statusOf(id)).toBe('delivered'));
  });

  it('منتجات (L10, p03): the count, search, category chips and the availability switch', async () => {
    await renderApp(ROUTES, { initialUrl: '/partner/products' });
    expect(await screen.findByText('شاورما فراخ')).toBeTruthy();
    expect(screen.getByText('2 صنف • كله متاح')).toBeTruthy();
    expect(screen.getByText('أي صنف تقفله بيختفي من عند العملاء في نفس اللحظة.')).toBeTruthy();
    expect(screen.getAllByText('متاح')).toHaveLength(2);
    await press('مشروبات');
    await waitFor(() => expect(screen.queryByText('شاورما فراخ')).toBeNull());
    await press('الكل');
    await fireEvent.changeText(screen.getByPlaceholderText('دوّر على صنف'), 'شاورما');
    await waitFor(() => expect(screen.queryByText('كولا')).toBeNull());
    await fireEvent.press(screen.getByRole('switch', { name: 'شاورما فراخ متاح' }));
    await waitFor(async () => expect((await sql<{ active: number }[]>('SELECT active FROM products WHERE id = ?', [shawarma]))[0]!.active).toBe(0));
    expect(await screen.findByText('خلصان النهارده')).toBeTruthy();
    expect(screen.getByText('2 صنف • 1 خلصان')).toBeTruthy();
  });

  it('منتجات of a store with thousands of products opens drawing only the first rows; search finds the last (owner, 2026-12-20)', async () => {
    const grocery = await insertCategory(store, 'بقالة', 2);
    const rows = Array.from({ length: 3000 }, (_, i) => [store, grocery, `صنف ${i + 1}`, 10, i]);
    await sql('INSERT INTO products (store_id, category_id, name, price, sort_order) VALUES ?', [rows]);
    await renderApp(ROUTES, { initialUrl: '/partner/products' });

    expect(await screen.findByText('شاورما فراخ')).toBeTruthy();
    expect(screen.queryByText('صنف 3000')).toBeNull();
    expect(screen.queryAllByRole('switch').length).toBeLessThan(100);
    await fireEvent.changeText(screen.getByPlaceholderText('دوّر على صنف'), 'صنف 3000');
    expect(await screen.findByText('صنف 3000')).toBeTruthy();
  });

  it('منتجات: the pencil changes a price and the calories (D18), live at once (L10 #24)', async () => {
    await renderApp(ROUTES, { initialUrl: '/partner/products' });
    await fireEvent.press(await screen.findByRole('button', { name: 'غيّر سعر شاورما فراخ' }));
    expect(await screen.findByText('سعر شاورما فراخ')).toBeTruthy();
    expect(screen.getByText('السعر الجديد بيظهر للعملاء على طول.')).toBeTruthy();
    const input = screen.getByLabelText('السعر');
    await fireEvent.changeText(input, '');
    expect(screen.getByRole('button', { name: 'احفظ' })).toBeDisabled();
    await fireEvent.changeText(input, '٩٥');
    const calories = screen.getByLabelText('السعرات الحرارية (اختياري)');
    await fireEvent.changeText(calories, '2.5');
    expect(screen.getByRole('button', { name: 'احفظ' })).toBeDisabled();
    await fireEvent.changeText(calories, '٤٥٠');
    await press('احفظ');
    await waitFor(async () => expect(await sql('SELECT price, calories FROM products WHERE id = ?', [shawarma])).toEqual([{ price: '95.00', calories: 450 }]));
    expect(await screen.findByText('95.00 ج.م')).toBeTruthy();
    expect(await sql('SELECT action FROM audit_log')).toEqual([{ action: 'product.price' }]);
  });

  it('حسابي (L10, p05): the store with its stars and area, and how many orders it made', async () => {
    const zone = (await sql<ResultSetHeader>("INSERT INTO zones (name, polygon) VALUES ('الحادقة', '[]')")).insertId;
    await sql('UPDATE stores SET zone_id = ?, rating_sum = 9, rating_count = 2 WHERE id = ?', [zone, store]);
    await insertOrder('delivered');
    await insertOrder('delivered', 'pickup');
    await insertOrder('rejected');
    await renderApp(ROUTES, { initialUrl: '/partner/account' });
    expect(await screen.findByRole('header', { name: 'شاورما الساقية' })).toBeTruthy();
    expect(screen.getByLabelText('تقييم 4.5 من 5، 2 تقييم')).toBeTruthy();
    expect(screen.getByText('الحادقة')).toBeTruthy();
    expect(await screen.findByLabelText('الطلبات اللي اتعملت: 2')).toBeTruthy();
  });

  it('استقبال الطلبات: زحمة asks for the extra minutes; مقفول and مفتوح switch it (L10 #21)', async () => {
    const row = async () => (await sql<{ busy_minutes: number | null; closed_now: number }[]>('SELECT busy_minutes, closed_now FROM stores WHERE id = ?', [store]))[0]!;
    await renderApp(ROUTES, { initialUrl: '/partner/account' });
    expect((await screen.findByRole('radio', { name: 'مفتوح' })).props.accessibilityState).toMatchObject({ checked: true });

    await fireEvent.press(screen.getByRole('radio', { name: 'زحمة' }));
    expect(await screen.findByText('العملاء هيشوفوا وقت التوصيل أطول بالدقايق دي.')).toBeTruthy();
    const minutes = screen.getByLabelText('الدقايق الزيادة');
    await fireEvent.changeText(minutes, '200');
    expect(screen.getByRole('button', { name: 'تمام' })).toBeDisabled();
    await fireEvent.changeText(minutes, '٢٠');
    await press('تمام');
    await waitFor(async () => expect(await row()).toEqual({ busy_minutes: 20, closed_now: 0 }));
    expect(await screen.findByText('زحمة: +20 دقيقة')).toBeTruthy();

    await fireEvent.press(screen.getByRole('radio', { name: 'مقفول' }));
    await waitFor(async () => expect(await row()).toEqual({ busy_minutes: null, closed_now: 1 }));
    await fireEvent.press(screen.getByRole('radio', { name: 'مفتوح' }));
    await waitFor(async () => expect(await row()).toEqual({ busy_minutes: null, closed_now: 0 }));
  });

  it('مواعيد العمل shows the hours and changes them', async () => {
    await renderApp(ROUTES, { initialUrl: '/partner/account' });
    await fireEvent.press(await screen.findByRole('button', { name: /^مواعيد العمل/ }));
    await fireEvent.press(await screen.findByRole('button', { name: /^بيفتح / }));
    await fireEvent(await screen.findByTestId('store-hours-time'), 'onValueChange', {}, new Date(2026, 0, 1, 12, 0));
    await fireEvent.press(screen.getByRole('button', { name: /^بيقفل / }));
    await fireEvent(await screen.findByTestId('store-hours-time'), 'onValueChange', {}, new Date(2026, 0, 1, 2, 0));
    await press('احفظ المواعيد');
    await waitFor(async () =>
      expect((await sql<{ opens_at: string; closes_at: string }[]>('SELECT opens_at, closes_at FROM stores WHERE id = ?', [store]))[0]).toEqual({ opens_at: '12:00:00', closes_at: '02:00:00' }),
    );
  });

  it("التقارير (D4, demo #22): the store's orders, its statement and its top items, by period", async () => {
    const id = await insertOrder('delivered');
    await sql('INSERT INTO order_events (order_id, status) VALUES (?, ?), (?, ?)', [id, 'pending_review', id, 'delivered']);
    // The app's courier carried it: he handed the store its cash.
    await sql('UPDATE orders SET driver_id = ? WHERE id = ?', [await insertUser('driver', '01000000077'), id]);
    await insertOrder('rejected');
    // D5: a penalty on the store today.
    const slow = (await sql<ResultSetHeader>("INSERT INTO regulations (name, kind, audience, amount) VALUES ('تأخير التجهيز', 'penalty', 'store', 30)")).insertId;
    await sql("INSERT INTO reward_records (regulation_id, kind, audience, store_id, amount, reason) VALUES (?, 'penalty', 'store', ?, 30, 'اتأخر في التجهيز')", [slow, store]);
    await renderApp(ROUTES, { initialUrl: '/partner/account' });
    await fireEvent.press(await screen.findByRole('button', { name: /^التقارير/ }));

    expect(await screen.findByText('2 طلب اتعمل')).toBeTruthy();
    expect(screen.getByLabelText('اتسلمت: 1')).toBeTruthy();
    expect(screen.getByLabelText('اترفضت: 1')).toBeTruthy();
    expect(screen.getByLabelText('المبيعات: 170.00 ج.م')).toBeTruthy();
    expect(screen.getByLabelText('حق التطبيق: 17.00 ج.م')).toBeTruthy();
    expect(screen.getByLabelText('صافي المتجر: 153.00 ج.م')).toBeTruthy();
    expect(screen.getByLabelText('استلمته من المناديب: 153.00 ج.م')).toBeTruthy();
    expect(screen.getByLabelText('المكافآت: 0.00 ج.م')).toBeTruthy();
    expect(screen.getByLabelText('المخالفات: 30.00 ج.م')).toBeTruthy();
    expect(screen.getByLabelText('الصافي بعد المكافآت والمخالفات: 123.00 ج.م')).toBeTruthy();
    expect(screen.getByLabelText('مخالفة: تأخير التجهيز، اتأخر في التجهيز، - 30.00 ج.م')).toBeTruthy();
    expect(screen.getByLabelText('شاورما فراخ: 2، 170.00 ج.م')).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'آخر 30 يوم' }).props.accessibilityState).toMatchObject({ selected: true });

    // Yesterday held none of them.
    await fireEvent.press(screen.getByRole('tab', { name: 'أمس' }));
    expect(await screen.findByText('0 طلب اتعمل')).toBeTruthy();
    expect(screen.getByText('مفيش طلبات اتسلمت في الفترة دي')).toBeTruthy();
  });

  it('آراء العملاء: the reviews with words and the admin reply, read only (L10 #23; only the admin replies)', async () => {
    const id = await insertOrder('delivered');
    await sql("INSERT INTO ratings (order_id, customer_id, store_id, stars, tags, text, reply) VALUES (?, ?, ?, 4, '[]', 'حلوة بس البطاطس ساقعة', 'آسفين، هنعوضك')", [id, customer, store]);
    await renderApp(ROUTES, { initialUrl: '/partner/account' });
    await fireEvent.press(await screen.findByRole('button', { name: /^آراء العملاء/ }));
    expect(await screen.findByText('حلوة بس البطاطس ساقعة')).toBeTruthy();
    expect(screen.getByText('منى')).toBeTruthy();
    expect(screen.getByText('رد وصّل')).toBeTruthy();
    expect(screen.getByText('آسفين، هنعوضك')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'رد على التقييم' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'عدّل الرد' })).toBeNull();
  });

  it('a pharmacy request shows its text, and قبول waits for the price, which fixes the bill (§8.11)', async () => {
    const res = await sql<ResultSetHeader>(
      `INSERT INTO orders (customer_id, store_id, request_id, status, mode, address_text, phone, note, items_total, delivery_fee, total,
         payout_option, app_percent, app_share, store_gets, store_from_driver, request_kind, request_text)
       VALUES (?, ?, UUID(), 'pending_review', 'delivery', 'شارع 2', '01554459196', '', 0, 30, 30, 'app_share', 10, 0, 0, 0, 'prescription', 'علبة بنادول')`,
      [customer, store],
    );
    await renderApp(ROUTES, { initialUrl: '/partner' });
    expect(await screen.findByText(`طلب رقم # ${100000 + res.insertId}`)).toBeTruthy();
    expect(screen.getByText('روشتة طبية')).toBeTruthy();
    expect(screen.getByText('علبة بنادول')).toBeTruthy();
    expect(screen.queryByText('المنتجات 0')).toBeNull();
    expect(screen.getByRole('button', { name: 'قبول' })).toBeDisabled();
    await fireEvent.changeText(screen.getByLabelText('سعر الطلب'), 'abc');
    expect(screen.getByRole('button', { name: 'قبول' })).toBeDisabled();
    await fireEvent.changeText(screen.getByLabelText('سعر الطلب'), '١٢٠');
    // A prescription is priced only after the pharmacy confirms it checked it (S8 f).
    expect(screen.getByRole('button', { name: 'قبول' })).toBeDisabled();
    await fireEvent.press(screen.getByRole('checkbox', { name: 'راجعت الروشتة: سليمة وتخص الأدوية اللي بسعّرها' }));
    await press('قبول');
    // Priced, it waits for the customer's OK (L7 #19).
    await waitFor(async () => expect(await statusOf(res.insertId)).toBe('awaiting_approval'));
    const [row] = await sql<Record<string, string>[]>('SELECT items_total, total, store_from_driver FROM orders WHERE id = ?', [res.insertId]);
    expect(row).toMatchObject({ items_total: '120.00', total: '150.00', store_from_driver: '108.00' });
  });

  it('a priced request waits for the customer; the pharmacy may still reject it (L7 #19)', async () => {
    const res = await sql<ResultSetHeader>(
      `INSERT INTO orders (customer_id, store_id, request_id, status, mode, address_text, phone, note, items_total, delivery_fee, total,
         payout_option, app_percent, app_share, store_gets, store_from_driver, request_kind, request_text, priced_at)
       VALUES (?, ?, UUID(), 'awaiting_approval', 'delivery', 'شارع 2', '01554459196', '', 120, 30, 150, 'app_share', 10, 12, 108, 108, 'prescription', 'علبة بنادول', UTC_TIMESTAMP())`,
      [customer, store],
    );
    await renderApp(ROUTES, { initialUrl: `/partner-order/${res.insertId}` });
    expect(await screen.findByText('مستني موافقة العميل على السعر (30 دقيقة)')).toBeTruthy();
    expect(screen.getByText('بانتظار موافقة العميل')).toBeTruthy();
    await press('رفض');
    await fireEvent.press(await screen.findByRole('radio', { name: 'صنف أو أكتر مش متاح' }));
    await press('رفض الطلب');
    await waitFor(async () => expect(await statusOf(res.insertId)).toBe('rejected'));
    const [why] = await sql<Record<string, string>[]>('SELECT cancel_reason FROM orders WHERE id = ?', [res.insertId]);
    expect(why).toEqual({ cancel_reason: 'item_unavailable' });
  });
});
