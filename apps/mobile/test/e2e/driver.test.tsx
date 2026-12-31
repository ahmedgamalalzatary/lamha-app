import AsyncStorage from '@react-native-async-storage/async-storage';
import { type QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { router, Stack } from 'expo-router';
import { act, fireEvent, screen, waitFor } from 'expo-router/testing-library';
import type { ResultSetHeader } from 'mysql2/promise';
import { Vibration } from 'react-native';
import { ToastHost, toast } from '@/components/Toast';
import { session } from '@/core/auth/session';
import { AccountScreen } from '@/features/account/screens/AccountScreen';
import { DriverCurrentScreen } from '@/features/driver/screens/DriverCurrentScreen';
import { DriverHomeScreen } from '@/features/driver/screens/DriverHomeScreen';
import { DriverLive } from '@/features/driver/components/DriverLive';
import { DriverOrderScreen } from '@/features/driver/screens/DriverOrderScreen';
import { DriverShiftsScreen } from '@/features/driver/screens/DriverShiftsScreen';
import { useDriverConnected } from '@/features/driver/hooks/live';
import { insertCategory, insertMenuItem, insertStore, linkPartner } from '../utils/catalog';
import { insertUser, resetDb, signInAs, sql } from '../utils/db';
import { API_URL } from '../utils/env';
import { renderApp, testQueryClient } from '../utils/render';

/** The phone's location: permission and the location service (Tawsilty asks for both first), and where it is. */
const mockLocation = { granted: true, services: true, at: null as { latitude: number; longitude: number } | null };
/** Every read of where the phone is (S8 d: never off shift). */
const mockFixReads = jest.fn();
const mockRequest = jest.fn(async () => {
  mockLocation.granted = true;
  return { granted: true, canAskAgain: true };
});
/** Live tracking's background updates (§10): started and stopped. */
const mockTracking = { started: false, start: jest.fn(), stop: jest.fn() };
jest.mock('expo-location', () => ({
  Accuracy: { Balanced: 3, High: 4 },
  ActivityType: { OtherNavigation: 4 },
  hasStartedLocationUpdatesAsync: async () => mockTracking.started,
  startLocationUpdatesAsync: async (...args: unknown[]) => {
    mockTracking.started = true;
    mockTracking.start(...args);
  },
  stopLocationUpdatesAsync: async (...args: unknown[]) => {
    mockTracking.started = false;
    mockTracking.stop(...args);
  },
  getForegroundPermissionsAsync: async () => ({ granted: mockLocation.granted, canAskAgain: true }),
  requestForegroundPermissionsAsync: () => mockRequest(),
  hasServicesEnabledAsync: async () => mockLocation.services,
  enableNetworkProviderAsync: async () => {
    mockLocation.services = true;
  },
  getLastKnownPositionAsync: async () => {
    mockFixReads();
    return null;
  },
  getCurrentPositionAsync: async () => {
    mockFixReads();
    if (!mockLocation.at) throw new Error('no fix');
    return { coords: mockLocation.at };
  },
}));

let client: QueryClient;
function Root() {
  return (
    <QueryClientProvider client={client}>
      <Stack screenOptions={{ headerShown: false }} />
      <DriverLive />
      <ToastHost />
    </QueryClientProvider>
  );
}
const ROUTES = {
  _layout: Root,
  'driver/index': DriverHomeScreen,
  'driver/current': DriverCurrentScreen,
  'driver/account': AccountScreen,
  'driver-order/[id]': DriverOrderScreen,
  'driver-shifts': DriverShiftsScreen,
  'driver-help': () => null,
};

const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));
/** The popup and the card both offer the same buttons: either answers the offer. */
const pressFirst = (name: string) => fireEvent.press(screen.getAllByRole('button', { name })[0]!);

const CAIRO = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const clock = (minutes: number) => CAIRO.format(new Date(Date.now() + minutes * 60_000));

const DAY_NAMES = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const WEEKDAY = new Intl.DateTimeFormat('en-US', { timeZone: 'Africa/Cairo', weekday: 'short' });
const DAY_OF_MONTH = new Intl.DateTimeFormat('en-US', { timeZone: 'Africa/Cairo', day: 'numeric' });
/** A Cairo day from today: its index in the week (0 Sunday) and the chip's name, "الخميس 26". */
function cairoDay(offset: number) {
  const at = new Date(Date.now() + offset * 86_400_000);
  const index = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(WEEKDAY.format(at));
  return { index, label: `${DAY_NAMES[index]} ${DAY_OF_MONTH.format(at)}` };
}

/** The global week: every day a 4-hour shift starting this many minutes from now (negative: already started). */
async function everyDay(from: number) {
  const week = JSON.stringify(Array.from({ length: 7 }, () => ({ start: clock(from), end: clock(from + 240) })));
  await sql('INSERT INTO driver_settings (id, schedule) VALUES (1, ?) ON DUPLICATE KEY UPDATE schedule = VALUES(schedule)', [week]);
}

async function call(path: string, token: string, method = 'POST') {
  const res = await fetch(`${API_URL}${path}`, { method, headers: { authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`);
  return res.json();
}

let store: number;
let shawarma: number;
let customer: number;
let driver: number;
let driverToken: string;
let partnerToken: string;

/** An order straight in the table: 2 × شاورما فراخ (170) + 30 delivery; the store gets 153 from the driver. */
async function insertOrder(status: string, driverId: number | null = null): Promise<number> {
  const res = await sql<ResultSetHeader>(
    `INSERT INTO orders (customer_id, store_id, request_id, status, mode, address_text, phone, lat, lng, note, items_total, delivery_fee, total, payout_option, app_percent, app_share, store_gets, store_from_driver, driver_id)
     VALUES (?, ?, UUID(), ?, 'delivery', 'شارع 2، مبنى 2', '01554459196', 29.32, 30.83, '', 170, 30, 200, 'app_share', 10, 17, 153, 153, ?)`,
    [customer, store, status, driverId],
  );
  await sql("INSERT INTO order_lines (order_id, product_id, name, options, removed_ingredients, unit_price, quantity) VALUES (?, ?, 'شاورما فراخ', '[]', '[]', 85, 2)", [
    res.insertId,
    shawarma,
  ]);
  if (status !== 'pending_review') await sql("INSERT INTO order_events (order_id, status) VALUES (?, 'preparing')", [res.insertId]);
  return res.insertId;
}

const code = (id: number) => String(100000 + id);

beforeEach(async () => {
  mockLocation.granted = true;
  mockLocation.services = true;
  mockLocation.at = null;
  mockRequest.mockClear();
  mockTracking.started = false;
  mockTracking.start.mockClear();
  mockTracking.stop.mockClear();
  mockFixReads.mockClear();
  client = testQueryClient();
  await AsyncStorage.clear();
  await session.signOutLocally();
  toast.clear();
  await resetDb();
  store = await insertStore('شاورما الساقية');
  shawarma = await insertMenuItem(store, await insertCategory(store, 'سندوتشات'), 'شاورما فراخ', 85);
  customer = await insertUser('customer', '01554459196', { firstName: 'منى', lastName: 'علي' });
  await linkPartner(await insertUser('partner', '01000000002'), store);
  partnerToken = (await signInAs('01000000002')).accessToken;
  driver = await insertUser('driver', '01000000003', { firstName: 'كريم', lastName: 'سعيد' });
  await everyDay(-10);
  const signedIn = await signInAs('01000000003');
  driverToken = signedIn.accessToken;
  await session.signIn(signedIn);
});

afterEach(async () => {
  await waitFor(() => expect(client.isFetching() + client.isMutating()).toBe(0));
});

describe('the delivery man\'s app (contract §10; real API and live socket)', () => {
  it('starts the shift from الشغل, extends it and ends it', async () => {
    await renderApp(ROUTES, { initialUrl: '/driver' });
    expect(await screen.findByText('نوبة عمل محجوزة')).toBeTruthy();
    expect(screen.getByRole('header', { name: 'الحالة: لا يعمل' })).toBeTruthy();
    expect(screen.getByText('مفيش طلبات دلوقتي')).toBeTruthy();
    expect(screen.getByText('ابدأ النوبة عشان توصلك الطلبات')).toBeTruthy();

    await press('بدء نوبة العمل');
    expect(await screen.findByText('بندوّرلك على مشوار قريب')).toBeTruthy();
    expect(screen.getByLabelText('الحالة: متاح، بندوّرلك على طلب')).toBeTruthy();
    expect(screen.getByText('فاضل 3 مرات مد')).toBeTruthy();
    await press('مد النوبة 60 دقيقة');
    expect(await screen.findByText('فاضل 2 مرات مد')).toBeTruthy();

    await press('إنهاء النوبة');
    expect(await screen.findByText('مش هيوصلك طلبات جديدة، وطلباتك الحالية فاضلة معاك.')).toBeTruthy();
    await fireEvent.press(screen.getAllByRole('button', { name: 'إنهاء النوبة' }).at(-1)!);
    await waitFor(async () => {
      const [shift] = await sql<{ extensions: number; ended_at: Date | null }[]>('SELECT extensions, ended_at FROM shifts WHERE driver_id = ?', [driver]);
      expect(shift).toMatchObject({ extensions: 1, ended_at: expect.any(Date) });
    });
  });

  it('without the permission (location on), asks for the permission itself: السماح بالموقع, then the home', async () => {
    mockLocation.granted = false;
    await renderApp(ROUTES, { initialUrl: '/driver' });
    expect(await screen.findByText('اسمح لوصّل يعرف موقعك')).toBeTruthy();
    expect(screen.queryByText('يرجى تفعيل الموقع')).toBeNull();
    expect(screen.queryByText('نوبة عمل محجوزة')).toBeNull();

    await press('السماح بالموقع');
    expect(await screen.findByText('نوبة عمل محجوزة')).toBeTruthy();
    expect(mockRequest).toHaveBeenCalled();
  });

  it('with the location service off, the home waits for it too', async () => {
    mockLocation.services = false;
    await renderApp(ROUTES, { initialUrl: '/driver' });
    expect(await screen.findByText('يرجى تفعيل الموقع')).toBeTruthy();
    await press('تفعيل الموقع');
    await fireEvent.press(await screen.findByRole('button', { name: 'تفعيل خدمة الموقع' }));
    expect(await screen.findByText('نوبة عمل محجوزة')).toBeTruthy();
  });

  it('late: the start button stays locked and says to ask the admin', async () => {
    await everyDay(-30);
    await renderApp(ROUTES, { initialUrl: '/driver' });
    expect(await screen.findByText('فات وقت بدء النوبة، كلّم الإدارة تبدأهالك')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'بدء نوبة العمل' })).toBeDisabled();
  });

  it('a new order pops up with a ring as the store accepts it; قبول takes it and opens it', async () => {
    const vibrate = jest.spyOn(Vibration, 'vibrate');
    await call('/driver/shift/start', driverToken);
    await renderApp(ROUTES, { initialUrl: '/driver' });
    expect(await screen.findByText('مفيش طلبات دلوقتي')).toBeTruthy();
    await waitFor(() => expect(useDriverConnected.getState()).toBe(true));

    const id = await insertOrder('pending_review');
    await call(`/partner/orders/${id}/accept`, partnerToken);
    expect(await screen.findAllByText(`مشوار جديد #${code(id)}`, {}, { timeout: 5000 })).toBeTruthy();
    expect(vibrate).toHaveBeenCalled();
    expect(screen.getAllByText('153.00 ج.م').length).toBeGreaterThan(0);
    expect(screen.getAllByText('هتحصّل كاش 200.00 ج.م من العميل').length).toBeGreaterThan(0);

    await pressFirst(`اقبل المشوار #${code(id)}`);
    expect(await screen.findByText(`تفاصيل الطلب #${code(id)}`)).toBeTruthy();
    const [row] = await sql<{ driver_id: number }[]>('SELECT driver_id FROM orders WHERE id = ?', [id]);
    expect(row!.driver_id).toBe(driver);
  });

  it('uses his location: each offer says how far the store is from him, the nearest first (store review R6)', async () => {
    const near = await insertStore('كشري التحرير');
    await sql('UPDATE stores SET lat = 29.3, lng = 30.82 WHERE id = ?', [store]);
    await sql('UPDATE stores SET lat = 29.321, lng = 30.837 WHERE id = ?', [near]);
    const far = await insertOrder('preparing');
    const close = await insertOrder('preparing');
    await sql('UPDATE orders SET store_id = ? WHERE id = ?', [near, close]);
    mockLocation.at = { latitude: 29.3205, longitude: 30.8364 };
    await call('/driver/shift/start', driverToken);
    await renderApp(ROUTES, { initialUrl: '/driver' });

    // The cards, nearest first, then the popup over them, which shows the nearest too.
    await waitFor(() => expect(screen.getAllByText(/كم منك$/).map((n) => n.props.children)).toEqual(['على بعد 0.1 كم منك', 'على بعد 2.8 كم منك', 'على بعد 0.1 كم منك']));
    expect(screen.getAllByText(/^مشوار جديد #/).map((n) => n.props.children)).toEqual([`مشوار جديد #${code(close)}`, `مشوار جديد #${code(far)}`, `مشوار جديد #${code(close)}`]);
  });

  it('الشغل is a map with the red zones, shown and hidden by the flame; its buttons (owner, 2026-12-31)', async () => {
    await sql('UPDATE stores SET lat = 29.3, lng = 30.82 WHERE id = ?', [store]);
    await insertOrder('delivered');
    await renderApp(ROUTES, { initialUrl: '/driver' });
    expect(await screen.findByTestId('red-zone')).toBeTruthy();
    expect(screen.queryByText('مفيش مناطق زحمة دلوقتي')).toBeNull();
    const flame = () => screen.getByRole('switch', { name: 'المناطق الزحمة' });
    expect(flame()).toBeChecked();
    await fireEvent.press(flame());
    expect(screen.queryByTestId('red-zone')).toBeNull();
    expect(flame()).not.toBeChecked();

    await sql('DELETE FROM orders');
    await fireEvent.press(flame());
    await press('حدّث');
    expect(await screen.findByText('مفيش مناطق زحمة دلوقتي')).toBeTruthy();

    // Where he is shows only while he works (S8 d), so the button does too.
    expect(screen.queryByRole('button', { name: 'موقعي' })).toBeNull();
    await press('بدء نوبة العمل');
    expect(await screen.findByRole('button', { name: 'موقعي' })).toBeTruthy();
    expect(screen.getByRole('switch', { name: 'صور القمر الصناعي' })).not.toBeChecked();

    // The card folds away to leave the map.
    await press('صغّر البطاقة');
    expect(screen.queryByText('بندوّرلك على مشوار قريب')).toBeNull();
    await press('كبّر البطاقة');
    expect(screen.getByText('بندوّرلك على مشوار قريب')).toBeTruthy();
    await press('مساعدة');
    await waitFor(() => expect(screen).toHavePathname('/driver-help'));
  });

  it('off shift the app never reads where he is; on shift it does (S8 d)', async () => {
    mockLocation.at = { latitude: 29.3205, longitude: 30.8364 };
    await renderApp(ROUTES, { initialUrl: '/driver' });
    expect(await screen.findByText('نوبة عمل محجوزة')).toBeTruthy();
    await waitFor(() => expect(client.isFetching()).toBe(0));
    expect(mockFixReads).not.toHaveBeenCalled();

    await press('بدء نوبة العمل');
    expect(await screen.findByText('بندوّرلك على مشوار قريب')).toBeTruthy();
    await waitFor(() => expect(mockFixReads).toHaveBeenCalled());
  });

  it('without a fix on his location, the offers still come, oldest first and with no distance', async () => {
    await sql('UPDATE stores SET lat = 29.3, lng = 30.82 WHERE id = ?', [store]);
    const first = await insertOrder('preparing');
    await call('/driver/shift/start', driverToken);
    await renderApp(ROUTES, { initialUrl: '/driver' });
    expect((await screen.findAllByText(`مشوار جديد #${code(first)}`)).length).toBeGreaterThan(0);
    expect(screen.queryByText(/كم منك/)).toBeNull();
  });

  it('"اطلب دليفري": the offer and his order show what to pick up and where (§8.12)', async () => {
    const courier = await insertStore('اطلب دليفري', 'courier');
    const service = await insertMenuItem(courier, await insertCategory(courier, 'موتوسيكل'), 'اطلب دليفري', 1);
    const note = 'استلم شنطة من محل الخياطة في شارع الحرية';
    const res = await sql<ResultSetHeader>(
      `INSERT INTO orders (customer_id, store_id, request_id, status, mode, address_text, phone, lat, lng, note, items_total, delivery_fee, total, payout_option, app_percent, app_share, store_gets, store_from_driver)
       VALUES (?, ?, UUID(), 'ready', 'delivery', 'شارع 2، مبنى 2', '01554459196', 29.32, 30.83, ?, 1, 30, 31, 'app_share', 10, 0.1, 0.9, 0.9)`,
      [customer, courier, note],
    );
    await sql("INSERT INTO order_lines (order_id, product_id, name, options, removed_ingredients, unit_price, quantity) VALUES (?, ?, 'اطلب دليفري', '[]', '[]', 1, 1)", [res.insertId, service]);
    await call('/driver/shift/start', driverToken);
    await renderApp(ROUTES, { initialUrl: '/driver' });
    expect(await screen.findAllByText(`مشوار جديد #${code(res.insertId)}`, {}, { timeout: 5000 })).toBeTruthy();
    expect(screen.getAllByText(note).length).toBeGreaterThan(0);

    await pressFirst(`اقبل المشوار #${code(res.insertId)}`);
    expect(await screen.findByText(`تفاصيل الطلب #${code(res.insertId)}`)).toBeTruthy();
    expect(screen.getAllByText(note).length).toBeGreaterThan(0);
  });

  it('"ابعت أي حاجة": the offer and his order show both places, the item, and the cash at pickup (L7 #18)', async () => {
    const courier = await insertStore('اطلب دليفري', 'courier');
    const res = await sql<ResultSetHeader>(
      `INSERT INTO orders (customer_id, store_id, request_id, status, mode, address_text, phone, note, items_total, delivery_fee, total, payout_option, app_percent, app_share, store_gets, store_from_driver,
         send_what, send_size, send_from_zone, send_from_text, send_to_zone, send_to_text)
       VALUES (?, ?, UUID(), 'ready', 'delivery', 'المسلة، شارع الجيش', '01554459196', '', 0, 45, 45, 'app_share', 10, 0, 0, 0,
         'parcel', 'medium', 'الحادقة', 'محل الخياطة', 'المسلة', 'شارع الجيش')`,
      [customer, courier],
    );
    await call('/driver/shift/start', driverToken);
    await renderApp(ROUTES, { initialUrl: '/driver' });
    expect(await screen.findAllByText(`مشوار جديد #${code(res.insertId)}`, {}, { timeout: 5000 })).toBeTruthy();
    expect(screen.getAllByText('الحادقة، محل الخياطة').length).toBeGreaterThan(0);
    expect(screen.getAllByText('طرد • متوسط').length).toBeGreaterThan(0);
    expect(screen.getAllByText('كاش للطيار عند الاستلام').length).toBeGreaterThan(0);

    await pressFirst(`اقبل المشوار #${code(res.insertId)}`);
    expect(await screen.findByText(`تفاصيل الطلب #${code(res.insertId)}`)).toBeTruthy();
    expect(screen.getAllByText('المسلة، شارع الجيش').length).toBeGreaterThan(0);
  });

  it('تخطي: a warning after 2 in a row, a block after 3', async () => {
    await call('/driver/shift/start', driverToken);
    const ids = [await insertOrder('preparing'), await insertOrder('preparing'), await insertOrder('preparing')];
    await renderApp(ROUTES, { initialUrl: '/driver' });

    await screen.findAllByText(`مشوار جديد #${code(ids[0]!)}`);
    await pressFirst(`تخطّي #${code(ids[0]!)}`);
    await screen.findAllByText(`مشوار جديد #${code(ids[1]!)}`);
    await pressFirst(`تخطّي #${code(ids[1]!)}`);
    expect(await screen.findByText('رفضت أو سيبت 2 طلب ورا بعض، مرة كمان وهيتوقف استقبالك للطلبات مؤقتاً')).toBeTruthy();
    await screen.findAllByText(`مشوار جديد #${code(ids[2]!)}`);
    await pressFirst(`تخطّي #${code(ids[2]!)}`);

    expect(await screen.findByText('تم إيقاف استقبال الطلبات مؤقتاً')).toBeTruthy();
    expect(screen.getByText(/^يُستأنف الاستقبال خلال 1[45]:\d\d$/)).toBeTruthy();
    expect(await screen.findByText('مفيش طلبات دلوقتي')).toBeTruthy();
    const [me] = await sql<{ blocked_until: Date | null }[]>('SELECT blocked_until FROM drivers WHERE user_id = ?', [driver]);
    expect(me!.blocked_until).toEqual(expect.any(Date));
  });

  it('a pause counts down, and work comes back by itself when it ends (owner, 2026-12-31)', async () => {
    await call('/driver/shift/start', driverToken);
    await renderApp(ROUTES, { initialUrl: '/driver' });
    // Paused once the screen is up: a countdown started while it renders would run on the fake timers.
    await screen.findByText('مفيش طلبات دلوقتي');
    await sql('INSERT INTO drivers (user_id, blocked_until) VALUES (?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 6 SECOND)) ON DUPLICATE KEY UPDATE blocked_until = VALUES(blocked_until)', [driver]);
    const id = await insertOrder('preparing');
    await press('حدّث');
    expect(await screen.findByText(/^يُستأنف الاستقبال خلال 00:0\d$/)).toBeTruthy();
    expect(screen.queryByText(`مشوار جديد #${code(id)}`)).toBeNull();
    expect((await screen.findAllByText(`مشوار جديد #${code(id)}`, {}, { timeout: 12_000 })).length).toBeGreaterThan(0);
    expect(screen.queryByText('تم إيقاف استقبال الطلبات مؤقتاً')).toBeNull();
  }, 25_000);

  it('an offer left to run out on the screen is a refusal, once, and he can still take it (owner, 2026-12-31)', async () => {
    await sql('UPDATE driver_settings SET offer_seconds = 9');
    await call('/driver/shift/start', driverToken);
    const id = await insertOrder('preparing');
    await renderApp(ROUTES, { initialUrl: '/driver' });
    await screen.findAllByText(`مشوار جديد #${code(id)}`);
    const answers = () => sql<{ answer: string }[]>('SELECT answer FROM driver_answers');
    expect(await answers()).toEqual([]);
    await waitFor(async () => expect(await answers()).toEqual([{ answer: 'ignored' }]), { timeout: 22_000, interval: 500 });
    expect(await screen.findByText('نسبة القبول 0%')).toBeTruthy();
    await pressFirst(`اقبل المشوار #${code(id)}`);
    expect(await screen.findByText(`تفاصيل الطلب #${code(id)}`)).toBeTruthy();
    expect(await answers()).toEqual([{ answer: 'accepted' }]);
  }, 40_000);

  it('gives back an order he took, after a question; one the admin gave him has no such button (owner, 2026-12-31)', async () => {
    await call('/driver/shift/start', driverToken);
    const id = await insertOrder('preparing');
    const given = await insertOrder('preparing', driver);
    await call(`/driver/offers/${id}/accept`, driverToken);
    await renderApp(ROUTES, { initialUrl: '/driver/current' });
    await fireEvent.press(await screen.findByRole('button', { name: `تفاصيل الطلب #${code(given)}` }));
    expect(await screen.findByText('روح استلم من')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'مش هقدر أوصّله' })).toBeNull();
    await act(async () => router.back());

    await fireEvent.press(await screen.findByRole('button', { name: `تفاصيل الطلب #${code(id)}` }));
    await fireEvent.press(await screen.findByRole('button', { name: 'مش هقدر أوصّله' }));
    expect(screen.getByText('الطلب هيتعرض على مناديب تانيين ومش هيظهرلك تاني، وهيتحسب عليك رفض.')).toBeTruthy();
    await press('رجّع الطلب');
    await waitFor(() => expect(screen).toHavePathname('/driver/current'));
    await waitFor(() => expect(screen.queryByRole('button', { name: `تفاصيل الطلب #${code(id)}` })).toBeNull());
    expect(await sql('SELECT driver_id FROM orders WHERE id = ?', [id])).toEqual([{ driver_id: null }]);
    expect(await sql('SELECT answer FROM driver_answers')).toEqual([{ answer: 'given_back' }]);
  });

  it('his order: at the store, out for delivery, delivered', async () => {
    const id = await insertOrder('preparing', driver);
    await renderApp(ROUTES, { initialUrl: '/driver/current' });
    await fireEvent.press(await screen.findByRole('button', { name: `تفاصيل الطلب #${code(id)}` }));

    expect(await screen.findByText('روح استلم من')).toBeTruthy();
    expect(screen.getByText('شاورما الساقية')).toBeTruthy();
    expect(screen.getByText('منى علي')).toBeTruthy();
    expect(screen.getByText('شارع 2، مبنى 2')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'اتصال' })).toBeTruthy();
    expect(screen.getByText('2 منتج')).toBeTruthy();
    expect(screen.getByText('153.00 ج.م')).toBeTruthy();
    expect(screen.getByText('200.00 ج.م')).toBeTruthy();
    expect(screen.queryByText('2× شاورما فراخ')).toBeNull();
    await press('المنتجات');
    expect(screen.getByText('2× شاورما فراخ')).toBeTruthy();

    await waitFor(() => expect(useDriverConnected.getState()).toBe(true));
    await press('وصلت المحل');
    // The store has not marked it تم التجهيز yet: he may still leave with it (B4).
    expect(await screen.findByText('مستني المحل يجهّز الطلب')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'خارج للتوصيل' })).toBeEnabled();
    await call(`/partner/orders/${id}/ready`, partnerToken);
    await waitFor(() => expect(screen.queryByText('مستني المحل يجهّز الطلب')).toBeNull(), { timeout: 5000 });
    expect(screen.getByRole('button', { name: 'خارج للتوصيل' })).toBeEnabled();

    expect(mockTracking.start).not.toHaveBeenCalled();
    await press('خارج للتوصيل');
    // Live tracking (§10): his spot goes to the customer from now on, with the screen locked too.
    await waitFor(() => expect(mockTracking.start).toHaveBeenCalledWith('wassal-delivery-tracking', expect.objectContaining({ showsBackgroundLocationIndicator: true })));
    await fireEvent.press(await screen.findByRole('button', { name: 'سلّمت الطلب' }));
    // A cash delivery asks what he took first (owner, 2026-12-20).
    await fireEvent.press(await screen.findByRole('button', { name: 'استلمت 200.00 ج.م بالظبط' }));
    await waitFor(async () => expect((await sql<{ status: string }[]>('SELECT status FROM orders WHERE id = ?', [id]))[0]!.status).toBe('delivered'));
    expect(await screen.findByText('مفيش طلبات دلوقتي')).toBeTruthy();
    await waitFor(() => expect(mockTracking.stop).toHaveBeenCalledWith('wassal-delivery-tracking'));
    expect(await sql('SELECT cash_collected AS c FROM orders WHERE id = ?', [id])).toEqual([{ c: null }]);
  });

  it('took more than the cash: another amount, never less, confirmed, and the change goes to the wallet (owner, 2026-12-20)', async () => {
    const id = await insertOrder('out_for_delivery', driver);
    await renderApp(ROUTES, { initialUrl: `/driver-order/${id}` });
    await fireEvent.press(await screen.findByRole('button', { name: 'سلّمت الطلب' }));
    expect(await screen.findByText('المطلوب تحصيله 200.00 ج.م')).toBeTruthy();
    await press('استلمت مبلغ تاني');
    await fireEvent.changeText(screen.getByLabelText('المبلغ اللي استلمته'), '150');
    expect(screen.getByText('لازم يكون أكتر من 200.00 ج.م')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'التالي' })).toBeDisabled();
    await fireEvent.changeText(screen.getByLabelText('المبلغ اللي استلمته'), '٢٦٠');
    await press('التالي');
    expect(screen.getByText('الباقي 60.00 ج.م هيتضاف لمحفظة العميل، والمبلغ ده هيتحسب عليك للتطبيق في التصفير.')).toBeTruthy();
    await press('تأكيد التسليم');
    await waitFor(async () => expect(await sql('SELECT status, cash_collected AS c FROM orders WHERE id = ?', [id])).toEqual([{ status: 'delivered', c: '260.00' }]));
    expect(await sql('SELECT reason, amount FROM wallet_transactions WHERE user_id = ?', [customer])).toEqual([{ reason: 'change', amount: '60.00' }]);
  });

  it("the store's written address shows on the offer and on his order; its zone until there is one (عنوان البائع)", async () => {
    await sql("INSERT INTO zones (name, polygon) VALUES ('الفيوم', '[]')");
    await sql("UPDATE stores SET zone_id = (SELECT id FROM zones WHERE name = 'الفيوم'), address_text = 'المسلة، ميدان المسلة' WHERE id = ?", [store]);
    await call('/driver/shift/start', driverToken);
    const id = await insertOrder('preparing');
    const offers = await renderApp(ROUTES, { initialUrl: '/driver' });
    // On the popup and on the card under it.
    expect((await screen.findAllByText('المسلة، ميدان المسلة')).length).toBeGreaterThan(0);
    await offers.unmount();

    // He takes it, so no popup is left over the order's own page.
    await call(`/driver/offers/${id}/accept`, driverToken);
    client.clear();
    const first = await renderApp(ROUTES, { initialUrl: `/driver-order/${id}` });
    expect(await screen.findByText('المسلة، ميدان المسلة')).toBeTruthy();
    await first.unmount();

    await sql('UPDATE stores SET address_text = NULL WHERE id = ?', [store]);
    client.clear();
    await renderApp(ROUTES, { initialUrl: `/driver-order/${id}` });
    expect(await screen.findByText('الفيوم')).toBeTruthy();
    expect(screen.queryByText('المسلة، ميدان المسلة')).toBeNull();
  });

  it('الطلبات الحالية with none: "مفيش طلبات دلوقتي" and حدّث', async () => {
    await renderApp(ROUTES, { initialUrl: '/driver/current' });
    expect(await screen.findByText('مفيش طلبات دلوقتي')).toBeTruthy();
    const id = await insertOrder('preparing', driver);
    await press('حدّث');
    expect(await screen.findByRole('button', { name: `تفاصيل الطلب #${code(id)}` })).toBeTruthy();
  });

  it('حسابي › نوبات عملي: the month, the week with a dot on each day with a shift, and the day\'s hours and length (owner, 2026-12-31)', async () => {
    const today = cairoDay(0);
    // The strip runs Sunday to Saturday: take days of the same week.
    const step = today.index >= 5 ? -1 : 1;
    const [late, off] = [cairoDay(step), cairoDay(step * 2)];
    const week: unknown[] = Array.from({ length: 7 }, () => null);
    week[today.index] = { start: '10:00', end: '18:00' };
    week[late.index] = { start: '20:30', end: '00:00' };
    await sql('UPDATE driver_settings SET schedule = ? WHERE id = 1', [JSON.stringify(week)]);

    await renderApp(ROUTES, { initialUrl: '/driver/account' });
    await fireEvent.press(await screen.findByRole('button', { name: 'نوبات عملي' }));
    expect(await screen.findByRole('header', { name: 'نوبات العمل' })).toBeTruthy();
    const month = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { timeZone: 'Africa/Cairo', month: 'long', year: 'numeric' }).format(new Date());
    expect(screen.getByText(month)).toBeTruthy();
    const days = screen.getAllByRole('button', { name: /^(الأحد|الإثنين|الثلاثاء|الأربعاء|الخميس|الجمعة|السبت) \d+$/ });
    expect(days.map((d) => (d.props.accessibilityLabel as string).split(' ')[0])).toEqual(DAY_NAMES);
    expect(screen.getByRole('button', { name: today.label }).props.accessibilityState).toMatchObject({ selected: true });
    expect(await screen.findByText('10:00 AM - 6:00 PM')).toBeTruthy();
    expect(screen.getByText(`${today.label} • 8س`)).toBeTruthy();
    expect(screen.getAllByTestId('shift-dot')).toHaveLength(2);

    await press(late.label);
    expect(screen.getByText('8:30 PM - 12:00 AM')).toBeTruthy();
    expect(screen.getByText(`${late.label} • 3س 30د`)).toBeTruthy();
    await press(off.label);
    expect(screen.getByText('مفيش نوبة في اليوم ده')).toBeTruthy();
    // Back to today, and the admin's change comes with the reload.
    await press('اليوم');
    expect(screen.getByText('10:00 AM - 6:00 PM')).toBeTruthy();
    week[today.index] = { start: '09:00', end: '09:00' };
    await sql('UPDATE driver_settings SET schedule = ? WHERE id = 1', [JSON.stringify(week)]);
    await press('حدّث');
    expect(await screen.findByText('9:00 AM - 9:00 AM')).toBeTruthy();
    expect(screen.getByText(`${today.label} • 24س`)).toBeTruthy();
  });
});
