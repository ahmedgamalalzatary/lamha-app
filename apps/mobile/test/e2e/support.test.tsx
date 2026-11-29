import AsyncStorage from '@react-native-async-storage/async-storage';
import { type QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { fireEvent, screen, waitFor, within } from 'expo-router/testing-library';
import type { ResultSetHeader } from 'mysql2/promise';
import * as ImagePicker from 'expo-image-picker';
import { Linking } from 'react-native';
import { ToastHost, toast } from '@/components/Toast';
import { session } from '@/core/auth/session';
import { AccountScreen } from '@/features/account/screens/AccountScreen';
import { HelpScreen } from '@/features/chat/screens/HelpScreen';
import { OrdersScreen } from '@/features/checkout/screens/OrdersScreen';
import { CustomerOrderScreen } from '@/features/orders/screens/CustomerOrderScreen';
import { supportApi } from '@/features/support/api/support';
import { RatePrompt } from '@/features/support/components/RatePrompt';
import { RatingScreen } from '@/features/support/screens/RatingScreen';
import { PickOrderScreen } from '@/features/support/screens/PickOrderScreen';
import { TicketScreen } from '@/features/support/screens/TicketScreen';
import { insertProduct, insertStore } from '../utils/catalog';
import { insertUser, resetDb, signInAs, sql } from '../utils/db';
import { renderApp, testQueryClient } from '../utils/render';

let client: QueryClient;
function Root({ prompt }: { prompt: boolean }) {
  return (
    <QueryClientProvider client={client}>
      <Stack screenOptions={{ headerShown: false }} />
      {prompt ? <RatePrompt /> : null}
      <ToastHost />
    </QueryClientProvider>
  );
}
const routes = (prompt = false) => ({
  _layout: () => <Root prompt={prompt} />,
  'customer/orders': OrdersScreen,
  'customer/account': AccountScreen,
  'order/[id]': CustomerOrderScreen,
  'rate/[id]': RatingScreen,
  'support/[type]': TicketScreen,
  'support-orders': PickOrderScreen,
  help: HelpScreen,
});

const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));
let customer: number;
let store: number;
let product: number;

async function insertOrder(status = 'delivered'): Promise<number> {
  const res = await sql<ResultSetHeader>(
    `INSERT INTO orders (customer_id, store_id, request_id, status, mode, address_text, note, items_total, delivery_fee, total, payout_option, app_percent, app_share, store_gets, store_from_driver)
     VALUES (?, ?, UUID(), ?, 'delivery', 'شارع 2', '', 170, 30, 200, 'app_share', 10, 17, 153, 153)`,
    [customer, store, status],
  );
  await sql("INSERT INTO order_lines (order_id, product_id, name, options, removed_ingredients, unit_price, quantity) VALUES (?, ?, 'شاورما فراخ', '[]', '[]', 85, 2)", [
    res.insertId,
    product,
  ]);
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
  product = await insertProduct(store, 'شاورما فراخ', 85);
  await session.signIn(await signInAs('01554459196'));
});

afterEach(async () => {
  await waitFor(() => expect(client.isFetching() + client.isMutating()).toBe(0));
  jest.restoreAllMocks();
});

describe('rating a delivered order (contract §8.8; real API)', () => {
  it('opens by itself when the app opens; a low rating needs a reason before "ابعت التقييم"', async () => {
    const id = await insertOrder();
    await renderApp(routes(true), { initialUrl: '/customer/orders' });

    expect(await screen.findByText('كيف كان طلبك من بطاطس & دوريتوس؟')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'ابعت التقييم' }).props.accessibilityState).toMatchObject({ disabled: true });
    press('1 من 5');
    expect(await screen.findByText('مخيبة للآمال')).toBeTruthy();
    expect(screen.getByText('ما هي المشكلة التي واجهتها مع طلبك؟')).toBeTruthy();
    expect(screen.getByText('اختر سبب واحد على الأقل')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'ابعت التقييم' }).props.accessibilityState).toMatchObject({ disabled: true });

    fireEvent.press(screen.getByRole('checkbox', { name: 'عنصر مفقود' }));
    await waitFor(() => expect(screen.queryByText('اختر سبب واحد على الأقل')).toBeNull());
    fireEvent.changeText(screen.getByLabelText('أخبرنا المزيد'), 'ناقص البطاطس');
    await waitFor(() => expect(screen.getByRole('button', { name: 'ابعت التقييم' }).props.accessibilityState).toMatchObject({ disabled: false }));
    press('ابعت التقييم');

    expect(await screen.findByText('شكراً على تقييمك')).toBeTruthy();
    expect(await sql('SELECT stars, tags, text FROM ratings WHERE order_id = ?', [id])).toEqual([{ stars: 1, tags: ['missing_item'], text: 'ناقص البطاطس' }]);
  });

  it('✕ stops the popup for that order; "قيّم الطلب" in the details still rates it, a good rating with no chip', async () => {
    const id = await insertOrder();
    await renderApp(routes(true), { initialUrl: '/customer/orders' });
    await screen.findByText('كيف كان طلبك من بطاطس & دوريتوس؟');
    press('إغلاق');
    await waitFor(async () => expect((await sql<{ s: Date | null }[]>('SELECT rating_skipped_at AS s FROM orders WHERE id = ?', [id]))[0]!.s).not.toBeNull());

    fireEvent.press(await screen.findByRole('button', { name: `طلب رقم #${100000 + id}` }));
    fireEvent.press(await screen.findByRole('button', { name: 'قيّم الطلب' }));
    await screen.findByText('كيف كان طلبك من بطاطس & دوريتوس؟');
    press('5 من 5');
    expect(await screen.findByText('ممتازة')).toBeTruthy();
    expect(screen.getByRole('checkbox', { name: 'طعمه حلو' })).toBeTruthy();
    expect(screen.queryByRole('checkbox', { name: 'عنصر مفقود' })).toBeNull();
    press('ابعت التقييم');

    expect(await screen.findByLabelText('تقييمك 5 من 5')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'قيّم الطلب' })).toBeNull();
  });
});

describe('الدعم والمساعدة (contract §8.14; real API)', () => {
  it('a general complaint: حسابي › المساعدة › قدّم شكوى › عامة, then the form', async () => {
    await renderApp(routes(), { initialUrl: '/customer/account' });
    fireEvent.press(await screen.findByRole('button', { name: 'المساعدة' }));
    fireEvent.press(await screen.findByRole('button', { name: 'قدّم شكوى' }));
    expect(await screen.findByText('نوع الشكوى')).toBeTruthy();
    press('عامة');

    expect(await screen.findByText('احكيلنا حصل إيه')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'ابعت' }).props.accessibilityState).toMatchObject({ disabled: true });
    fireEvent.changeText(screen.getByLabelText('الشكوى'), 'التطبيق بطيء');
    await waitFor(() => expect(screen.getByRole('button', { name: 'ابعت' }).props.accessibilityState).toMatchObject({ disabled: false }));
    press('ابعت');
    expect(await screen.findByText('الشكوى اتسجلت وهنتواصل معاك')).toBeTruthy();
    expect(await sql('SELECT type, order_id, text FROM tickets')).toEqual([{ type: 'complaint', order_id: null, text: 'التطبيق بطيء' }]);
  });

  it('a complaint about a past order: طلب سابق picks it from طلباتي', async () => {
    const id = await insertOrder();
    await renderApp(routes(), { initialUrl: '/help' });
    fireEvent.press(await screen.findByRole('button', { name: 'قدّم شكوى' }));
    fireEvent.press(await screen.findByRole('button', { name: 'طلب سابق' }));
    fireEvent.press(await screen.findByRole('button', { name: `طلب رقم #${100000 + id}` }));

    expect(await screen.findByText(`احكيلنا حصل إيه في طلب #${100000 + id}`)).toBeTruthy();
    fireEvent.changeText(screen.getByLabelText('الشكوى'), 'وصل بارد');
    await waitFor(() => expect(screen.getByRole('button', { name: 'ابعت' }).props.accessibilityState).toMatchObject({ disabled: false }));
    press('ابعت');
    expect(await screen.findByText('الشكوى اتسجلت وهنتواصل معاك')).toBeTruthy();
    expect(await sql('SELECT type, order_id FROM tickets')).toEqual([{ type: 'complaint', order_id: id }]);
  });

  it('"في مشكلة؟" in an order sends a complaint about it with the problem items and a photo (L4 #13)', async () => {
    const id = await insertOrder();
    await sql("INSERT INTO order_lines (order_id, product_id, name, options, removed_ingredients, unit_price, quantity) VALUES (?, ?, 'بطاطس', '[]', '[]', 25, 1)", [id, product]);
    jest.spyOn(ImagePicker, 'requestMediaLibraryPermissionsAsync').mockResolvedValue({ granted: true } as ImagePicker.MediaLibraryPermissionResponse);
    jest
      .spyOn(ImagePicker, 'launchImageLibraryAsync')
      .mockResolvedValue({ canceled: false, assets: [{ uri: 'file:///fries.png', base64: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', width: 1, height: 1 }] } as ImagePicker.ImagePickerResult);
    // The photo's bytes only send from a phone (photoForm); the complaint itself goes to the real API.
    const upload = jest.spyOn(supportApi, 'upload').mockResolvedValue({ url: '/uploads/requests/0b6f7f2e-1c1d-4c55-9a31-2b8f0d9c7e11.jpg' });
    await renderApp(routes(), { initialUrl: `/order/${id}` });
    await fireEvent.press(await screen.findByRole('button', { name: 'في مشكلة؟' }));

    expect(await screen.findByText('إيه المشكلة؟')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'ابعت للدعم الفني' }).props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.press(screen.getByRole('checkbox', { name: '1 × بطاطس' }));
    expect(screen.getByRole('checkbox', { name: '1 × بطاطس' }).props.accessibilityState).toMatchObject({ checked: true });
    await fireEvent.changeText(screen.getByLabelText('اكتب حصل إيه'), 'البطاطس ناقصة');
    await press('من المعرض');
    expect(await screen.findByRole('button', { name: 'شيل الصورة 1' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'ابعت للدعم الفني' }).props.accessibilityState).toMatchObject({ disabled: false });
    await press('ابعت للدعم الفني');

    expect(await screen.findByText('شكوتك وصلت للدعم')).toBeTruthy();
    const [ticket] = await sql<{ order_id: number; text: string; items: string[]; photos: string[] }[]>('SELECT order_id, text, items, photos FROM tickets');
    expect(ticket).toMatchObject({ order_id: id, text: 'البطاطس ناقصة', items: ['1 × بطاطس'] });
    expect(upload).toHaveBeenCalledTimes(1);
    expect(ticket!.photos).toEqual(['/uploads/requests/0b6f7f2e-1c1d-4c55-9a31-2b8f0d9c7e11.jpg']);
  });

  it('a suggestion: المساعدة › قدّم اقتراح, then the form', async () => {
    await renderApp(routes(), { initialUrl: '/help' });
    fireEvent.press(await screen.findByRole('button', { name: 'قدّم اقتراح' }));
    expect(await screen.findByText('اقتراحك إيه؟')).toBeTruthy();
    fireEvent.changeText(screen.getByLabelText('الاقتراح'), 'ضيفوا الدفع بالفيزا');
    await waitFor(() => expect(screen.getByRole('button', { name: 'ابعت' }).props.accessibilityState).toMatchObject({ disabled: false }));
    press('ابعت');
    expect(await screen.findByText('شكراً على اقتراحك!')).toBeTruthy();
    expect(await sql('SELECT type, text FROM tickets')).toEqual([{ type: 'suggestion', text: 'ضيفوا الدفع بالفيزا' }]);
  });

  it('المساعدة lists the admin\'s numbers under "تواصل معنا" and calls one', async () => {
    await sql("INSERT INTO support_phones (label, phone, sort_order) VALUES ('هاتف 1', '01021846434', 0)");
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await renderApp(routes(), { initialUrl: '/help' });
    expect(await screen.findByText('تواصل معنا')).toBeTruthy();
    const row = await screen.findByRole('button', { name: 'هاتف 1 01021846434' });
    expect(within(row).getByText('01021846434')).toBeTruthy();
    fireEvent.press(row);
    expect(open).toHaveBeenCalledWith('tel:01021846434');
    open.mockRestore();
  });
});
