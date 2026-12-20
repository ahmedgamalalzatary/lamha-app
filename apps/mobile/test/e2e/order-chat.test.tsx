import AsyncStorage from '@react-native-async-storage/async-storage';
import { type QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { fireEvent, screen, waitFor, within } from 'expo-router/testing-library';
import * as ImagePicker from 'expo-image-picker';
import type { ResultSetHeader } from 'mysql2/promise';
import { ToastHost, toast } from '@/components/Toast';
import { session } from '@/core/auth/session';
import { DriverOrderScreen } from '@/features/driver/screens/DriverOrderScreen';
import { OrderChatScreen } from '@/features/order-chat/screens/OrderChatScreen';
import { CustomerOrderScreen } from '@/features/orders/screens/CustomerOrderScreen';
import { supportApi } from '@/features/support/api/support';
import { insertProduct, insertStore } from '../utils/catalog';
import { insertUser, resetDb, signInAs, sql } from '../utils/db';
import { API_URL } from '../utils/env';
import { renderApp, testQueryClient } from '../utils/render';

let client: QueryClient;
function Root() {
  return (
    <QueryClientProvider client={client}>
      <Stack screenOptions={{ headerShown: false }} />
      <ToastHost />
    </QueryClientProvider>
  );
}
const routes = (side: 'customer' | 'driver') => ({
  _layout: Root,
  'order/[id]': CustomerOrderScreen,
  'driver-order/[id]': DriverOrderScreen,
  'order-chat/[id]': () => <OrderChatScreen side={side} />,
});

const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));
let customer: number;
let driver: number;
let store: number;

/** Calls the real API as this phone's account. */
async function apiAs(phone: string, path: string, method = 'GET', body?: unknown): Promise<unknown> {
  const { accessToken } = await signInAs(phone);
  const res = await fetch(`${API_URL}${path}`, {
    method,
    headers: { authorization: `Bearer ${accessToken}`, ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status}`);
  return res.status === 204 ? null : res.json();
}

async function insertOrder(status = 'out_for_delivery'): Promise<number> {
  const res = await sql<ResultSetHeader>(
    `INSERT INTO orders (customer_id, store_id, driver_id, request_id, status, mode, address_text, note, items_total, delivery_fee, total, payout_option, app_percent, app_share, store_gets, store_from_driver)
     VALUES (?, ?, ?, UUID(), ?, 'delivery', 'شارع 2', '', 170, 30, 200, 'app_share', 10, 17, 153, 153)`,
    [customer, store, driver, status],
  );
  return res.insertId;
}

beforeEach(async () => {
  client = testQueryClient();
  await AsyncStorage.clear();
  await session.signOutLocally();
  toast.clear();
  await resetDb();
  customer = await insertUser('customer', '01554459196', { firstName: 'منى', lastName: 'السيد' });
  driver = await insertUser('driver', '01000000003', { firstName: 'كريم', lastName: 'حسن' });
  store = await insertStore('بطاطس & دوريتوس');
  await insertProduct(store, 'شاورما فراخ', 85);
});

afterEach(async () => {
  await waitFor(() => expect(client.isFetching() + client.isMutating()).toBe(0));
  jest.restoreAllMocks();
});

describe('محادثة المندوب والعميل in the app (B3; real API)', () => {
  it("the customer sees the driver's unread message on the order, opens the chat (read) and answers", async () => {
    const id = await insertOrder();
    await apiAs('01000000003', `/driver/orders/${id}/chat`, 'POST', { text: '', quick: 'downstairs' });
    await session.signIn(await signInAs('01554459196'));
    await renderApp(routes('customer'), { initialUrl: `/order/${id}` });

    await fireEvent.press(await screen.findByRole('button', { name: 'كلم المندوب، 1 رسالة جديدة' }));
    // A ready message reads in the viewer's language.
    expect(within(await screen.findByTestId(/^message-/)).getByText('أنا تحت البيت')).toBeTruthy();
    await waitFor(async () => expect(((await apiAs('01554459196', `/me/orders/${id}/chat`)) as { unread: number }).unread).toBe(0));
    // The customer has no ready messages of his own.
    expect(screen.queryByRole('button', { name: 'أنا عند المطعم' })).toBeNull();

    await fireEvent.changeText(screen.getByLabelText('اكتب رسالة'), 'الدور التالت');
    await press('ابعت');
    await waitFor(async () => expect(await sql('SELECT sender, text, quick FROM order_messages ORDER BY id')).toEqual([
      { sender: 'driver', text: '', quick: 'downstairs' },
      { sender: 'customer', text: 'الدور التالت', quick: null },
    ]));
    expect(await screen.findByText('الدور التالت')).toBeTruthy();
  });

  it('the driver opens the chat from his order, sends a ready message as its key and a photo', async () => {
    const id = await insertOrder();
    await session.signIn(await signInAs('01000000003'));
    await renderApp(routes('driver'), { initialUrl: `/driver-order/${id}` });
    await fireEvent.press(await screen.findByRole('button', { name: 'محادثة العميل' }));
    expect(await screen.findByText('لسه مفيش رسائل')).toBeTruthy();

    await press('أنا عند المطعم');
    await waitFor(async () => expect(await sql('SELECT sender, text, quick FROM order_messages')).toEqual([{ sender: 'driver', text: '', quick: 'at_store' }]));

    jest.spyOn(ImagePicker, 'requestMediaLibraryPermissionsAsync').mockResolvedValue({ granted: true } as ImagePicker.MediaLibraryPermissionResponse);
    jest
      .spyOn(ImagePicker, 'launchImageLibraryAsync')
      .mockResolvedValue({ canceled: false, assets: [{ uri: 'file:///door.png', base64: 'iVBORw0KGgo=', width: 1, height: 1 }] } as ImagePicker.ImagePickerResult);
    // The photo's bytes only send from a phone (photoForm); the message itself goes to the real API.
    jest.spyOn(supportApi, 'upload').mockResolvedValue({ url: '/uploads/requests/0b6f7f2e-1c1d-4c55-9a31-2b8f0d9c7e11.jpg' });
    await press('ضيف صورة');
    expect(await screen.findByRole('button', { name: 'شيل الصورة' })).toBeTruthy();
    await press('ابعت');
    await waitFor(async () =>
      expect(await sql("SELECT photos FROM order_messages WHERE quick IS NULL")).toEqual([{ photos: ['/uploads/requests/0b6f7f2e-1c1d-4c55-9a31-2b8f0d9c7e11.jpg'] }]),
    );
  });

  it('once the order is over the chat is read-only', async () => {
    const id = await insertOrder();
    await apiAs('01554459196', `/me/orders/${id}/chat`, 'POST', { text: 'شكراً' });
    await sql("UPDATE orders SET status = 'delivered' WHERE id = ?", [id]);
    await session.signIn(await signInAs('01554459196'));
    await renderApp(routes('customer'), { initialUrl: `/order-chat/${id}` });
    expect(await screen.findByText('الطلب خلص، المحادثة للقراية بس.')).toBeTruthy();
    expect(screen.getByText('شكراً')).toBeTruthy();
    expect(screen.queryByLabelText('اكتب رسالة')).toBeNull();
  });
});
