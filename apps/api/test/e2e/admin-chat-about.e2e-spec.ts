import type { INestApplication } from '@nestjs/common';
import type { ResultSetHeader } from 'mysql2/promise';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { createTestApp, pushOutbox } from '../utils/app.js';
import { insertStore, linkPartner } from '../utils/catalog.js';
import { insertUser, resetDb, setPermissions, sql } from '../utils/db.js';

const PASSWORD = 'secret123';
type Auth = { Authorization: string };

/** The team writes first about an order (owner's pick 2026-12-20): to its customer, its store or its driver. */
describe('the team opens a chat about an order (e2e)', () => {
  let app: INestApplication<App>;
  const http = () => request(app.getHttpServer());
  let admin: Auth;
  let adminId: number;
  let customer: Auth;
  let driver: Auth;
  let partner: Auth;
  let customerId: number;
  let driverId: number;
  let partnerId: number;
  let store: number;
  let order: number;

  const signIn = async (phone: string) => ({
    Authorization: `Bearer ${(await http().post('/v1/auth/login').send({ phone, password: PASSWORD }).expect(201)).body.accessToken}`,
  });

  async function insertOrder(customer: number, driver: number | null, storeId = store): Promise<number> {
    const res = await sql<ResultSetHeader>(
      `INSERT INTO orders (customer_id, store_id, driver_id, request_id, status, mode, note, items_total, delivery_fee, total, payout_option, app_percent, app_share, store_gets, store_from_driver)
       VALUES (?, ?, ?, UUID(), 'out_for_delivery', 'delivery', '', 170, 30, 200, 'app_share', 10, 17, 153, 153)`,
      [customer, storeId, driver],
    );
    return res.insertId;
  }

  const about = (user: number, orderId = order, as = admin) => http().get(`/v1/admin/support/chats/about?user=${user}&order=${orderId}`).set(as);
  const write = (body: object, as = admin) => http().post('/v1/admin/support/chats/about').set(as).send(body);
  const mine = async (as: Auth) => (await http().get('/v1/me/support/chat').set(as).expect(200)).body;

  beforeAll(async () => {
    app = await createTestApp();
  });
  beforeEach(async () => {
    await resetDb();
    pushOutbox.length = 0;
    adminId = await insertUser('admin', '01000000001', PASSWORD);
    customerId = await insertUser('customer', '01554459196', PASSWORD);
    driverId = await insertUser('driver', '01000000003', PASSWORD);
    partnerId = await insertUser('partner', '01000000002', PASSWORD);
    store = await insertStore({ name: 'شاورما الساقية' });
    await linkPartner(partnerId, store);
    await sql("UPDATE users SET first_name = 'منى', last_name = 'علي' WHERE id = ?", [customerId]);
    admin = await signIn('01000000001');
    customer = await signIn('01554459196');
    driver = await signIn('01000000003');
    partner = await signIn('01000000002');
    order = await insertOrder(customerId, driverId);
  });
  afterAll(async () => {
    await app.close();
  });

  it('shows who and which order before any thread exists, then the first message makes the thread with the order on it', async () => {
    expect((await about(customerId).expect(200)).body).toMatchObject({
      chatId: null,
      party: 'customer',
      person: { id: customerId, name: 'منى علي', phone: '01554459196', store: null },
      order: { id: order, code: String(100000 + order), store: 'شاورما الساقية', status: 'out_for_delivery', total: 200 },
    });
    await http().post('/v1/me/push-tokens').set(customer).send({ token: 'ExponentPushToken[c]' }).expect(204);

    const sent = (await write({ userId: customerId, orderId: order, text: ' طلبك اتأخر، آسفين ' }).expect(201)).body;
    expect(sent.chatId).toEqual(expect.any(Number));
    expect(sent.message).toMatchObject({ from: 'admin', text: 'طلبك اتأخر، آسفين', order: { id: order } });

    const chat = await mine(customer);
    expect(chat).toMatchObject({ unread: 1, status: 'open' });
    expect(chat.messages[0]).toMatchObject({ from: 'admin', order: { id: order } });
    await expect.poll(() => pushOutbox.map((p) => p.to)).toContain('ExponentPushToken[c]');

    // The same thread from then on, which the inbox shows as written by the team.
    expect((await about(customerId).expect(200)).body.chatId).toBe(sent.chatId);
    const again = (await write({ userId: customerId, orderId: order, text: 'تمام' }).expect(201)).body;
    expect(again.chatId).toBe(sent.chatId);
    const [row] = (await http().get('/v1/admin/support/chats?party=customer').set(admin).expect(200)).body;
    expect(row).toMatchObject({ id: sent.chatId, unread: 0, last: { from: 'admin', text: 'تمام' } });
  });

  it("writes in the person's existing thread, and opens a closed one again", async () => {
    await http().post('/v1/me/support/chat/messages').set(customer).send({ text: 'سلام' }).expect(201);
    const [{ id }] = (await http().get('/v1/admin/support/chats').set(admin).expect(200)).body;
    await http().patch(`/v1/admin/support/chats/${id}`).set(admin).send({ status: 'closed' }).expect(200);
    expect((await about(customerId).expect(200)).body.chatId).toBe(id);
    expect((await write({ userId: customerId, orderId: order, text: 'بخصوص طلبك' }).expect(201)).body.chatId).toBe(id);
    expect(await mine(customer)).toMatchObject({ status: 'open', unread: 1 });
  });

  it("reaches the order's driver on the drivers' side and its store's partner by the store's name", async () => {
    expect((await about(driverId).expect(200)).body).toMatchObject({ chatId: null, party: 'driver', person: { id: driverId } });
    await write({ userId: driverId, orderId: order, text: 'العميل مستنيك' }).expect(201);
    expect((await mine(driver)).messages[0]).toMatchObject({ from: 'admin', order: { id: order } });
    expect((await http().get('/v1/admin/support/chats?party=driver').set(admin).expect(200)).body).toHaveLength(1);

    expect((await about(partnerId).expect(200)).body).toMatchObject({ party: 'customer', person: { id: partnerId, store: 'شاورما الساقية' } });
    await write({ userId: partnerId, orderId: order, text: 'جهز الطلب' }).expect(201);
    expect((await mine(partner)).messages[0]).toMatchObject({ from: 'admin', text: 'جهز الطلب', order: { id: order } });
  });

  it('refuses a person who is not on the order, an unknown order, an admin, and a bad message', async () => {
    const stranger = await insertUser('customer', '01000000009', PASSWORD);
    const otherStore = await insertStore({ name: 'كشري' });
    const other = await insertOrder(stranger, null, otherStore);
    await about(stranger).expect(404);
    await about(driverId, other).expect(404);
    await about(partnerId, other).expect(404);
    await about(customerId, 999999).expect(404);
    await about(adminId).expect(404);
    await write({ userId: stranger, orderId: order, text: 'x' }).expect(404);
    await write({ userId: customerId, orderId: order, text: ' ' }).expect(400);
    await write({ userId: customerId, text: 'x' }).expect(400);
    // Nothing was made by the refused ones.
    expect((await http().get('/v1/admin/support/chats').set(admin).expect(200)).body).toEqual([]);
  });

  it("needs the side's keys: reading to look, answering to write", async () => {
    await setPermissions(adminId, ['chats.customers.read']);
    await about(customerId).expect(200);
    await about(driverId).expect(403);
    await write({ userId: customerId, orderId: order, text: 'x' }).expect(403);
    await setPermissions(adminId, ['chats.customers.read', 'chats.customers.reply']);
    await write({ userId: customerId, orderId: order, text: 'x' }).expect(201);
    await write({ userId: driverId, orderId: order, text: 'x' }).expect(403);
    await setPermissions(adminId, []);
    await about(customerId).expect(403);
  });
});
