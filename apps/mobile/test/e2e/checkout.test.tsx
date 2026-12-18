import AsyncStorage from '@react-native-async-storage/async-storage';
import { type QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { deliverySlots, slotLabel } from '@tawsela/shared';
import { Stack } from 'expo-router';
import { fireEvent, screen, waitFor, within } from 'expo-router/testing-library';
import type { ResultSetHeader } from 'mysql2/promise';
import { ToastHost, toast } from '@/components/Toast';
import { session } from '@/core/auth/session';
import { resetChosenAddresses } from '@/features/addresses/hooks/chosen-address';
import { MapPickerScreen } from '@/features/addresses/screens/MapPickerScreen';
import { cartApi } from '@/features/cart/api/cart';
import { CartScreen } from '@/features/cart/screens/CartScreen';
import { CheckoutScreen } from '@/features/checkout/screens/CheckoutScreen';
import { OrdersScreen } from '@/features/checkout/screens/OrdersScreen';
import { insertProduct, insertStore } from '../utils/catalog';
import { insertUser, resetDb, signInAs, sql } from '../utils/db';
import { renderApp, testQueryClient } from '../utils/render';

// The native map has no native side under Jest. The stand-in has one test button for a finger
// panning the map away, out of every delivery zone.
type MockRegion = { latitude: number; longitude: number; latitudeDelta: number; longitudeDelta: number };
jest.mock('react-native-maps', () => {
  const { forwardRef, useImperativeHandle } = jest.requireActual<typeof import('react')>('react');
  const { Pressable, Text, View } = jest.requireActual<typeof import('react-native')>('react-native');
  const MapView = forwardRef(({ onRegionChangeComplete }: { onRegionChangeComplete?: (r: MockRegion, d?: { isGesture: boolean }) => void }, ref) => {
    useImperativeHandle(ref, () => ({ animateToRegion: (r: MockRegion) => onRegionChangeComplete?.(r) }));
    return (
      <View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="test: pan to Alexandria"
          onPress={() => onRegionChangeComplete?.({ latitude: 31.2, longitude: 29.9, latitudeDelta: 0.002, longitudeDelta: 0.002 }, { isGesture: true })}
        >
          <Text>pan</Text>
        </Pressable>
      </View>
    );
  });
  return { __esModule: true, default: MapView, Marker: () => null, PROVIDER_GOOGLE: 'google' };
});
jest.mock('expo-location', () => ({
  getForegroundPermissionsAsync: async () => ({ granted: false, canAskAgain: true }),
  requestForegroundPermissionsAsync: async () => ({ granted: false, canAskAgain: true }),
  hasServicesEnabledAsync: async () => true,
  getCurrentPositionAsync: async () => ({ coords: { latitude: 29.3205, longitude: 30.8364 } }),
  reverseGeocodeAsync: async () => [{ district: 'Qesm Al Fayoum' }],
}));
jest.mock('@/features/addresses/map-available', () => ({ ...jest.requireActual('@/features/addresses/map-available'), mapAvailable: () => true, mapProvider: () => 'google' }));

let client: QueryClient;
function Root() {
  return (
    <QueryClientProvider client={client}>
      <Stack screenOptions={{ headerShown: false }} />
      <ToastHost />
    </QueryClientProvider>
  );
}
const ROUTES = {
  _layout: Root,
  'cart/[storeId]': CartScreen,
  'customer/orders': OrdersScreen,
  checkout: CheckoutScreen,
  'address/map': MapPickerScreen,
};

const FAYOUM = '[{"lat":29.25,"lng":30.78},{"lat":29.36,"lng":30.78},{"lat":29.36,"lng":30.9},{"lat":29.25,"lng":30.9}]';
const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));
/** "أكّد الطلب • <amount>" at the bottom. */
const placeOrder = () => fireEvent.press(screen.getByRole('button', { name: /^أكّد الطلب/ }));
let store: number;
let shawarma: number;

/** Cairo's minute of the day, as the server counts slots. */
const cairoMinute = () => {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
  const part = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return part('hour') * 60 + part('minute');
};

beforeEach(async () => {
  client = testQueryClient();
  await AsyncStorage.clear();
  await session.signOutLocally();
  resetChosenAddresses();
  toast.clear();
  await resetDb();
  const customer = await insertUser('customer', '01554459196');
  const zone = (await sql<ResultSetHeader>("INSERT INTO zones (name, polygon) VALUES ('الفيوم', ?)", [FAYOUM])).insertId;
  await sql(
    `INSERT INTO addresses (user_id, zone_id, type, building, apartment, street, landmark, phone, lat, lng, is_default)
     VALUES (?, ?, 'apartment', 'مبنى 2', 'شقه 2', 'شارع 2', 'temp', '01554459196', 29.3205, 30.8364, true)`,
    [customer, zone],
  );
  // 2.8 km from the address: 20 for the first 2 km and 10 for the started third (§8.7).
  store = await insertStore('شاورما الساقية', 'restaurant', { pickupAllowed: true });
  await sql('UPDATE stores SET zone_id = ?, lat = 29.3, lng = 30.82 WHERE id = ?', [zone, store]);
  shawarma = await insertProduct(store, 'شاورما فراخ', 85);
  await session.signIn(await signInAs('01554459196'));
  await cartApi.add({ productId: shawarma, quantity: 2, optionIds: [], removedIngredientIds: [] });
});

afterEach(async () => {
  await waitFor(() => expect(client.isFetching() + client.isMutating()).toBe(0));
});

async function openCheckout() {
  await renderApp(ROUTES, { initialUrl: `/cart/${store}` });
  await screen.findByRole('button', { name: 'زيادة كمية شاورما فراخ' });
  await press('كمّل للدفع');
  expect(await screen.findByText('أكّد طلبك')).toBeTruthy();
}

describe('checkout (contract §8.7; real API)', () => {
  it('shows the bill with the distance fee, confirms the spot on the map and places the order', async () => {
    await openCheckout();
    expect(screen.getByText('temp')).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'دلوقتي، يوصل خلال 25 دقيقة' }).props.accessibilityState).toMatchObject({ checked: true });
    expect(screen.getByRole('radio', { name: 'كاش عند الاستلام' })).toBeTruthy();
    // An empty wallet cannot be switched on; no top-up (excluded), no coupon yet (Phase 20), and
    // no service fee (owner, 2026-11-25).
    expect(await screen.findByText('لا يوجد رصيد متاح')).toBeTruthy();
    expect(screen.getByRole('switch', { name: 'رصيد المحفظة' }).props.accessibilityState).toMatchObject({ disabled: true });
    expect(screen.queryByText('شحن المحفظة')).toBeNull();
    expect(screen.queryByText('رسوم الخدمة')).toBeNull();
    expect(await screen.findByText('30.00 ج.م')).toBeTruthy();
    expect(screen.getByText('170.00 ج.م')).toBeTruthy();

    await placeOrder();
    // The map opens on the address's spot, close enough to confirm.
    expect(await screen.findByText('موقع التوصيل')).toBeTruthy();
    await press('تأكيد الموقع');

    expect(await screen.findByText('طلبك اتبعت للمحل')).toBeTruthy();
    const [order] = await sql<{ id: number; total: string; delivery_fee: string; lat: string; scheduled_for: Date | null }[]>(
      'SELECT id, total, delivery_fee, lat, scheduled_for FROM orders',
    );
    expect(order).toMatchObject({ total: '200.00', delivery_fee: '30.00', lat: '29.320500', scheduled_for: null });
    const card = await screen.findByLabelText(`طلب رقم #${100000 + order!.id}`);
    expect(within(card).getByText('قيد المراجعة')).toBeTruthy();
    expect(within(card).getByText('200.00 ج.م')).toBeTruthy();
    expect((await cartApi.get(store)).cart).toBeNull();
  });

  it('a spot moved out of the store\'s zone is refused and nothing is ordered', async () => {
    await openCheckout();
    await screen.findByText('30.00 ج.م');
    await placeOrder();
    await screen.findByText('موقع التوصيل');
    await press('test: pan to Alexandria');
    await press('تأكيد الموقع');
    expect(await screen.findByText('التوصيل غير متاح لهذا الموقع من هذا المتجر')).toBeTruthy();
    expect(await sql<unknown[]>('SELECT id FROM orders')).toHaveLength(0);
  });

  it('a fee changed by the admin meanwhile shows the new bill first, then the next tap places it', async () => {
    await openCheckout();
    await screen.findByText('30.00 ج.م');
    await sql('INSERT INTO delivery_settings (id, base_fee) VALUES (1, 25) ON DUPLICATE KEY UPDATE base_fee = 25');
    await placeOrder();
    await screen.findByText('موقع التوصيل');
    await press('تأكيد الموقع');
    expect(await screen.findByText('الحساب اتغير، راجعه وبعدين اضغط أكّد الطلب')).toBeTruthy();
    expect(await screen.findByText('35.00 ج.م')).toBeTruthy();
    expect(await sql<unknown[]>('SELECT id FROM orders')).toHaveLength(0);

    // The spot is confirmed already: this tap places the order.
    await placeOrder();
    expect(await screen.findByText('طلبك اتبعت للمحل')).toBeTruthy();
    expect(await sql<{ total: string }[]>('SELECT total FROM orders')).toEqual([{ total: '205.00' }]);
  });

  it('"رصيد المحفظة" pays what the wallet holds; the rest is cash [Owner, 2026-11-26]', async () => {
    const [{ id: me }] = await sql<{ id: number }[]>("SELECT id FROM users WHERE phone = '01554459196'");
    await sql('UPDATE users SET wallet_balance = 50 WHERE id = ?', [me]);
    const { cart } = await cartApi.get(store);
    await cartApi.edit({ cartId: cart!.id, mode: 'pickup' });
    await openCheckout();
    expect(await screen.findByText('المتاح 50.00 ج.م')).toBeTruthy();
    const wallet = screen.getByRole('switch', { name: 'رصيد المحفظة' });
    expect(wallet.props.value).toBe(false);
    expect(screen.queryByText('المدفوع من المحفظة')).toBeNull();

    await fireEvent(wallet, 'valueChange', true);
    expect(await screen.findByText('المدفوع من المحفظة')).toBeTruthy();
    expect(screen.getByText('-50.00 ج.م')).toBeTruthy();
    // The total and "أكّد الطلب • 120.00 ج.م": what is left to pay in cash.
    expect(screen.getAllByText('120.00 ج.م')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'أكّد الطلب • 120.00 ج.م' })).toBeTruthy();

    await placeOrder();
    expect(await screen.findByText('طلبك اتبعت للمحل')).toBeTruthy();
    expect(await sql('SELECT total, wallet_paid FROM orders')).toEqual([{ total: '170.00', wallet_paid: '50.00' }]);
    expect(await sql('SELECT wallet_balance FROM users WHERE id = ?', [me])).toEqual([{ wallet_balance: '0.00' }]);
  });

  it('"نقاطي" cannot be switched on below the minimum', async () => {
    await sql("UPDATE users SET points_balance = 99 WHERE phone = '01554459196'");
    await openCheckout();
    expect(await screen.findByText('باقي 1 نقطة للاستبدال')).toBeTruthy();
    expect(screen.getByRole('switch', { name: 'نقاطي' }).props.accessibilityState).toMatchObject({ disabled: true });
  });

  it('"نقاطي" pays after the wallet, up to what is due [Owner, 2026-11-26: wallet first]', async () => {
    const [{ id: me }] = await sql<{ id: number }[]>("SELECT id FROM users WHERE phone = '01554459196'");
    await sql('UPDATE users SET wallet_balance = 50, points_balance = 1000 WHERE id = ?', [me]);
    const { cart } = await cartApi.get(store);
    await cartApi.edit({ cartId: cart!.id, mode: 'pickup' });
    await openCheckout();

    // 1000 points pay 100; with the wallet's 50 first, 120 is due and all 1000 go.
    expect(await screen.findByText('1000 نقطة = 100.00 ج.م')).toBeTruthy();
    await fireEvent(screen.getByRole('switch', { name: 'رصيد المحفظة' }), 'valueChange', true);
    await fireEvent(screen.getByRole('switch', { name: 'نقاطي' }), 'valueChange', true);
    expect(await screen.findByText('المدفوع بالنقاط')).toBeTruthy();
    expect(screen.getByText('-100.00 ج.م')).toBeTruthy();
    expect(screen.getAllByText('20.00 ج.م')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'أكّد الطلب • 20.00 ج.م' })).toBeTruthy();

    await placeOrder();
    expect(await screen.findByText('طلبك اتبعت للمحل')).toBeTruthy();
    expect(await sql('SELECT wallet_paid, points_spent, points_paid FROM orders')).toEqual([{ wallet_paid: '50.00', points_spent: 1000, points_paid: '100.00' }]);
    expect(await sql('SELECT wallet_balance, points_balance FROM users WHERE id = ?', [me])).toEqual([{ wallet_balance: '0.00', points_balance: 0 }]);
  });

  it('a pickup has no address or fee, and can be for a later time today', async () => {
    const { cart } = await cartApi.get(store);
    await cartApi.edit({ cartId: cart!.id, mode: 'pickup' });
    await openCheckout();
    expect(await screen.findByText('الاستلام من شاورما الساقية')).toBeTruthy();
    // The bill loads apart from the heading: wait for it.
    expect(await screen.findByText('هتستلم بنفسك من المحل')).toBeTruthy();
    // No tip on a pickup (L3 #8).
    expect(screen.queryByText('إكرامية للطيار')).toBeNull();
    // The items total and the total; the button reads "أكّد الطلب • 170.00 ج.م".
    expect(await screen.findAllByText('170.00 ج.م')).toHaveLength(2);

    await fireEvent.press(screen.getByRole('radio', { name: 'جدول لوقت تاني' }));
    expect(await screen.findByText('عايزه امتى؟')).toBeTruthy();
    const slots = deliverySlots(cairoMinute(), { opensAt: '00:00', closesAt: '00:00', closedNow: false });
    if (slots.length === 0) {
      // Too close to midnight for a later slot today.
      expect(screen.getByText('مفيش مواعيد تانية النهارده')).toBeTruthy();
      return;
    }
    expect(screen.getByRole('button', { name: 'تمام' }).props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.press(await screen.findByRole('radio', { name: slotLabel(slots[0]!) }));
    await press('تمام');
    expect(await screen.findByRole('radio', { name: `مجدول ${slotLabel(slots[0]!)}` })).toBeTruthy();

    // No map for a pickup: the order goes at once.
    await placeOrder();
    expect(await screen.findByText('طلبك اتبعت للمحل')).toBeTruthy();
    const [order] = await sql<{ mode: string; delivery_fee: string; scheduled_for: Date | null }[]>('SELECT mode, delivery_fee, scheduled_for FROM orders');
    expect(order).toMatchObject({ mode: 'pickup', delivery_fee: '0.00' });
    expect(order!.scheduled_for).not.toBeNull();
  });

  it('"وفر على طلبك" asks for a code first, says when one cannot be used, and takes a good one off the total', async () => {
    await sql(
      "INSERT INTO coupons (code, code_key, title, store_id, kind, value, min_order, per_customer, paid_by, active) VALUES ('Black Friday', 'black friday', 'Black Friday', ?, 'amount', 6, 150, 1, 'app', true)",
      [store],
    );
    const { cart } = await cartApi.get(store);
    await cartApi.edit({ cartId: cart!.id, mode: 'pickup' });
    await openCheckout();
    expect(await screen.findAllByText('170.00 ج.م')).toHaveLength(2);

    await press('طبّق');
    expect(await screen.findByText('اكتب الكود الأول')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('عندك كود خصم؟'), 'NOPE');
    await press('طبّق');
    expect(await screen.findByText('الكود الذى أدخلته غير صحيح')).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText('عندك كود خصم؟'), 'black friday');
    await press('طبّق');
    expect(await screen.findByText('خصم الكود')).toBeTruthy();
    expect(screen.getByText('-6.00 ج.م')).toBeTruthy();
    expect(screen.getByText('black friday اتطبق')).toBeTruthy();
    expect(screen.getAllByText('164.00 ج.م')).toHaveLength(1);

    await placeOrder();
    expect(await screen.findByText('طلبك اتبعت للمحل')).toBeTruthy();
    expect(await sql('SELECT total, coupon_code, coupon_discount FROM orders')).toEqual([{ total: '164.00', coupon_code: 'Black Friday', coupon_discount: '6.00' }]);
  });

  it('a code for listed customers only says it is not for this account (D12)', async () => {
    await sql(
      "INSERT INTO coupons (code, code_key, title, kind, value, min_order, per_customer, paid_by, active, audience) VALUES ('VIP', 'vip', 'VIP', 'amount', 6, 0, 1, 'app', true, 'listed')",
    );
    const { cart } = await cartApi.get(store);
    await cartApi.edit({ cartId: cart!.id, mode: 'pickup' });
    await openCheckout();
    await screen.findAllByText('170.00 ج.م');
    await fireEvent.changeText(screen.getByLabelText('عندك كود خصم؟'), 'VIP');
    await press('طبّق');
    expect(await screen.findByText('هذا الكوبون غير متاح لحسابك')).toBeTruthy();
  });

  it('a free delivery strikes the usual fee through and shows "مجاني"', async () => {
    await sql('UPDATE stores SET free_delivery_from = 0 WHERE id = ?', [store]);
    await openCheckout();
    expect(await screen.findByText('30.00 ج.م')).toBeTruthy();
    expect(screen.getByText('مجاني')).toBeTruthy();
    expect(screen.getAllByText('170.00 ج.م')).toHaveLength(2);
  });
});

describe('the rider tip (L3 #8)', () => {
  it('takes a button or any amount; it adds to the cash, not the total', async () => {
    await openCheckout();
    await screen.findByText('30.00 ج.م');
    expect(screen.getByText('إكرامية للطيار')).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'لأ شكراً' }).props.accessibilityState).toMatchObject({ checked: true });
    expect(screen.getByRole('button', { name: 'أكّد الطلب • 200.00 ج.م' })).toBeTruthy();

    await fireEvent.press(screen.getByRole('radio', { name: '10.00 ج.م' }));
    expect(screen.getByText('إكرامية الطيار')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'أكّد الطلب • 210.00 ج.م' })).toBeTruthy();

    await fireEvent.press(screen.getByRole('radio', { name: 'مبلغ تاني' }));
    // An Arabic keyboard types ٢٠: it counts as 20.
    await fireEvent.changeText(screen.getByLabelText('اكتب الإكرامية بالجنيه'), '٢٠');
    expect(screen.getByRole('button', { name: 'أكّد الطلب • 220.00 ج.م' })).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('اكتب الإكرامية بالجنيه'), '15');
    expect(screen.getByRole('button', { name: 'أكّد الطلب • 215.00 ج.م' })).toBeTruthy();

    await placeOrder();
    await screen.findByText('موقع التوصيل');
    await press('تأكيد الموقع');
    expect(await screen.findByText('طلبك اتبعت للمحل')).toBeTruthy();
    expect(await sql('SELECT total, tip FROM orders')).toEqual([{ total: '200.00', tip: '15.00' }]);
  });

  it('a store delivering itself takes no tip', async () => {
    await sql("UPDATE stores SET delivered_by = 'store' WHERE id = ?", [store]);
    await openCheckout();
    await screen.findByText('30.00 ج.م');
    expect(screen.queryByText('إكرامية للطيار')).toBeNull();
  });
});

describe('the cart\'s bars (L3 #7)', () => {
  it('says what is left to free delivery, then that it is free', async () => {
    await sql('UPDATE stores SET free_delivery_from = 250 WHERE id = ?', [store]);
    await renderApp(ROUTES, { initialUrl: `/cart/${store}` });
    expect(await screen.findByText('ضيف 80.00 ج.م والتوصيل يبقى مجاني')).toBeTruthy();
    await press('زيادة كمية شاورما فراخ');
    expect(await screen.findByText('التوصيل مجاني لأن طلبك فوق 250.00 ج.م')).toBeTruthy();
    expect(screen.queryByText(/والتوصيل يبقى مجاني/)).toBeNull();
  });

  it('a pickup shows no free-delivery bar; the minimum order bar comes first', async () => {
    await sql('UPDATE stores SET free_delivery_from = 250, minimum_order = 200 WHERE id = ?', [store]);
    await renderApp(ROUTES, { initialUrl: `/cart/${store}` });
    expect(await screen.findByText('ناقص 30.00 ج.م وتوصل لأقل طلب (200.00 ج.م)')).toBeTruthy();
    expect(screen.queryByText(/والتوصيل يبقى مجاني/)).toBeNull();
    await sql('UPDATE stores SET minimum_order = 0 WHERE id = ?', [store]);
    await fireEvent.press(screen.getByRole('tab', { name: 'استلام من المحل' }));
    await waitFor(() => expect(screen.getByRole('tab', { name: 'استلام من المحل' }).props.accessibilityState).toMatchObject({ selected: true }));
    expect(screen.queryByText(/والتوصيل يبقى مجاني/)).toBeNull();
  });
});

describe('طلباتي (contract §8.8)', () => {
  it('says there are no orders yet', async () => {
    await renderApp(ROUTES, { initialUrl: '/customer/orders' });
    expect(await screen.findByText('لسه مطلبتش حاجة')).toBeTruthy();
    expect(screen.getByText('أول طلب ليك هيظهر هنا بفاتورته كاملة.')).toBeTruthy();
  });
});
