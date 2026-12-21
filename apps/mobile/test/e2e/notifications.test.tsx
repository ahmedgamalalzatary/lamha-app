import AsyncStorage from '@react-native-async-storage/async-storage';
import { type QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { fireEvent, screen, waitFor } from 'expo-router/testing-library';
import type { ResultSetHeader } from 'mysql2/promise';
import { ToastHost, toast } from '@/components/Toast';
import { session } from '@/core/auth/session';
import { AccountScreen } from '@/features/account/screens/AccountScreen';
import { NotificationSettingsScreen } from '@/features/notifications/screens/NotificationSettingsScreen';
import { NotificationsScreen } from '@/features/notifications/screens/NotificationsScreen';
import { PushSetup } from '@/features/notifications/components/PushSetup';
import { CustomerOrderScreen } from '@/features/orders/screens/CustomerOrderScreen';
import { insertStore } from '../utils/catalog';
import { insertUser, resetDb, signInAs, sql } from '../utils/db';
import { renderApp, testQueryClient } from '../utils/render';

let client: QueryClient;
function Root() {
  return (
    <QueryClientProvider client={client}>
      <Stack screenOptions={{ headerShown: false }} />
      <PushSetup />
      <ToastHost />
    </QueryClientProvider>
  );
}
function RootWithoutPush() {
  return (
    <QueryClientProvider client={client}>
      <Stack screenOptions={{ headerShown: false }} />
      <ToastHost />
    </QueryClientProvider>
  );
}
const ROUTES = {
  _layout: Root,
  'customer/account': AccountScreen,
  notifications: NotificationsScreen,
  'notification-settings': NotificationSettingsScreen,
  'order/[id]': CustomerOrderScreen,
  welcome: () => null,
};

const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));
const TOKEN = 'ExponentPushToken[jest-device]';
let customer: number;

beforeEach(async () => {
  client = testQueryClient();
  await AsyncStorage.clear();
  await session.signOutLocally();
  toast.clear();
  await resetDb();
  customer = await insertUser('customer', '01554459196');
  await session.signIn(await signInAs('01554459196'));
});

afterEach(async () => {
  await waitFor(() => expect(client.isFetching() + client.isMutating()).toBe(0));
});

describe('الإشعارات and push (contract §8.14; real API)', () => {
  it('sends this phone\'s push token once signed in, and takes it back on sign-out', async () => {
    await renderApp(ROUTES, { initialUrl: '/customer/account' });
    await waitFor(async () => expect(await sql('SELECT user_id, token, channels FROM push_tokens')).toEqual([{ user_id: customer, token: TOKEN, channels: 'default,silent' }]));

    press('تسجيل الخروج');
    fireEvent.press(await screen.findByRole('button', { name: 'تأكيد' }));
    await waitFor(async () => expect(await sql('SELECT id FROM push_tokens')).toEqual([]));
  });

  it("a store's phone also names the new-order channel, so its new orders ring with their own tone", async () => {
    const store = await insertStore('شاورما الساقية');
    const partner = await insertUser('partner', '01000000002');
    await sql('UPDATE users SET store_id = ? WHERE id = ?', [store, partner]);
    await session.signIn(await signInAs('01000000002'));
    await renderApp(ROUTES, { initialUrl: '/customer/account' });
    await waitFor(async () => expect(await sql('SELECT user_id, channels FROM push_tokens')).toEqual([{ user_id: partner, channels: 'default,silent,ringing' }]));
  });

  it('after a restart, before the app has asked for its token again, signing out still takes it back', async () => {
    const restarted = 'ExponentPushToken[restarted]';
    await sql('INSERT INTO push_tokens (user_id, token) VALUES (?, ?)', [customer, restarted]);
    await AsyncStorage.setItem('tawsela.pushToken', restarted);
    // No PushSetup: the token request of this start has not run.
    await renderApp({ ...ROUTES, _layout: RootWithoutPush }, { initialUrl: '/customer/account' });
    fireEvent.press(await screen.findByRole('button', { name: 'تسجيل الخروج' }));
    fireEvent.press(await screen.findByRole('button', { name: 'تأكيد' }));
    await waitFor(async () => expect(await sql('SELECT token FROM push_tokens')).toEqual([]));
  });

  it('the bell shows new notifications; the list opens them and marks them read; a tap opens the order', async () => {
    const store = await insertStore('بطاطس & دوريتوس');
    const order = (
      await sql<ResultSetHeader>(
        `INSERT INTO orders (customer_id, store_id, request_id, status, mode, note, items_total, delivery_fee, total, payout_option, app_percent, app_share, store_gets, store_from_driver)
         VALUES (?, ?, UUID(), 'preparing', 'delivery', '', 170, 30, 200, 'app_share', 10, 17, 153, 153)`,
        [customer, store],
      )
    ).insertId;
    await sql("INSERT INTO notifications (user_id, kind, title, body, path) VALUES (?, 'order_accepted', 'تم قبول طلبك', ?, ?)", [
      customer,
      `طلبك #${100000 + order} قيد التجهيز الآن`,
      `/order/${order}`,
    ]);
    await renderApp(ROUTES, { initialUrl: '/customer/account' });
    fireEvent.press(await screen.findByRole('button', { name: 'الإشعارات، 1 جديدة' }));

    expect(await screen.findByText(`طلبك #${100000 + order} قيد التجهيز الآن`)).toBeTruthy();
    await waitFor(async () => expect((await sql<{ r: Date | null }[]>('SELECT read_at AS r FROM notifications'))[0]!.r).not.toBeNull(), { timeout: 5000 });

    // Read now: the row no longer says "جديد".
    fireEvent.press(await screen.findByRole('button', { name: 'تم قبول طلبك' }));
    expect(await screen.findByText('الإجمالي')).toBeTruthy();
  });

  it('says when there is nothing yet', async () => {
    await renderApp(ROUTES, { initialUrl: '/notifications' });
    expect(await screen.findByText('مفيش إشعارات')).toBeTruthy();
    expect(screen.getByText('هنبلغك هنا بحالة طلباتك والعروض.')).toBeTruthy();
  });

  it('"تفعيل الإشعار" turns the pushes off and on', async () => {
    await renderApp(ROUTES, { initialUrl: '/customer/account' });
    fireEvent.press(await screen.findByRole('button', { name: 'إعدادات الإشعارات' }));
    const toggle = await screen.findByRole('switch', { name: 'تفعيل الإشعار' });
    expect(toggle.props.accessibilityState).toMatchObject({ checked: true });
    await fireEvent.press(toggle);
    await waitFor(async () => expect(await sql('SELECT notifications_enabled AS on_ FROM users WHERE id = ?', [customer])).toEqual([{ on_: 0 }]));
    await waitFor(() => expect(screen.getByRole('switch', { name: 'تفعيل الإشعار' }).props.accessibilityState).toMatchObject({ checked: false }));
    // With the pushes off, their sound has nothing to change.
    expect(screen.getByRole('switch', { name: 'صوت الإشعار' }).props.accessibilityState).toMatchObject({ disabled: true });
  });

  it('"صوت الإشعار" sends the pushes silent (L5 #20)', async () => {
    await renderApp(ROUTES, { initialUrl: '/notification-settings' });
    const sound = await screen.findByRole('switch', { name: 'صوت الإشعار' });
    expect(sound.props.accessibilityState).toMatchObject({ checked: true, disabled: false });
    await fireEvent.press(sound);
    await waitFor(async () => expect(await sql('SELECT notification_sound AS on_ FROM users WHERE id = ?', [customer])).toEqual([{ on_: 0 }]));
    await waitFor(() => expect(screen.getByRole('switch', { name: 'صوت الإشعار' }).props.accessibilityState).toMatchObject({ checked: false }));
  });

  it('"العروض والخصومات" is off until the customer turns it on, and says what it sends (S8 c, Apple 4.5.4)', async () => {
    await renderApp(ROUTES, { initialUrl: '/notification-settings' });
    const offers = await screen.findByRole('switch', { name: 'العروض والخصومات' });
    expect(offers.props.accessibilityState).toMatchObject({ checked: false });
    expect(screen.getByText('ابعتولي إشعارات بالعروض والكوبونات والخصومات. تقدر تقفلها في أي وقت.')).toBeTruthy();
    await fireEvent.press(offers);
    await waitFor(async () => expect(await sql('SELECT offers_opt_in AS on_ FROM users WHERE id = ?', [customer])).toEqual([{ on_: 1 }]));
    await waitFor(() => expect(screen.getByRole('switch', { name: 'العروض والخصومات' }).props.accessibilityState).toMatchObject({ checked: true }));
  });
});
