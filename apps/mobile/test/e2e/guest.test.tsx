import AsyncStorage from '@react-native-async-storage/async-storage';
import { type QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { fireEvent, screen, waitFor } from 'expo-router/testing-library';
import type { ResultSetHeader } from 'mysql2/promise';
import { Text } from 'react-native';
import Account from '@/app/customer/account';
import Orders from '@/app/customer/orders';
import Index from '@/app/index';
import { ToastHost, toast } from '@/components/Toast';
import { session, useSession } from '@/core/auth/session';
import { resetOnboarding, useOnboarding } from '@/core/onboarding';
import { resetChosenAddresses } from '@/features/addresses/hooks/chosen-address';
import { AreaScreen } from '@/features/auth/screens/AreaScreen';
import { PhoneScreen } from '@/features/auth/screens/PhoneScreen';
import { SignInScreen } from '@/features/auth/screens/SignInScreen';
import { WelcomeScreen } from '@/features/auth/screens/WelcomeScreen';
import { cartApi } from '@/features/cart/api/cart';
import { mergeGuestCarts, useGuestCarts } from '@/features/cart/api/guest-cart';
import { ApiRequestError } from '@/core/api/client';
import { CartScreen } from '@/features/cart/screens/CartScreen';
import { MyCartsScreen } from '@/features/cart/screens/MyCartsScreen';
import { HomeScreen } from '@/features/home/screens/HomeScreen';
import { StoresScreen } from '@/features/stores/screens/StoresScreen';
import { insertMenuItem, insertCategory, insertStore } from '../utils/catalog';
import { insertUser, PASSWORD, resetDb, sql } from '../utils/db';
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
  index: Index,
  welcome: WelcomeScreen,
  'sign-in/index': PhoneScreen,
  'sign-in/password': SignInScreen,
  area: AreaScreen,
  'customer/index': HomeScreen,
  'customer/cart': MyCartsScreen,
  'customer/orders': Orders,
  'customer/account': Account,
  'stores/[vertical]': StoresScreen,
  'cart/[storeId]': CartScreen,
  checkout: () => <Text>checkout page</Text>,
};

const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));
const zone = async (name: string) => (await sql<ResultSetHeader>('INSERT INTO zones (name, polygon) VALUES (?, ?)', [name, '[]'])).insertId;
let hadaqa: number;
let masalla: number;
let shawarma: number;
let chicken: number;

beforeEach(async () => {
  client = testQueryClient();
  await AsyncStorage.clear();
  await session.signOutLocally();
  await resetOnboarding();
  useGuestCarts.setState({ carts: {} });
  resetChosenAddresses();
  toast.clear();
  await resetDb();
  hadaqa = await zone('الحادقة');
  masalla = await zone('المسلة');
  shawarma = await insertStore('شاورما الساقية');
  const koshary = await insertStore('كشري التحرير');
  await sql('UPDATE stores SET zone_id = ? WHERE id = ?', [hadaqa, shawarma]);
  await sql('UPDATE stores SET zone_id = ? WHERE id = ?', [masalla, koshary]);
  chicken = await insertMenuItem(shawarma, await insertCategory(shawarma, 'سندوتشات'), 'شاورما فراخ', 85);
});

afterEach(async () => {
  await waitFor(() => expect(client.isFetching() + client.isMutating()).toBe(0));
});

describe('browsing without an account (L8 #17; real API)', () => {
  it('the first launch: slides, then "اتفرج على المحلات من غير حساب", the area, and the home with it', async () => {
    await renderApp(ROUTES, { initialUrl: '/' });
    expect(await screen.findByText('اللي تشوفه هو اللي تدفعه')).toBeTruthy();
    await press('تخطي');
    // The phone step opens on its picture wall (owner's reference, image 51).
    expect(await screen.findByRole('button', { name: 'كمّل برقم الموبايل' })).toBeTruthy();
    await press('اتفرج على المحلات من غير حساب');

    expect(await screen.findByRole('header', { name: 'نوصلك فين؟' })).toBeTruthy();
    await fireEvent.press(await screen.findByRole('radio', { name: 'المسلة' }));
    await press('يلا نطلب');
    await waitFor(() => expect(screen).toHavePathname('/customer'));
    expect(await screen.findByText('المسلة')).toBeTruthy();
    expect(useOnboarding.getState()).toMatchObject({ introSeen: true, zone: { id: masalla, name: 'المسلة' } });
    // No points, wallet or invite for a guest; the greeting has no name.
    expect(screen.queryByText('نقاطي')).toBeNull();
    expect(screen.getByText('صباح الفل 👋')).toBeTruthy();
  });

  it('the next launch skips the slides; the lists show the picked area only', async () => {
    useOnboarding.setState({ introSeen: true, zone: { id: hadaqa, name: 'الحادقة' } });
    await renderApp(ROUTES, { initialUrl: '/' });
    await waitFor(() => expect(screen).toHavePathname('/customer'));
    await renderApp(ROUTES, { initialUrl: '/stores/restaurant' });
    expect(await screen.findByRole('button', { name: 'شاورما الساقية' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'كشري التحرير' })).toBeNull();
  });

  it('طلباتي and حسابي ask a guest to sign in', async () => {
    await renderApp(ROUTES, { initialUrl: '/customer/orders' });
    expect(await screen.findByText('طلباتك بتظهر هنا بعد ما تسجّل دخولك.')).toBeTruthy();
    await renderApp(ROUTES, { initialUrl: '/customer/account' });
    expect(await screen.findByText('سجّل دخولك عشان تشوف حسابك ومحفظتك ونقاطك.')).toBeTruthy();
    await press('سجّل دخول');
    expect(await screen.findByRole('button', { name: 'كمّل برقم الموبايل' })).toBeTruthy();
  });

  it('a cart read still on its way never brings back a cart deleted or changed meanwhile', async () => {
    await cartApi.add({ productId: chicken, quantity: 1, optionIds: [], removedIngredientIds: [], note: '' });
    const reading = cartApi.get(shawarma);
    await cartApi.clearStore(shawarma);
    expect((await reading).cart?.lines).toHaveLength(1);
    expect(useGuestCarts.getState().carts[shawarma]).toBeUndefined();

    await cartApi.add({ productId: chicken, quantity: 1, optionIds: [], removedIngredientIds: [], note: '' });
    const again = cartApi.get(shawarma);
    await cartApi.adjust(shawarma * 1000 + 1, 1);
    await again;
    expect(useGuestCarts.getState().carts[shawarma]?.lines[0]?.quantity).toBe(2);
  });

  it('joining the account: a line the store refused is left out, one that failed for now stays on the phone for the next try', async () => {
    const line = (productId: number) => ({ productId, quantity: 1, optionIds: [], removedIngredientIds: [], note: '' });
    useGuestCarts.setState({
      carts: { [shawarma]: { store: { id: shawarma, name: 'شاورما الساقية', logo: null }, lines: [line(1), line(2), line(3)], note: '', mode: 'delivery', at: 1 } },
    });
    const add = async (l: { productId: number }) => {
      if (l.productId === 2) throw new ApiRequestError(409, 'gone', 'CART_ITEM_UNAVAILABLE');
      if (l.productId === 3) throw new ApiRequestError(503, 'busy');
      return { cart: null };
    };
    expect(await mergeGuestCarts(add as never, async () => ({ cart: null }))).toBe(1);
    expect(useGuestCarts.getState().carts[shawarma]?.lines.map((l) => l.productId)).toEqual([3]);

    expect(await mergeGuestCarts(async () => ({ cart: null }), async () => ({ cart: null }))).toBe(0);
    expect(useGuestCarts.getState().carts).toEqual({});
  });

  it('a join stops when the account changes: the rest stays on the phone, never in the next account (review #11)', async () => {
    const line = (productId: number) => ({ productId, quantity: 1, optionIds: [], removedIngredientIds: [], note: '' });
    useGuestCarts.setState({
      carts: { [shawarma]: { store: { id: shawarma, name: 'شاورما الساقية', logo: null }, lines: [line(1), line(2), line(3)], note: '', mode: 'delivery', at: 1 } },
    });
    const sent: number[] = [];
    const add = async (l: { productId: number }) => {
      sent.push(l.productId);
      // Someone signs out while the first line is on its way.
      if (l.productId === 1) await session.signOutLocally();
      return { cart: null };
    };
    await mergeGuestCarts(add as never, async () => ({ cart: null }));
    expect(sent).toEqual([1]);
    expect(useGuestCarts.getState().carts[shawarma]?.lines.map((l) => l.productId)).toEqual([2, 3]);
  });

  it('a join asked for by the next account while the last one runs follows it, and brings in what that one left', async () => {
    const line = (productId: number) => ({ productId, quantity: 1, optionIds: [], removedIngredientIds: [], note: '' });
    useGuestCarts.setState({
      carts: { [shawarma]: { store: { id: shawarma, name: 'شاورما الساقية', logo: null }, lines: [line(1), line(2), line(3)], note: '', mode: 'delivery', at: 1 } },
    });
    const first: number[] = [];
    const next: number[] = [];
    let following: Promise<number> | undefined;
    const add = async (l: { productId: number }) => {
      first.push(l.productId);
      // The account changes while the first line is on its way, and the next one asks for its join.
      if (l.productId === 1) {
        await session.signOutLocally();
        const addNext = async (n: { productId: number }) => {
          next.push(n.productId);
          return { cart: null };
        };
        following = mergeGuestCarts(addNext as never, async () => ({ cart: null }));
      }
      return { cart: null };
    };
    await mergeGuestCarts(add as never, async () => ({ cart: null }));
    await following;
    expect(first).toEqual([1]);
    expect(next).toEqual([2, 3]);
    expect(useGuestCarts.getState().carts).toEqual({});
  });

  it("a guest's cart lives on the phone; at checkout they sign in, and it joins the account's cart", async () => {
    await insertUser('customer', '01554459196');
    await cartApi.add({ productId: chicken, quantity: 2, optionIds: [], removedIngredientIds: [], note: 'حار' });
    await cartApi.add({ productId: chicken, quantity: 1, optionIds: [], removedIngredientIds: [], note: 'حار' });
    expect((await sql<unknown[]>('SELECT id FROM carts')).length).toBe(0);

    await renderApp(ROUTES, { initialUrl: '/customer/cart' });
    await fireEvent.press(await screen.findByRole('button', { name: 'شاورما الساقية, 1 أصناف' }));
    expect((await screen.findAllByText('255.00 ج.م')).length).toBeGreaterThan(0);
    await press('كمّل للدفع');

    expect(await screen.findByRole('header', { name: 'أهلاً بيك' })).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('رقم الهاتف'), '01554459196');
    await press('كمّل');
    await fireEvent.changeText(await screen.findByLabelText('كلمة المرور'), PASSWORD);
    await press('سجل الدخول');

    expect(await screen.findByText('checkout page')).toBeTruthy();
    expect(screen).toHaveSearchParams({ storeId: String(shawarma) });
    expect(useSession.getState().status).toBe('signedIn');
    const lines = await sql<{ quantity: number; note: string }[]>('SELECT quantity, note FROM cart_lines');
    expect(lines).toEqual([{ quantity: 3, note: 'حار' }]);
    expect(useGuestCarts.getState().carts).toEqual({});
  });
});
