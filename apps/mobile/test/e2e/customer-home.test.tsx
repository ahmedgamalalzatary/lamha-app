import AsyncStorage from '@react-native-async-storage/async-storage';
import { type QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { fireEvent, screen, waitFor, within } from 'expo-router/testing-library';
import { Text } from 'react-native';
import { session } from '@/core/auth/session';
import { cartApi } from '@/features/cart/api/cart';
import { HomeScreen } from '@/features/home/screens/HomeScreen';
import { insertCategory, insertMenuItem, insertStore, insertTile } from '../utils/catalog';
import { insertUser, resetDb, signInAs, sql } from '../utils/db';
import { renderApp, testQueryClient } from '../utils/render';

let client: QueryClient;
function Root() {
  return (
    <QueryClientProvider client={client}>
      <Stack screenOptions={{ headerShown: false }} />
    </QueryClientProvider>
  );
}

/** Stand-ins for the routes the tiles open (Phases 6 and 7 build them). */
const Opened = () => <Text>opened</Text>;
const ROUTES = { _layout: Root, 'customer/index': HomeScreen, 'stores/[vertical]': Opened, 'store/[id]': Opened, 'cart/[storeId]': Opened, search: Opened };

let maky: number;

beforeEach(async () => {
  client = testQueryClient();
  await AsyncStorage.clear();
  await session.signOutLocally();
  await resetDb();
  await insertUser('customer', '01554459196');
  maky = await insertStore('Maky');
  await insertTile('توصيلتي مارت', { row: 'fixed', sortOrder: 1, badge: 'سريع', vertical: 'market' });
  await insertTile('المطاعم', { row: 'fixed', sortOrder: 0, vertical: 'restaurant' });
  await insertTile('صيدليات', { row: 'scroll', sortOrder: 1, vertical: 'pharmacy' });
  await insertTile('ماكي - Maky', { row: 'scroll', sortOrder: 0, badge: 'الماكيز', storeId: maky });
  await session.signIn(await signInAs('01554459196'));
});

describe('customer home (contract §8.2; real API)', () => {
  it('shows the tiles in two rows, in the order the admin set, with their badges', async () => {
    await renderApp(ROUTES, { initialUrl: '/customer' });

    const fixed = await screen.findByTestId('tiles-fixed');
    const scroll = screen.getByTestId('tiles-scroll');
    const labels = (row: typeof fixed) => within(row).getAllByRole('button').map((b) => b.props.accessibilityLabel as string);
    expect(labels(fixed)).toEqual(['المطاعم', 'توصيلتي مارت']);
    expect(labels(scroll)).toEqual(['ماكي - Maky', 'صيدليات']);
    expect(within(fixed).getByText('سريع')).toBeTruthy();
    expect(within(scroll).getByText('الماكيز')).toBeTruthy();
  });

  it('shows the delivery header; the search box opens search', async () => {
    await renderApp(ROUTES, { initialUrl: '/customer' });
    expect(await screen.findByText('التوصيل إلى')).toBeTruthy();
    expect(screen.getByText(/ابحث عن/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'بحث' }));
    await waitFor(() => expect(screen).toHavePathname('/search'));
  });

  it("opens a type's store list from its tile", async () => {
    await renderApp(ROUTES, { initialUrl: '/customer' });
    await fireEvent.press(await screen.findByRole('button', { name: 'المطاعم' }));
    await waitFor(() => expect(screen).toHavePathname('/stores/restaurant'));
  });

  it('opens a pinned store from its tile', async () => {
    await renderApp(ROUTES, { initialUrl: '/customer' });
    await fireEvent.press(await screen.findByRole('button', { name: 'ماكي - Maky' }));
    await waitFor(() => expect(screen).toHavePathname(`/store/${maky}`));
  });

  it("draws the blocks in the admin's order and leaves out the hidden ones (H2)", async () => {
    await sql("INSERT INTO home_sections (id, title, background, ink, sort_order) VALUES (4, 'الأكثر طلباً', '#E8A33D', '#262626', 0)");
    await sql('INSERT INTO home_section_stores (section_id, store_id, sort_order) VALUES (4, ?, 0)', [maky]);
    await sql(
      "INSERT INTO home_layout (block_key, sort_order, visible) VALUES ('section:4', 0, true), ('offers', 1, true), ('tiles', 2, true), ('points', 3, true), ('invite', 4, false), ('carousel', 5, true)",
    );
    await renderApp(ROUTES, { initialUrl: '/customer' });
    expect(await screen.findByText('الأكثر طلباً', {}, { timeout: 5000 })).toBeTruthy();
    expect(screen.getAllByTestId(/^home-block-/).map((b) => b.props.testID)).toEqual(['home-block-section:4', 'home-block-offers', 'home-block-tiles', 'home-block-points']);
    expect(screen.queryByText('اربح 300 ج.م عن كل صديق')).toBeNull();
  });

  it("uses the admin's headings and tile titles, keeping the app's own where none is set (H3)", async () => {
    await sql("INSERT INTO home_texts (id, points_title, offers_title, discounts_title) VALUES (1, 'استخدم ووفر', 'وفر على طلبك', 'عروض ليك انت')");
    await renderApp(ROUTES, { initialUrl: '/customer' });
    expect(await screen.findByText('استخدم ووفر', {}, { timeout: 5000 })).toBeTruthy();
    expect(screen.getByText('وفر على طلبك')).toBeTruthy();
    expect(screen.queryByText('العروض والكوبونات')).toBeNull();
    expect(screen.getByRole('button', { name: 'عروض ليك انت' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'استخدم كوبون' })).toBeTruthy();
  });

  it('shows "كل المطاعم" with its chips once the admin switches it on (H5)', async () => {
    await sql("INSERT INTO home_layout (block_key, sort_order, visible) VALUES ('stores', 0, true)");
    await renderApp(ROUTES, { initialUrl: '/customer' });
    expect(await screen.findByText('كل المطاعم', {}, { timeout: 5000 })).toBeTruthy();
    const list = screen.getByTestId('home-block-stores');
    expect(await within(list).findByRole('button', { name: 'Maky' })).toBeTruthy();
    expect(within(list).getByText('1 محل')).toBeTruthy();
    await fireEvent.press(within(list).getByRole('button', { name: 'Maky' }));
    await waitFor(() => expect(screen).toHavePathname(`/store/${maky}`));
  });

  it('says so when "كل المطاعم" has no restaurants, keeping its chips (H5)', async () => {
    await sql("UPDATE stores SET vertical = 'market' WHERE id = ?", [maky]);
    await sql("INSERT INTO home_layout (block_key, sort_order, visible) VALUES ('stores', 0, true)");
    await renderApp(ROUTES, { initialUrl: '/customer' });
    const list = await screen.findByTestId('home-block-stores', {}, { timeout: 5000 });
    expect(await within(list).findByText('مفيش محلات هنا لسه')).toBeTruthy();
    expect(within(list).getAllByRole('button').length).toBeGreaterThan(0);
  });

  it('shows the floating "شوف الفاتورة" bar with what is in the cart once switched on; it opens that cart (H5)', async () => {
    await sql("INSERT INTO home_layout (block_key, sort_order, visible) VALUES ('cartbar', 0, true)");
    const burger = await insertMenuItem(maky, await insertCategory(maky, 'ساندوتشات'), 'برجر', 120);
    await cartApi.add({ productId: burger, quantity: 2, optionIds: [], removedIngredientIds: [] });
    await renderApp(ROUTES, { initialUrl: '/customer' });
    const bar = await screen.findByTestId('home-cart-bar', {}, { timeout: 5000 });
    expect(within(bar).getByText('شوف الفاتورة')).toBeTruthy();
    expect(within(bar).getByText('من Maky')).toBeTruthy();
    expect(await within(bar).findByText('2')).toBeTruthy();
    await fireEvent.press(within(bar).getByRole('button'));
    await waitFor(() => expect(screen).toHavePathname(`/cart/${maky}`));
  });

  it('leaves out a block the admin limited to another zone (H6)', async () => {
    const giza = (await sql<{ insertId: number }>("INSERT INTO zones (name, polygon) VALUES ('الجيزة', '[]')")).insertId;
    await sql('INSERT INTO home_layout (block_key, sort_order, visible, zone_ids) VALUES (?, 0, true, ?)', ['offers', JSON.stringify([giza])]);
    await renderApp(ROUTES, { initialUrl: '/customer' });
    expect(await screen.findByRole('button', { name: 'المطاعم' }, { timeout: 5000 })).toBeTruthy();
    expect(screen.queryByTestId('home-block-offers')).toBeNull();
    expect(screen.getByTestId('home-block-tiles')).toBeTruthy();
  });

  it('shows the invite card with the rewards from the API, and ✕ hides it for good', async () => {
    const first = await renderApp(ROUTES, { initialUrl: '/customer' });
    expect(await screen.findByText('اربح 300 ج.م عن كل صديق')).toBeTruthy();
    expect(screen.getByText('وصديقك يحصل على 25 ج.م فور تسجيله')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'اقفل' }));
    await waitFor(() => expect(screen.queryByText('اربح 300 ج.م عن كل صديق')).toBeNull());
    first.unmount();

    await renderApp(ROUTES, { initialUrl: '/customer' });
    await screen.findByRole('button', { name: 'المطاعم' });
    expect(screen.queryByText('اربح 300 ج.م عن كل صديق')).toBeNull();
  });
  // Keep the invite test last: its second render leaves the router blank for any test after it.
});
