import AsyncStorage from '@react-native-async-storage/async-storage';
import { type QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { fireEvent, screen, waitFor, within } from 'expo-router/testing-library';
import * as ImagePicker from 'expo-image-picker';
import type { ResultSetHeader } from 'mysql2/promise';
import { ToastHost, toast } from '@/components/Toast';
import { session } from '@/core/auth/session';
import { AdminChatScreen } from '@/features/chat/screens/AdminChatScreen';
import { AdminInboxScreen } from '@/features/chat/screens/AdminInboxScreen';
import { HelpScreen } from '@/features/chat/screens/HelpScreen';
import { SupportChatScreen } from '@/features/chat/screens/SupportChatScreen';
import { CustomerOrderScreen } from '@/features/orders/screens/CustomerOrderScreen';
import { chatApi } from '@/features/chat/api/chat';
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
const ROUTES = {
  _layout: Root,
  help: HelpScreen,
  'support-chat': SupportChatScreen,
  'order/[id]': CustomerOrderScreen,
  'admin/support': AdminInboxScreen,
  'admin-chat/[id]': AdminChatScreen,
};

const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));
let customer: number;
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
const chatId = async () => (await sql<{ id: number }[]>('SELECT id FROM support_chats'))[0]!.id;

async function insertOrder(): Promise<number> {
  const res = await sql<ResultSetHeader>(
    `INSERT INTO orders (customer_id, store_id, request_id, status, mode, address_text, note, items_total, delivery_fee, total, payout_option, app_percent, app_share, store_gets, store_from_driver)
     VALUES (?, ?, UUID(), 'delivered', 'delivery', 'شارع 2', '', 170, 30, 200, 'app_share', 10, 17, 153, 153)`,
    [customer, store],
  );
  return res.insertId;
}

beforeEach(async () => {
  client = testQueryClient();
  await AsyncStorage.clear();
  await session.signOutLocally();
  toast.clear();
  await resetDb();
  await insertUser('admin', '01000000001', { firstName: 'سارة' });
  customer = await insertUser('customer', '01554459196', { firstName: 'منى', lastName: 'السيد' });
  store = await insertStore('بطاطس & دوريتوس');
  await insertProduct(store, 'شاورما فراخ', 85);
});

afterEach(async () => {
  await waitFor(() => expect(client.isFetching() + client.isMutating()).toBe(0));
  jest.restoreAllMocks();
});

describe('المساعدة and كلّم الدعم (L12 #15; real API)', () => {
  beforeEach(async () => {
    await session.signIn(await signInAs('01554459196'));
  });

  it('أسئلة بتتكرر come from the dashboard, the first open; another opens on a tap', async () => {
    await sql("INSERT INTO faqs (question, answer, sort_order, active) VALUES ('هل في رسوم خدمة؟', 'لأ.', 1, true), ('أدفع إزاي؟', 'كاش.', 2, true), ('مخفي؟', 'أيوه', 3, false)");
    await renderApp(ROUTES, { initialUrl: '/help' });

    expect(await screen.findByText('أسئلة بتتكرر')).toBeTruthy();
    // The heading shows before the questions arrive from the API: wait for the first one.
    expect((await screen.findByRole('button', { name: 'هل في رسوم خدمة؟' })).props.accessibilityState).toMatchObject({ expanded: true });
    expect(screen.getByText('لأ.')).toBeTruthy();
    expect(screen.queryByText('مخفي؟')).toBeNull();
    await press('أدفع إزاي؟');
    expect(await screen.findByText('كاش.')).toBeTruthy();
    expect(screen.queryByText('لأ.')).toBeNull();
  });

  it('opens the chat, sends a ready message, and sees the team\'s answer, which is then read', async () => {
    await renderApp(ROUTES, { initialUrl: '/help' });
    await fireEvent.press(await screen.findByRole('button', { name: 'كلّم الدعم دلوقتي' }));
    expect(await screen.findByText('أهلاً بيك في دعم وصّل')).toBeTruthy();

    await press('فين طلبي؟');
    await waitFor(async () => expect(await sql('SELECT sender, text FROM support_messages')).toEqual([{ sender: 'customer', text: 'فين طلبي؟' }]));
    expect(within(await screen.findByTestId(/^message-/)).getByText('فين طلبي؟')).toBeTruthy();

    await apiAs('01000000001', `/admin/support/chats/${await chatId()}/messages`, 'POST', { text: 'طلبك في الطريق' });
    await client.invalidateQueries();
    expect(await screen.findByText('طلبك في الطريق')).toBeTruthy();
    await waitFor(async () => expect((await sql<{ n: number }[]>('SELECT customer_unread AS n FROM support_chats'))[0]!.n).toBe(0));
  });

  it('المساعدة shows how many answers wait unread', async () => {
    await apiAs('01554459196', '/me/support/chat/messages', 'POST', { text: 'سلام' });
    await apiAs('01000000001', `/admin/support/chats/${await chatId()}/messages`, 'POST', { text: 'أهلاً' });
    await renderApp(ROUTES, { initialUrl: '/help' });
    expect(await screen.findByRole('button', { name: 'كلّم الدعم دلوقتي، 1 رسالة جديدة' })).toBeTruthy();
  });

  it('"كلّم الدعم" on an order attaches it to the next message; it can be removed', async () => {
    const id = await insertOrder();
    await renderApp(ROUTES, { initialUrl: `/order/${id}` });
    await fireEvent.press(await screen.findByRole('button', { name: 'كلّم الدعم عن الطلب ده' }));
    expect(await screen.findByText(`عن طلب #${100000 + id}`)).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText('اكتب رسالة'), 'الأكل وصل بارد');
    await press('ابعت');
    await waitFor(async () => expect(await sql('SELECT text, order_id FROM support_messages')).toEqual([{ text: 'الأكل وصل بارد', order_id: id }]));
    // Sent once with the order; the next message goes without it.
    await waitFor(() => expect(screen.queryByRole('button', { name: 'شيل الطلب' })).toBeNull());
    expect(within(await screen.findByTestId(/^message-/)).getByText(`عن طلب #${100000 + id}`)).toBeTruthy();
  });

  it('sends a photo from the gallery', async () => {
    jest.spyOn(ImagePicker, 'requestMediaLibraryPermissionsAsync').mockResolvedValue({ granted: true } as ImagePicker.MediaLibraryPermissionResponse);
    jest
      .spyOn(ImagePicker, 'launchImageLibraryAsync')
      .mockResolvedValue({ canceled: false, assets: [{ uri: 'file:///bill.png', base64: 'iVBORw0KGgo=', width: 1, height: 1 }] } as ImagePicker.ImagePickerResult);
    // The photo's bytes only send from a phone (photoForm); the message itself goes to the real API.
    jest.spyOn(supportApi, 'upload').mockResolvedValue({ url: '/uploads/requests/0b6f7f2e-1c1d-4c55-9a31-2b8f0d9c7e11.jpg' });
    await renderApp(ROUTES, { initialUrl: '/support-chat' });
    await fireEvent.press(await screen.findByRole('button', { name: 'ضيف صورة' }));
    expect(await screen.findByRole('button', { name: 'شيل الصورة' })).toBeTruthy();
    await press('ابعت');
    await waitFor(async () =>
      expect(await sql('SELECT text, photos FROM support_messages')).toEqual([{ text: '', photos: ['/uploads/requests/0b6f7f2e-1c1d-4c55-9a31-2b8f0d9c7e11.jpg'] }]),
    );
  });

  it('a closed chat says so; writing again opens it', async () => {
    await apiAs('01554459196', '/me/support/chat/messages', 'POST', { text: 'شكراً' });
    await apiAs('01000000001', `/admin/support/chats/${await chatId()}`, 'PATCH', { status: 'closed' });
    await renderApp(ROUTES, { initialUrl: '/support-chat' });
    expect(await screen.findByText('المحادثة دي اتقفلت. لو محتاج حاجة تانية اكتبلنا.')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('اكتب رسالة'), 'سؤال كمان');
    await press('ابعت');
    await waitFor(() => expect(screen.queryByText('المحادثة دي اتقفلت. لو محتاج حاجة تانية اكتبلنا.')).toBeNull());
    expect(await sql('SELECT status FROM support_chats')).toEqual([{ status: 'open' }]);
  });
});

describe('الدعم in the admin app (L12 #15; real API)', () => {
  beforeEach(async () => {
    await apiAs('01554459196', '/me/support/chat/messages', 'POST', { text: 'فين طلبي؟' });
    await session.signIn(await signInAs('01000000001'));
  });

  it('lists the waiting chat, opens it (read), answers, and closes it', async () => {
    await renderApp(ROUTES, { initialUrl: '/admin/support' });
    expect(await screen.findByText('1 بانتظار الرد')).toBeTruthy();
    const row = await screen.findByTestId('chat-منى السيد');
    expect(within(row).getByText('فين طلبي؟')).toBeTruthy();
    expect(within(row).getByText('1')).toBeTruthy();

    await fireEvent.press(row);
    expect(await screen.findByText('01554459196')).toBeTruthy();
    await waitFor(async () => expect((await sql<{ n: number }[]>('SELECT admin_unread AS n FROM support_chats'))[0]!.n).toBe(0));

    await fireEvent.changeText(screen.getByLabelText('اكتب رسالة'), 'طلبك في الطريق');
    await press('ابعت');
    await waitFor(async () => expect(await sql("SELECT text FROM support_messages WHERE sender = 'admin'")).toEqual([{ text: 'طلبك في الطريق' }]));

    await press('إغلاق المحادثة');
    expect(await screen.findByText('المحادثة مغلقة • أي رسالة جديدة تعيد فتحها')).toBeTruthy();
    expect(await sql('SELECT status FROM support_chats')).toEqual([{ status: 'closed' }]);
    expect(screen.getByRole('button', { name: 'إعادة فتح' })).toBeTruthy();
  });

  it("a store's chat goes by the store's name, with its partner's name and phone", async () => {
    const partner = await insertUser('partner', '01000000002', { firstName: 'كريم', lastName: 'حسن' });
    await sql('UPDATE users SET store_id = ? WHERE id = ?', [store, partner]);
    await apiAs('01000000002', '/me/support/chat/messages', 'POST', { text: 'العميل مش بيرد' });
    await renderApp(ROUTES, { initialUrl: '/admin/support' });
    await fireEvent.press(await screen.findByTestId('chat-بطاطس & دوريتوس (متجر)'));
    expect(await screen.findByText('كريم حسن · 01000000002')).toBeTruthy();
  });

  it('closed chats sit under مغلقة', async () => {
    await apiAs('01000000001', `/admin/support/chats/${await chatId()}`, 'PATCH', { status: 'closed' });
    await renderApp(ROUTES, { initialUrl: '/admin/support' });
    expect(await screen.findByText('لا توجد محادثات مفتوحة')).toBeTruthy();
    await fireEvent.press(screen.getByRole('tab', { name: 'مغلقة' }));
    expect(await screen.findByTestId('chat-منى السيد')).toBeTruthy();
  });
  it('answers with a photo from the gallery, as the dashboard can (owner, 2026-12-20)', async () => {
    jest.spyOn(ImagePicker, 'requestMediaLibraryPermissionsAsync').mockResolvedValue({ granted: true } as ImagePicker.MediaLibraryPermissionResponse);
    jest
      .spyOn(ImagePicker, 'launchImageLibraryAsync')
      .mockResolvedValue({ canceled: false, assets: [{ uri: 'file:///receipt.png', base64: 'iVBORw0KGgo=', width: 1, height: 1 }] } as ImagePicker.ImagePickerResult);
    // The photo's bytes only send from a phone (photoForm); the answer itself goes to the real API.
    jest.spyOn(chatApi, 'adminUpload').mockResolvedValue({ url: '/uploads/requests/7c0e2a91-4b7d-4f3e-9d58-1a2b3c4d5e6f.jpg' });
    await renderApp(ROUTES, { initialUrl: `/admin-chat/${await chatId()}` });
    await fireEvent.press(await screen.findByRole('button', { name: 'ضيف صورة' }));
    expect(await screen.findByRole('button', { name: 'شيل الصورة' })).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('اكتب رسالة'), 'دي الفاتورة');
    await press('ابعت');
    await waitFor(async () =>
      expect(await sql("SELECT text, photos FROM support_messages WHERE sender = 'admin'")).toEqual([
        { text: 'دي الفاتورة', photos: ['/uploads/requests/7c0e2a91-4b7d-4f3e-9d58-1a2b3c4d5e6f.jpg'] },
      ]),
    );
  });
});
