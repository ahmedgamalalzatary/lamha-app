import AsyncStorage from '@react-native-async-storage/async-storage';
import { type QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { fireEvent, screen, waitFor, within } from 'expo-router/testing-library';
import type { ResultSetHeader } from 'mysql2/promise';
import { Linking } from 'react-native';
import { ToastHost, toast } from '@/components/Toast';
import { session } from '@/core/auth/session';
import { AccountScreen } from '@/features/account/screens/AccountScreen';
import { DriverEarningsScreen } from '@/features/driver/screens/DriverEarningsScreen';
import { DriverHelpScreen } from '@/features/driver/screens/DriverHelpScreen';
import { DriverHistoryScreen } from '@/features/driver/screens/DriverHistoryScreen';
import { DriverMoneyScreen } from '@/features/driver/screens/DriverMoneyScreen';
import { DriverOrderScreen } from '@/features/driver/screens/DriverOrderScreen';
import { DriverPointsScreen } from '@/features/driver/screens/DriverPointsScreen';
import { SupportChatScreen } from '@/features/chat/screens/SupportChatScreen';
import { TicketScreen } from '@/features/support/screens/TicketScreen';
import { insertCategory, insertMenuItem, insertStore } from '../utils/catalog';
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
const ROUTES = {
  _layout: Root,
  'driver/account': AccountScreen,
  'driver/earnings': DriverEarningsScreen,
  'driver-history': DriverHistoryScreen,
  'driver-help': DriverHelpScreen,
  'driver-money': DriverMoneyScreen,
  'driver-points': DriverPointsScreen,
  'driver-support/[type]': TicketScreen,
  'driver-order/[id]': DriverOrderScreen,
  'support-chat': SupportChatScreen,
};

const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));
const code = (id: number) => String(100000 + id);

let store: number;
let shawarma: number;
let customer: number;
let driver: number;

/** One of his orders: 2 × شاورما فراخ, earning 25 when delivered, `points` speed points. */
async function insertOrder(status: string, points = 0): Promise<number> {
  const res = await sql<ResultSetHeader>(
    `INSERT INTO orders (customer_id, store_id, request_id, status, mode, address_text, phone, lat, lng, note, items_total, delivery_fee, total, payout_option, app_percent, app_share, store_gets, store_from_driver, driver_id, taken_at, driver_fee, driver_points, minutes_per_km)
     VALUES (?, ?, UUID(), ?, 'delivery', 'شارع 2', '01554459196', 29.32, 30.83, '', 170, 30, 200, 'app_share', 10, 17, 153, 153, ?, UTC_TIMESTAMP(), 25, ?, 6.5)`,
    [customer, store, status, driver, points],
  );
  await sql("INSERT INTO order_lines (order_id, product_id, name, options, removed_ingredients, unit_price, quantity) VALUES (?, ?, 'شاورما فراخ', '[]', '[]', 85, 2)", [
    res.insertId,
    shawarma,
  ]);
  return res.insertId;
}

beforeEach(async () => {
  client = testQueryClient();
  await AsyncStorage.clear();
  await session.signOutLocally();
  toast.clear();
  await resetDb();
  store = await insertStore('شاورما الساقية');
  shawarma = await insertMenuItem(store, await insertCategory(store, 'سندوتشات'), 'شاورما فراخ', 85);
  customer = await insertUser('customer', '01554459196', { firstName: 'منى', lastName: 'علي' });
  driver = await insertUser('driver', '01000000003', { firstName: 'كريم', lastName: 'سعيد' });
  await sql(
    `INSERT INTO driver_settings (id, schedule, speed_levels, point_value) VALUES (1, '[null,null,null,null,null,null,null]', '[{"maxMinutesPerKm":8,"points":4}]', 2.5)
     ON DUPLICATE KEY UPDATE speed_levels = VALUES(speed_levels), point_value = VALUES(point_value)`,
  );
  await session.signIn(await signInAs('01000000003'));
});

afterEach(async () => {
  await waitFor(() => expect(client.isFetching() + client.isMutating()).toBe(0));
});

describe("the delivery man's money (contract §10; real API)", () => {
  it("أرباحي (L9 #26): كشف النهارده with the tips, the week's bars, and today's trips", async () => {
    const today = await insertOrder('delivered');
    await sql('UPDATE orders SET tip = 10, distance_km = 1.4 WHERE id = ?', [today]);
    await sql("INSERT INTO order_events (order_id, status, at) VALUES (?, 'delivered', NOW())", [today]);
    const yesterday = await insertOrder('delivered');
    await sql("INSERT INTO order_events (order_id, status, at) VALUES (?, 'delivered', NOW() - INTERVAL 1 DAY)", [yesterday]);
    await renderApp(ROUTES, { initialUrl: '/driver/earnings' });

    expect(await screen.findByText('كشف النهارده')).toBeTruthy();
    expect(screen.getByText('1 مشوار')).toBeTruthy();
    expect(screen.getByText('بتوصلك كاملة من غير خصم')).toBeTruthy();
    expect(screen.getByLabelText('ليك النهارده 35.00 ج.م')).toBeTruthy();
    // No bonus and no cash pay-in [Owner, 2026-11-28].
    expect(screen.queryByText(/بونص/)).toBeNull();
    expect(screen.queryByText(/ورّد/)).toBeNull();

    const bar = screen.getByRole('button', { name: 'النهارده: 35.00 ج.م' });
    expect(bar.props.accessibilityState).toMatchObject({ selected: true });
    expect(screen.getByLabelText('الأسبوع ده: 35.00 ج.م النهارده')).toBeTruthy();
    const before = screen.getAllByRole('button', { name: /: 25.00 ج.م$/ });
    expect(before).toHaveLength(1);
    await fireEvent.press(before[0]!);
    expect(screen.getByLabelText(new RegExp('^الأسبوع ده: 25.00 ج.م '))).toBeTruthy();

    expect(screen.getByText('مشاوير النهارده')).toBeTruthy();
    expect(screen.getByLabelText(new RegExp(`^شاورما الساقية، #${code(today)} • .* • 1.4 كم، 25.00 ج.م، \\+10 إكرامية$`))).toBeTruthy();
  });

  it('أرباحي on a day without trips', async () => {
    await renderApp(ROUTES, { initialUrl: '/driver/earnings' });
    expect(await screen.findByText('لسه مفيش مشاوير النهارده')).toBeTruthy();
    expect(screen.getByLabelText('ليك النهارده 0.00 ج.م')).toBeTruthy();
  });

  it('حسابي shows فواتيري and نقاطي; فواتيري shows التصفير (D6), the rewards and penalties (D5) and past settlements', async () => {
    const delivered = await insertOrder('delivered', 4);
    const late = (await sql<ResultSetHeader>("INSERT INTO regulations (name, kind, audience, amount) VALUES ('تأخير', 'penalty', 'driver', 5)")).insertId;
    const fast = (await sql<ResultSetHeader>("INSERT INTO regulations (name, kind, audience, amount) VALUES ('أسرع مندوب', 'reward', 'driver', 10)")).insertId;
    await sql("INSERT INTO reward_records (regulation_id, kind, audience, driver_id, order_id, amount, reason) VALUES (?, 'penalty', 'driver', ?, ?, 5, 'تأخير في التوصيل')", [late, driver, delivered]);
    await sql("INSERT INTO reward_records (regulation_id, kind, audience, driver_id, amount, reason) VALUES (?, 'reward', 'driver', ?, 10, 'أسرع الأسبوع')", [fast, driver]);
    // D6: an earlier تصفير, where he paid the app 20.
    await sql("INSERT INTO driver_settlements (driver_id, orders, owed_to_him, he_holds, difference, payer) VALUES (?, 2, 14, 34, 20, 'driver')", [driver]);
    await renderApp(ROUTES, { initialUrl: '/driver/account' });

    // D6 التصفير: owed 4 points × 2.5 + 10 reward = 20; he holds 22 of the order's cash (200
    // collected, 153 to the store, 25 his) + 5 penalty = 27: he pays the app 7.
    expect(await screen.findByRole('button', { name: 'فواتيري - 7.00 ج.م' })).toBeTruthy();
    expect(await screen.findByRole('button', { name: 'نقاطي 4' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'نوبات عملي' })).toBeTruthy();
    // Support is one row (owner, 2026-12-31).
    expect(screen.getByRole('button', { name: 'مركز المساعدة' })).toBeTruthy();
    for (const name of ['تقديم مقترح', 'تقديم شكوى', 'محادثة الدعم', 'التواصل معنا']) expect(screen.queryByRole('button', { name })).toBeNull();

    await press('فواتيري - 7.00 ج.م');
    expect(await screen.findByLabelText('هتدفع للتطبيق 7.00 ج.م')).toBeTruthy();
    expect(screen.getByText(/^1 طلب من آخر تصفير · /)).toBeTruthy();
    expect(screen.getByText('فلوس التطبيق معاك')).toBeTruthy();
    expect(screen.getByText('22.00 ج.م')).toBeTruthy();
    expect(screen.getByText('نقاط السرعة (4)')).toBeTruthy();
    expect(screen.getAllByText('+ 10.00 ج.م')).toHaveLength(1);
    // The kind, the regulation, the order and the time are read out with it.
    expect(screen.getByLabelText(new RegExp(`^مخالفة: تأخير، تأخير في التوصيل، - 5.00 ج.م، الطلب #${code(delivered)} · `))).toBeTruthy();
    expect(screen.getByLabelText(/^مكافأة: أسرع مندوب، أسرع الأسبوع، \+ 10.00 ج.م، /)).toBeTruthy();
    expect(screen.getByText('التصفيرات اللي فاتت')).toBeTruthy();
    expect(screen.getByLabelText(/^دفعت للتطبيق 20.00 ج.م، 2 طلب، /)).toBeTruthy();
    expect(screen.getByText(new RegExp(`الطلب #${code(delivered)}`))).toBeTruthy();
  });

  it('تقديم شكوى asks "نوع الشكوى": عامة opens the form, طلب سابق opens طلباتى', async () => {
    await renderApp(ROUTES, { initialUrl: '/driver-help' });
    await fireEvent.press(await screen.findByRole('button', { name: 'تقديم شكوى' }));
    expect(await screen.findByText('نوع الشكوى')).toBeTruthy();
    await press('عامة');
    expect(await screen.findByText('احكيلنا حصل إيه')).toBeTruthy();

    await renderApp(ROUTES, { initialUrl: '/driver-help' });
    await fireEvent.press(await screen.findByRole('button', { name: 'تقديم شكوى' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'طلب سابق' }));
    expect(await screen.findByRole('button', { name: 'بحث' })).toBeTruthy();
  });

  it('نقاطي shows the balance, its value, the levels and the orders that earned them', async () => {
    const delivered = await insertOrder('delivered', 4);
    await renderApp(ROUTES, { initialUrl: '/driver-points' });
    expect(await screen.findByLabelText('4 نقطة')).toBeTruthy();
    expect(screen.getByText('قيمتها 10.00 ج.م')).toBeTruthy();
    expect(screen.getByText('حتى 8 دقيقة لكل كم')).toBeTruthy();
    expect(screen.getByLabelText(`توصيل الطلب #${code(delivered)}، +4 نقطة`)).toBeTruthy();
  });

  it('طلباتى: the finished orders with the earning and the totals; the dates search again', async () => {
    const delivered = await insertOrder('delivered');
    const cancelled = await insertOrder('cancelled');
    await insertOrder('out_for_delivery');
    await renderApp(ROUTES, { initialUrl: '/driver-history' });

    expect(await screen.findByText(`الطلب #${code(delivered)}`)).toBeTruthy();
    expect(screen.getByText(`الطلب #${code(cancelled)}`)).toBeTruthy();
    expect(screen.getAllByText(/الطلب #/)).toHaveLength(2);
    expect(screen.getByText('ملغي')).toBeTruthy();
    expect(screen.getByText('تم التوصيل')).toBeTruthy();
    expect(screen.getAllByText('+ 25.00 ج.م')).toHaveLength(1);
    expect(screen.getAllByText('الإجمالي 2 منتج')).toHaveLength(2);
    expect(screen.getByText('اجمالي الأرباح :')).toBeTruthy();
    expect(screen.getByText('25.00 ج.م')).toBeTruthy();

    // Last year, picked the wrong way round (to before from): the days swap round, and nothing this year is in them.
    const year = new Date().getFullYear() - 1;
    await fireEvent.press(screen.getByRole('button', { name: new RegExp('^من ') }));
    await fireEvent(await screen.findByTestId('history-date'), 'onValueChange', {}, new Date(year, 11, 31));
    await press('تأكيد');
    await fireEvent.press(screen.getByRole('button', { name: new RegExp('^إلى ') }));
    await fireEvent(await screen.findByTestId('history-date'), 'onValueChange', {}, new Date(year, 0, 1));
    await press('تأكيد');
    expect(screen.getByRole('button', { name: `من ${year}-12-31` })).toBeTruthy();
    expect(screen.getByRole('button', { name: `إلى ${year}-01-01` })).toBeTruthy();
    // The list stays until بحث.
    expect(screen.getByText(`الطلب #${code(delivered)}`)).toBeTruthy();
    await press('بحث');
    expect(await screen.findByText('مفيش طلبات في الفترة دي')).toBeTruthy();
    expect(screen.getByText('0.00 ج.م')).toBeTruthy();
  });

  it('starts on today, and says "مفيش طلبات في الفترة دي" when the range has none', async () => {
    await renderApp(ROUTES, { initialUrl: '/driver-history' });
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());
    expect(await screen.findByRole('button', { name: `من ${today}` })).toBeTruthy();
    expect(screen.getByRole('button', { name: `إلى ${today}` })).toBeTruthy();
    expect(await screen.findByText('مفيش طلبات في الفترة دي')).toBeTruthy();

    // بحث with the same dates reads them again.
    const delivered = await insertOrder('delivered');
    await press('بحث');
    expect(await screen.findByText(`الطلب #${code(delivered)}`)).toBeTruthy();
  });

  it('opening the order and complaining are separate buttons, so a screen reader reaches both', async () => {
    const delivered = await insertOrder('delivered');
    await renderApp(ROUTES, { initialUrl: '/driver-history' });
    const open = await screen.findByRole('button', { name: `تفاصيل الطلب #${code(delivered)}` });
    expect(within(open).queryByRole('button', { name: `تقديم شكوى عن الطلب #${code(delivered)}` })).toBeNull();
    expect(screen.getByRole('button', { name: `تقديم شكوى عن الطلب #${code(delivered)}` })).toBeTruthy();
  });

  it('تحصيل النقود is only the cash left after the wallet and the points, never "الطلب مدفوع" while some is left', async () => {
    const delivered = await insertOrder('delivered');
    await sql('UPDATE orders SET wallet_paid = 120, points_paid = 30 WHERE id = ?', [delivered]);
    await renderApp(ROUTES, { initialUrl: `/driver-order/${delivered}` });
    expect(await screen.findByText('50.00 ج.م')).toBeTruthy();
    expect(screen.queryByText('الطلب مدفوع')).toBeNull();
  });

  it('a card opens the order without a step button; nothing to collect reads "الطلب مدفوع"', async () => {
    const delivered = await insertOrder('delivered');
    await sql('UPDATE orders SET wallet_paid = total WHERE id = ?', [delivered]);
    await renderApp(ROUTES, { initialUrl: '/driver-history' });
    await fireEvent.press(await screen.findByRole('button', { name: `تفاصيل الطلب #${code(delivered)}` }));

    expect(await screen.findByText('روح استلم من')).toBeTruthy();
    expect(screen.getByText('الطلب مدفوع')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'سلّمت الطلب' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'خارج للتوصيل' })).toBeNull();
  });

  it('تقديم شكوى on a card sends a complaint about that order', async () => {
    const delivered = await insertOrder('delivered');
    await renderApp(ROUTES, { initialUrl: '/driver-history' });
    await fireEvent.press(await screen.findByRole('button', { name: `تقديم شكوى عن الطلب #${code(delivered)}` }));
    expect(await screen.findByText(`احكيلنا حصل إيه في طلب #${code(delivered)}`)).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('الشكوى'), 'المحل اتأخر ساعة في التجهيز');
    await waitFor(() => expect(screen.getByRole('button', { name: 'ابعت' }).props.accessibilityState).toMatchObject({ disabled: false }));
    await press('ابعت');
    await waitFor(async () => {
      expect(await sql('SELECT type, order_id, text FROM tickets WHERE customer_id = ?', [driver])).toEqual([
        { type: 'complaint', order_id: delivered, text: 'المحل اتأخر ساعة في التجهيز' },
      ]);
    });
    expect(await screen.findByText(`الطلب #${code(delivered)}`)).toBeTruthy();
    expect(await screen.findByText('الشكوى اتسجلت وهنتواصل معاك')).toBeTruthy();
  });
});

describe('مركز المساعدة (owner, 2026-12-31; real API)', () => {
  const TOPICS = ['حادث', 'الإسعاف', 'هل أنت في حاجة للمساعدة بخصوص الطلب؟', 'تحويل الطلب', 'استفسارات ومشاكل لا تتعلق بالطلبات', 'مشاكل في التطبيق', 'استفسارات متعلقة بمناوبات العمل', 'طلب استراحة', 'طقس سيئ'];

  it('lists the topics, and the search finds them by other words too', async () => {
    await renderApp(ROUTES, { initialUrl: '/driver-help' });
    expect(await screen.findByText('كيف يمكننا المساعدة؟')).toBeTruthy();
    for (const name of TOPICS) expect(screen.getByRole('button', { name })).toBeTruthy();
    const search = async (words: string) => {
      await fireEvent.changeText(screen.getByLabelText('ابحث عن مشكلتك'), words);
      return TOPICS.filter((name) => screen.queryByRole('button', { name }));
    };
    expect(await search('اسعاف')).toEqual(['الإسعاف']);
    expect(await search('مطر')).toEqual(['طقس سيئ']);
    expect(await search('شيفت')).toEqual(['استفسارات متعلقة بمناوبات العمل']);
    expect(await search('فففف')).toEqual([]);
    expect(screen.getByText('مفيش نتيجة بالكلمة دي')).toBeTruthy();
    await press('محادثة الدعم');
    expect(await screen.findByText('أهلاً بيك في دعم وصّل')).toBeTruthy();
  });

  it('الإسعاف calls 123', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    try {
      await renderApp(ROUTES, { initialUrl: '/driver-help' });
      await fireEvent.press(await screen.findByRole('button', { name: 'الإسعاف' }));
      expect(open).toHaveBeenCalledWith('tel:123');
    } finally {
      open.mockRestore();
    }
  });

  it('a topic opens the chat with its words ready to send, on the order he carries when it is about one', async () => {
    const id = await insertOrder('out_for_delivery');
    await renderApp(ROUTES, { initialUrl: '/driver-help' });
    // His order is known before he taps.
    await waitFor(() => expect(client.getQueryData(['driver', driver, 'orders'])).toHaveLength(1));
    await fireEvent.press(await screen.findByRole('button', { name: 'تحويل الطلب' }));
    expect(await screen.findByDisplayValue('محتاج أحوّل الطلب لمندوب تاني. السبب: ')).toBeTruthy();
    expect(screen.getByText(`عن طلب #${code(id)}`)).toBeTruthy();
    // Nothing is sent until he does.
    expect(await sql('SELECT id FROM support_messages')).toEqual([]);
    await fireEvent.changeText(screen.getByLabelText('اكتب رسالة'), 'محتاج أحوّل الطلب لمندوب تاني. السبب: العجلة عطلت');
    await press('ابعت');
    await waitFor(async () => expect(await sql('SELECT text, order_id FROM support_messages')).toEqual([{ text: 'محتاج أحوّل الطلب لمندوب تاني. السبب: العجلة عطلت', order_id: id }]));
  });

  it('a topic about no order attaches none', async () => {
    await insertOrder('out_for_delivery');
    await renderApp(ROUTES, { initialUrl: '/driver-help' });
    await waitFor(() => expect(client.getQueryData(['driver', driver, 'orders'])).toHaveLength(1));
    await fireEvent.press(await screen.findByRole('button', { name: 'طلب استراحة' }));
    expect(await screen.findByDisplayValue('محتاج استراحة لمدة: ')).toBeTruthy();
    expect(screen.queryByText(/^عن طلب #/)).toBeNull();
  });
});

describe("the delivery man's live chat with the team (B1, items 10 and 11; real API)", () => {
  it('محادثة الدعم in his help center opens the chat with his own ready messages; the team answers', async () => {
    await renderApp(ROUTES, { initialUrl: '/driver/account' });
    await fireEvent.press(await screen.findByRole('button', { name: 'مركز المساعدة' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'محادثة الدعم' }));
    expect(await screen.findByText('أهلاً بيك في دعم وصّل')).toBeTruthy();

    await press('العميل مش بيرد');
    await waitFor(async () => expect(await sql('SELECT party, customer_id FROM support_chats')).toEqual([{ party: 'driver', customer_id: driver }]));
    expect(await sql('SELECT sender, text FROM support_messages')).toEqual([{ sender: 'customer', text: 'العميل مش بيرد' }]);
    expect(within(await screen.findByTestId(/^message-/)).getByText('العميل مش بيرد')).toBeTruthy();
  });

  it('"كلّم الدعم" on his order attaches it to the next message', async () => {
    const id = await insertOrder('out_for_delivery', driver);
    await renderApp(ROUTES, { initialUrl: `/driver-order/${id}` });
    await fireEvent.press(await screen.findByRole('button', { name: 'كلّم الدعم عن الطلب ده' }));
    expect(await screen.findByText(`عن طلب #${code(id)}`)).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('اكتب رسالة'), 'العنوان مش واضح');
    await press('ابعت');
    await waitFor(async () => expect(await sql('SELECT text, order_id FROM support_messages')).toEqual([{ text: 'العنوان مش واضح', order_id: id }]));
  });
});
