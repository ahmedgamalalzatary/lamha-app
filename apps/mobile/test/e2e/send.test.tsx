import AsyncStorage from '@react-native-async-storage/async-storage';
import { type QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { fireEvent, screen, waitFor } from 'expo-router/testing-library';
import type { ResultSetHeader } from 'mysql2/promise';
import { ToastHost, toast } from '@/components/Toast';
import { session } from '@/core/auth/session';
import { resetChosenAddresses } from '@/features/addresses/hooks/chosen-address';
import { CustomerOrderScreen } from '@/features/orders/screens/CustomerOrderScreen';
import { SendScreen } from '@/features/send/screens/SendScreen';
import { insertStore } from '../utils/catalog';
import { insertUser, resetDb, signInAs, sql } from '../utils/db';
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
const ROUTES = { _layout: Root, send: SendScreen, 'order/[id]': CustomerOrderScreen };

const zone = async (name: string) => (await sql<ResultSetHeader>('INSERT INTO zones (name, polygon) VALUES (?, ?)', [name, '[]'])).insertId;
const press = (name: string | RegExp) => fireEvent.press(screen.getByRole('button', { name }));
let hadaqa: number;
let masalla: number;
let courier: number;

beforeEach(async () => {
  client = testQueryClient();
  await AsyncStorage.clear();
  await session.signOutLocally();
  resetChosenAddresses();
  toast.clear();
  await resetDb();
  const customer = await insertUser('customer', '01554459196');
  hadaqa = await zone('الحادقة');
  masalla = await zone('المسلة');
  await sql(
    `INSERT INTO addresses (user_id, zone_id, type, building, apartment, street, landmark, phone, lat, lng, is_default)
     VALUES (?, ?, 'apartment', 'عمارة 12', 'شقة 5', 'شارع الجيش', 'جنب البنك', '01554459196', 29.3205, 30.8364, true)`,
    [customer, masalla],
  );
  courier = await insertStore('اطلب دليفري', 'courier');
  await sql('INSERT INTO send_prices (zone_a, zone_b, price) VALUES (?, ?, 35), (?, ?, 20)', [hadaqa, masalla, hadaqa, hadaqa]);
  await session.signIn(await signInAs('01554459196'));
});

afterEach(async () => {
  await waitFor(() => expect(client.isFetching() + client.isMutating()).toBe(0));
});

describe('ابعت أي حاجة (L7 #18; real API)', () => {
  it('drops off at the chosen address, prices the pair plus the size, and sends it once both places are written', async () => {
    await renderApp(ROUTES, { initialUrl: '/send' });
    expect(await screen.findByRole('header', { name: 'ابعت أي حاجة' })).toBeTruthy();
    expect(screen.getByText('طيار يستلم من مكان ويسلم في مكان')).toBeTruthy();
    // The drop-off starts at the chosen address; the pickup at the first zone.
    expect(await screen.findByRole('button', { name: 'منطقة هيسلم في: المسلة' })).toBeTruthy();
    expect(screen.getByLabelText('تفاصيل هيسلم في').props.value).toBe('شارع الجيش، عمارة 12، شقة 5، جنب البنك');
    expect(screen.getByRole('button', { name: 'منطقة هيستلم من: الحادقة' })).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'مستندات' }).props.accessibilityState).toMatchObject({ checked: true });
    expect(screen.getByRole('radio', { name: 'صغير' }).props.accessibilityState).toMatchObject({ checked: true });

    expect(screen.getByText('سعر المشوار')).toBeTruthy();
    expect(screen.getByText('الحادقة ← المسلة')).toBeTruthy();
    // The pair's price, and the total (a small parcel adds nothing).
    expect(screen.getAllByText('35.00 ج.م')).toHaveLength(2);
    expect(screen.getByText('حجم صغير')).toBeTruthy();
    expect(screen.getByText('بتدفع كاش للطيار وقت ما يستلم')).toBeTruthy();
    expect(screen.getByText('اكتب تفاصيل العنوانين عشان الطيار يلاقيهم')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'اطلب طيار • 35.00 ج.م' }).props.accessibilityState).toMatchObject({ disabled: true });

    await fireEvent.press(screen.getByRole('radio', { name: 'مفاتيح' }));
    await fireEvent.press(screen.getByRole('radio', { name: 'كبير' }));
    expect(screen.getByText('حجم كبير')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('تفاصيل هيستلم من'), 'محل الخياطة، شارع الحرية');
    expect(screen.queryByText('اكتب تفاصيل العنوانين عشان الطيار يلاقيهم')).toBeNull();
    await press('اطلب طيار • 60.00 ج.م');

    expect(await screen.findByText('طلبك اتبعت للطيارين')).toBeTruthy();
    await waitFor(() => expect(screen).toHavePathname(expect.stringMatching(/^\/order\/\d+$/)));
    const [order] = await sql<Record<string, unknown>[]>('SELECT store_id, status, total, send_what, send_size, send_from_zone, send_from_text, send_to_zone, send_to_text FROM orders');
    expect(order).toEqual({
      store_id: courier,
      status: 'ready',
      total: '60.00',
      send_what: 'keys',
      send_size: 'large',
      send_from_zone: 'الحادقة',
      send_from_text: 'محل الخياطة، شارع الحرية',
      send_to_zone: 'المسلة',
      send_to_text: 'شارع الجيش، عمارة 12، شقة 5، جنب البنك',
    });
    // The order page shows the places, the item and the cash at pickup.
    expect(await screen.findByText('هيستلم من')).toBeTruthy();
    expect(screen.getByText('الحادقة، محل الخياطة، شارع الحرية')).toBeTruthy();
    expect(screen.getByText('المسلة، شارع الجيش، عمارة 12، شقة 5، جنب البنك')).toBeTruthy();
    expect(screen.getByText('مفاتيح • كبير')).toBeTruthy();
    expect(screen.getByText('كاش للطيار عند الاستلام')).toBeTruthy();
  });

  it('a pair without a price cannot be sent; picking another zone prices it again', async () => {
    await renderApp(ROUTES, { initialUrl: '/send' });
    await fireEvent.press(await screen.findByRole('button', { name: 'منطقة هيستلم من: الحادقة' }));
    await fireEvent.press(await screen.findByRole('radio', { name: 'المسلة' }));
    expect(await screen.findByText('المشوار ده مش متاح بين المنطقتين دول')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'اطلب طيار' }).props.accessibilityState).toMatchObject({ disabled: true });

    await press('منطقة هيسلم في: المسلة');
    await fireEvent.press(await screen.findByRole('radio', { name: 'الحادقة' }));
    expect(await screen.findByText('المسلة ← الحادقة')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'اطلب طيار • 35.00 ج.م' })).toBeTruthy();
  });

  it('says so while the service is closed', async () => {
    await sql('UPDATE stores SET closed_now = true WHERE id = ?', [courier]);
    await renderApp(ROUTES, { initialUrl: '/send' });
    expect(await screen.findByText('ابعت أي حاجة مش متاح دلوقتي، جرب بعد شوية')).toBeTruthy();
    expect(screen.getByRole('button', { name: /^اطلب طيار/ }).props.accessibilityState).toMatchObject({ disabled: true });
  });
});
