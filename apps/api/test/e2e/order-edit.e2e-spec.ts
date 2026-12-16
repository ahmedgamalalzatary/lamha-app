import type { INestApplication } from '@nestjs/common';
import type { ResultSetHeader } from 'mysql2/promise';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { createTestApp, pushOutbox } from '../utils/app.js';
import { insertCategory, insertProduct, insertStore, linkPartner } from '../utils/catalog.js';
import { insertUser, resetDb, setPermissions, sql } from '../utils/db.js';

const PASSWORD = 'secret123';
type Auth = { Authorization: string };

/** C2b (item 9): the admin edits a live order; every money figure follows, the excess goes back. */
describe('the admin edits an order (e2e, C2b)', () => {
  let app: INestApplication<App>;
  const http = () => request(app.getHttpServer());
  let admin: Auth;
  let staff: Auth;
  let staffId: number;
  let customer: number;
  let store: number;
  let otherStore: number;
  let shawarma: number;
  let kofta: number;
  let salad: number;
  let foreign: number;

  const signIn = async (phone: string) => ({
    Authorization: `Bearer ${(await http().post('/v1/auth/login').send({ phone, password: PASSWORD }).expect(201)).body.accessToken}`,
  });
  const edit = (id: number, body: object, as = admin) => http().patch(`/v1/admin/orders/${id}`).set(as).send(body);

  /**
   * A delivery of 2 shawarma (50) and 1 kofta (70): items 170, fee 30, total 200. The wallet paid 50
   * (20 of it invite money) and 100 points paid 10; the rest is cash.
   */
  async function insertOrder(status = 'preparing', values: { driver?: number | null; paid?: boolean; mode?: string } = {}) {
    const paid = values.paid ?? true;
    const res = await sql<ResultSetHeader>(
      `INSERT INTO orders (customer_id, store_id, driver_id, request_id, status, mode, note, items_total, delivery_fee, total, payout_option, app_percent, app_share, store_gets, store_from_driver,
         wallet_paid, invite_paid, points_spent, points_paid, points_earned, address_text, phone, lat, lng, distance_km, driver_fee)
       VALUES (?, ?, ?, UUID(), ?, ?, '', 170, 30, 200, 'app_share', 10, 17, 153, 153, ?, ?, ?, ?, 16, 'شارع النيل', '01554459196', 29.3205, 30.8364, 2.7, ?)`,
      [customer, store, values.driver ?? null, status, values.mode ?? 'delivery', paid ? 50 : 0, paid ? 20 : 0, paid ? 100 : 0, paid ? 10 : 0, values.driver ? 30 : null],
    );
    const id = res.insertId;
    const line = async (product: number, name: string, price: number, quantity: number) =>
      (
        await sql<ResultSetHeader>(
          `INSERT INTO order_lines (order_id, product_id, name, options, removed_ingredients, option_ids, removed_ingredient_ids, unit_price, quantity, app_percent, app_share)
           VALUES (?, ?, ?, '[]', '[]', '[]', '[]', ?, ?, 10, ?)`,
          [id, product, name, price, quantity, price * quantity * 0.1],
        )
      ).insertId;
    const lines = { shawarma: await line(shawarma, 'شاورما', 50, 2), kofta: await line(kofta, 'كفتة', 70, 1) };
    if (paid) {
      // The invite money it used: two credits, the newer one used last.
      for (const [amount, ago] of [
        [10, 2],
        [10, 1],
      ] as const) {
        const credit = (
          await sql<ResultSetHeader>(
            "INSERT INTO invite_credits (user_id, kind, invite_id, amount, `left`, per_order, created_at) VALUES (?, 'welcome', 1, 10, 0, NULL, UTC_TIMESTAMP() - INTERVAL ? DAY)",
            [customer, ago],
          )
        ).insertId;
        await sql('INSERT INTO invite_credit_uses (order_id, credit_id, amount) VALUES (?, ?, ?)', [id, credit, amount]);
      }
    }
    return { id, lines };
  }
  const balances = async () => (await sql<{ wallet_balance: string; points_balance: number }[]>('SELECT wallet_balance, points_balance FROM users WHERE id = ?', [customer]))[0]!;
  const order = async (id: number) =>
    (
      await sql<Record<string, string | number | null>[]>(
        'SELECT items_total, delivery_fee, service_fee, admin_discount, total, wallet_paid, invite_paid, points_spent, points_paid, points_earned, app_share, store_gets, store_from_driver, driver_fee, distance_km, address_text, note, tip FROM orders WHERE id = ?',
        [id],
      )
    )[0]!;
  const token = (user: number, name: string) => sql("INSERT INTO push_tokens (user_id, token, channels) VALUES (?, ?, 'default,ring')", [user, `ExponentPushToken[${name}]`]);

  beforeAll(async () => {
    app = await createTestApp();
  });
  beforeEach(async () => {
    await resetDb();
    pushOutbox.length = 0;
    await insertUser('admin', '01000000001', PASSWORD);
    staffId = await insertUser('admin', '01000000009', PASSWORD);
    customer = await insertUser('customer', '01554459196', PASSWORD);
    admin = await signIn('01000000001');
    staff = await signIn('01000000009');
    store = await insertStore({ name: 'شاورما الساقية' });
    await sql('UPDATE stores SET lat = 29.3, lng = 30.82 WHERE id = ?', [store]);
    const category = await insertCategory(store);
    shawarma = await insertProduct(store, category, 'شاورما', 50);
    kofta = await insertProduct(store, category, 'كفتة', 70);
    salad = await insertProduct(store, category, 'سلطة', 40);
    otherStore = await insertStore({ name: 'بيتزا' });
    foreign = await insertProduct(otherStore, await insertCategory(otherStore), 'بيتزا', 90);
    await linkPartner(await insertUser('partner', '01000000002', PASSWORD), store);
  });
  afterAll(async () => {
    await app.close();
  });

  it('changes the items: totals, shares and lines follow; the customer and the store are told; the audit keeps before and after', async () => {
    const { id, lines } = await insertOrder('preparing', { paid: false });
    await token(customer, 'customer');
    const [partner] = await sql<{ id: number }[]>("SELECT id FROM users WHERE role = 'partner'");
    await token(partner!.id, 'store');

    const res = await edit(id, { lines: [{ lineId: lines.shawarma, quantity: 3 }, { productId: salad, quantity: 1, optionIds: [], removedIngredientIds: [], note: 'من غير طحينة' }] }).expect(200);
    expect(res.body.before).toMatchObject({ itemsTotal: 170, total: 200 });
    expect(res.body.after).toMatchObject({ itemsTotal: 190, deliveryFee: 30, total: 220, appShare: 19, storeGets: 171, cashDue: 220 });
    expect(await order(id)).toMatchObject({ items_total: '190.00', total: '220.00', app_share: '19.00', store_gets: '171.00', store_from_driver: '171.00', points_earned: 19 });
    expect(await sql('SELECT product_id, name, unit_price, quantity, note, app_share FROM order_lines WHERE order_id = ? ORDER BY id', [id])).toEqual([
      { product_id: shawarma, name: 'شاورما', unit_price: '50.00', quantity: 3, note: '', app_share: '15.00' },
      { product_id: salad, name: 'سلطة', unit_price: '40.00', quantity: 1, note: 'من غير طحينة', app_share: '4.00' },
    ]);

    await expect.poll(() => pushOutbox.map((p) => p.to).sort()).toEqual(['ExponentPushToken[customer]', 'ExponentPushToken[store]']);
    expect(pushOutbox.find((p) => p.to === 'ExponentPushToken[customer]')).toMatchObject({ title: 'الطلب اتعدل', data: { path: `/order/${id}` } });
    expect(pushOutbox.find((p) => p.to === 'ExponentPushToken[customer]')!.body).toContain('220');
    expect(pushOutbox.find((p) => p.to === 'ExponentPushToken[store]')).toMatchObject({ title: 'الطلب اتعدل', data: { path: `/partner-order/${id}` } });

    const log = (await http().get('/v1/admin/audit').set(admin).expect(200)).body.entries;
    expect(log[0]).toMatchObject({ action: 'order.edit', details: { before: { total: 200 }, after: { total: 220 } } });
  });

  it('a lower total gives back the points first, as points, then the wallet money, the newest invite money first', async () => {
    const { id, lines } = await insertOrder();
    // Total 30 + 50 = 80: the wallet's 50 stays, 30 is left for the points (all 100 of them stay).
    await edit(id, { lines: [{ lineId: lines.shawarma, quantity: 1 }] }).expect(200);
    expect(await order(id)).toMatchObject({ total: '80.00', wallet_paid: '50.00', points_spent: 100 });
    expect(await balances()).toEqual({ wallet_balance: '0.00', points_balance: 0 });

    // 80 less a 40 discount = 40: the wallet keeps 40, 10 back (the newest invite money first); every point back.
    const res = await edit(id, { adminDiscount: 40 }).expect(200);
    expect(res.body.back).toEqual({ wallet: 10, points: 100 });
    expect(await order(id)).toMatchObject({ total: '40.00', admin_discount: '40.00', wallet_paid: '40.00', invite_paid: '10.00', points_spent: 0, points_paid: '0.00' });
    expect(await balances()).toEqual({ wallet_balance: '10.00', points_balance: 100 });
    expect(await sql('SELECT `left` FROM invite_credits WHERE user_id = ? ORDER BY id', [customer])).toEqual([{ left: '0.00' }, { left: '10.00' }]);
    expect(await sql('SELECT COUNT(*) AS n FROM invite_credit_uses WHERE order_id = ?', [id])).toEqual([{ n: 1 }]);
    expect(await sql("SELECT reason, amount, order_id FROM wallet_transactions WHERE user_id = ? AND kind = 'add'", [customer])).toEqual([{ reason: 'refund', amount: '10.00', order_id: id }]);
    expect(await sql("SELECT reason, points, order_id FROM points_transactions WHERE user_id = ? AND kind = 'add'", [customer])).toEqual([{ reason: 'refund', points: 100, order_id: id }]);
  });

  it('a new spot prices the delivery again, and the captain is paid and told the new figures', async () => {
    const driver = await insertUser('driver', '01000000003', PASSWORD);
    await sql('INSERT INTO drivers (user_id) VALUES (?)', [driver]);
    await token(driver, 'driver');
    const { id } = await insertOrder('ready', { driver, paid: false });
    // Two tiers, the store on the table: about 8 km away is the second row.
    await sql('INSERT INTO delivery_tiers (from_km, to_km, client_fee, discount, service_fee, driver_amount, sort) VALUES (0, 3, 15, NULL, 2, 12, 0), (3, 10, 35, 5, 3, 25, 1)');
    await sql('UPDATE stores SET uses_tiers = TRUE WHERE id = ?', [store]);

    const res = await edit(id, { address: { text: 'شارع بعيد', phone: '01554459199', lat: 29.36, lng: 30.87 } }).expect(200);
    expect(res.body.after).toMatchObject({ deliveryFee: 30, serviceFee: 3, total: 203, driverFee: 25 });
    expect(await order(id)).toMatchObject({ delivery_fee: '30.00', service_fee: '3.00', driver_fee: '25.00', address_text: 'شارع بعيد' });
    expect(Number((await order(id)).distance_km)).toBeGreaterThan(3);
    await expect.poll(() => pushOutbox.map((p) => p.to)).toContain('ExponentPushToken[driver]');
    expect(pushOutbox.find((p) => p.to === 'ExponentPushToken[driver]')).toMatchObject({ title: 'الطلب اتعدل', data: { path: `/driver-order/${id}` } });
  });

  it("the admin's own fee, tip, note and discount; a discount over the bill is refused", async () => {
    const { id } = await insertOrder('pending_review', { paid: false });
    await edit(id, { deliveryFee: 10, tip: 5, note: 'كلم العميل', adminDiscount: 20 }).expect(200);
    expect(await order(id)).toMatchObject({ delivery_fee: '10.00', tip: '5.00', note: 'كلم العميل', admin_discount: '20.00', total: '160.00', store_gets: '153.00' });
    // A later edit keeps the admin's fee while the spot stays.
    await edit(id, { tip: 0 }).expect(200);
    expect(await order(id)).toMatchObject({ delivery_fee: '10.00', total: '160.00' });
    expect((await edit(id, { adminDiscount: 181 }).expect(422)).body.code).toBe('ORDER_EDIT_DISCOUNT');
    expect(await order(id)).toMatchObject({ admin_discount: '20.00' });
  });

  it('the preview runs the same edit and saves nothing', async () => {
    const { id, lines } = await insertOrder();
    const res = await http().post(`/v1/admin/orders/${id}/preview`).set(admin).send({ lines: [{ lineId: lines.kofta, quantity: 1 }] }).expect(200);
    expect(res.body.after).toMatchObject({ itemsTotal: 70, total: 100 });
    expect(await order(id)).toMatchObject({ total: '200.00', wallet_paid: '50.00' });
    expect(await sql('SELECT COUNT(*) AS n FROM order_lines WHERE order_id = ?', [id])).toEqual([{ n: 2 }]);
    expect(await balances()).toEqual({ wallet_balance: '0.00', points_balance: 0 });
    expect(pushOutbox).toEqual([]);
  });

  it('the edit form starts from the order as it is', async () => {
    const { id, lines } = await insertOrder();
    const form = (await http().get(`/v1/admin/orders/${id}/edit`).set(admin).expect(200)).body;
    expect(form).toMatchObject({ id, storeId: store, mode: 'delivery', editable: true, hasLines: true, deliveryFee: 30, adminDiscount: 0, tipAllowed: true, money: { total: 200, walletPaid: 50, pointsPaid: 10, cashDue: 140 } });
    expect(form.lines.map((l: { lineId: number; quantity: number }) => [l.lineId, l.quantity])).toEqual([
      [lines.shawarma, 2],
      [lines.kofta, 1],
    ]);
    expect(form.address).toMatchObject({ text: 'شارع النيل', phone: '01554459196' });
  });

  it('refuses what cannot be edited', async () => {
    const { id: done } = await insertOrder('delivered');
    expect((await edit(done, { tip: 5 }).expect(409)).body.code).toBe('ORDER_EDIT_CLOSED');
    expect((await http().get(`/v1/admin/orders/${done}/edit`).set(admin).expect(200)).body.editable).toBe(false);

    const { id } = await insertOrder();
    expect((await edit(id, { lines: [{ productId: foreign, quantity: 1 }] }).expect(422)).body.code).toBe('ORDER_EDIT_PRODUCT');
    expect((await edit(id, { lines: [{ lineId: 999_999, quantity: 1 }] }).expect(422)).body.code).toBe('ORDER_EDIT_PRODUCT');
    await edit(id, {}).expect(400);
    await edit(id, { lines: [] }).expect(400);

    const { id: pickup } = await insertOrder('preparing', { mode: 'pickup', paid: false });
    expect((await edit(pickup, { address: { text: 'شارع', phone: '01554459196', lat: 29.3, lng: 30.8 } }).expect(422)).body.code).toBe('ORDER_EDIT_ADDRESS');

    await edit(999_999, { tip: 5 }).expect(404);
  });

  it('needs orders.update', async () => {
    const { id } = await insertOrder();
    await setPermissions(staffId, ['orders.read']);
    await edit(id, { tip: 5 }, staff).expect(403);
    await http().post(`/v1/admin/orders/${id}/preview`).set(staff).send({ tip: 5 }).expect(403);
    await http().get(`/v1/admin/orders/${id}/edit`).set(staff).expect(403);
    await http().get(`/v1/admin/stores/${store}/products`).set(staff).expect(403);
    await setPermissions(staffId, ['orders.read', 'orders.update']);
    await edit(id, { tip: 5 }, staff).expect(200);
    // C2c: the form adds the store's products.
    await http().get(`/v1/admin/stores/${store}/products`).set(staff).expect(200);
  });
});
