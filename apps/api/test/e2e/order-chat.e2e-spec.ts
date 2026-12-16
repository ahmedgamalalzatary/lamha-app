import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import type { INestApplication } from '@nestjs/common';
import { ORDER_CHAT_SOCKET_EVENT } from '@tawsela/shared';
import type { ResultSetHeader } from 'mysql2/promise';
import sharp from 'sharp';
import { io, type Socket } from 'socket.io-client';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { createTestApp, pushOutbox } from '../utils/app.js';
import { insertStore } from '../utils/catalog.js';
import { insertUser, resetDb, setPermissions, sql } from '../utils/db.js';

const PASSWORD = 'secret123';
type Auth = { Authorization: string };

/** B3 (item 20): the customer and the order's driver write to each other while it is on its way. */
describe('the driver–customer order chat (e2e, B3)', () => {
  let app: INestApplication<App>;
  const http = () => request(app.getHttpServer());
  let admin: Auth;
  let staff: Auth;
  let staffId: number;
  let driver: Auth;
  let other: Auth;
  let customer: Auth;
  let stranger: Auth;
  let driverId: number;
  let otherId: number;
  let customerId: number;
  let store: number;
  let url: string;
  const sockets: Socket[] = [];

  async function connect(auth: Auth): Promise<Socket> {
    const socket = io(url, { transports: ['websocket'], reconnection: false, auth: { token: auth.Authorization.slice(7) } });
    sockets.push(socket);
    await new Promise<void>((resolve, reject) => {
      socket.once('ready', () => resolve());
      socket.once('disconnect', () => reject(new Error('refused')));
      socket.once('connect_error', reject);
    });
    return socket;
  }
  const heard = (socket: Socket, event: string) => new Promise<unknown>((resolve) => socket.once(event, resolve));

  const signIn = async (phone: string) => ({
    Authorization: `Bearer ${(await http().post('/v1/auth/login').send({ phone, password: PASSWORD }).expect(201)).body.accessToken}`,
  });

  async function insertOrder(status: string, driver: number | null): Promise<number> {
    const res = await sql<ResultSetHeader>(
      `INSERT INTO orders (customer_id, store_id, driver_id, request_id, status, mode, note, items_total, delivery_fee, total, payout_option, app_percent, app_share, store_gets, store_from_driver)
       VALUES (?, ?, ?, UUID(), ?, 'delivery', '', 170, 30, 200, 'app_share', 10, 17, 153, 153)`,
      [customerId, store, driver, status],
    );
    return res.insertId;
  }

  const asCustomer = (id: number) => `/v1/me/orders/${id}/chat`;
  const asDriver = (id: number) => `/v1/driver/orders/${id}/chat`;

  beforeAll(async () => {
    app = await createTestApp();
    await app.listen(0, '127.0.0.1');
    url = `http://127.0.0.1:${((app.getHttpServer() as unknown as Server).address() as AddressInfo).port}`;
  });
  afterEach(() => {
    for (const s of sockets.splice(0)) s.disconnect();
  });
  beforeEach(async () => {
    await resetDb();
    pushOutbox.length = 0;
    await insertUser('admin', '01000000001', PASSWORD);
    staffId = await insertUser('admin', '01000000009', PASSWORD);
    driverId = await insertUser('driver', '01000000003', PASSWORD);
    await sql("UPDATE users SET first_name = 'كريم', last_name = 'حسن' WHERE id = ?", [driverId]);
    otherId = await insertUser('driver', '01000000004', PASSWORD);
    customerId = await insertUser('customer', '01554459196', PASSWORD);
    await sql("UPDATE users SET first_name = 'منى', last_name = 'علي' WHERE id = ?", [customerId]);
    await insertUser('customer', '01554459197', PASSWORD);
    admin = await signIn('01000000001');
    staff = await signIn('01000000009');
    driver = await signIn('01000000003');
    other = await signIn('01000000004');
    customer = await signIn('01554459196');
    stranger = await signIn('01554459197');
    store = await insertStore({ name: 'شاورما الساقية' });
  });
  afterAll(async () => {
    await app.close();
  });

  it('opens once a driver takes the order, not before; each side hears the other live', async () => {
    const id = await insertOrder('preparing', null);
    expect((await http().get(asCustomer(id)).set(customer).expect(200)).body).toEqual({ open: false, unread: 0, messages: [], next: null });
    await http().post(asCustomer(id)).set(customer).send({ text: 'إزيك' }).expect(409, /ORDER_CHAT_CLOSED/);
    await http().get(asDriver(id)).set(driver).expect(404);

    await sql('UPDATE orders SET driver_id = ? WHERE id = ?', [driverId, id]);
    const phone = await connect(driver);
    const told = heard(phone, ORDER_CHAT_SOCKET_EVENT);
    const sent = (await http().post(asCustomer(id)).set(customer).send({ text: 'الدور التالت' }).expect(201)).body;
    expect(sent).toMatchObject({ from: 'customer', text: 'الدور التالت', photos: [], quick: null, readAt: null });
    expect(await told).toEqual({ orderId: id });

    const mine = (await http().get(asDriver(id)).set(driver).expect(200)).body;
    expect(mine).toMatchObject({ open: true, unread: 1, next: null });
    expect(mine.messages.map((m: { text: string }) => m.text)).toEqual(['الدور التالت']);
    expect((await http().get(`/v1/driver/orders/${id}`).set(driver).expect(200)).body.chatUnread).toBe(1);

    const shopper = await connect(customer);
    const seen = heard(shopper, ORDER_CHAT_SOCKET_EVENT);
    await http().post(`${asDriver(id)}/read`).set(driver).expect(204);
    expect(await seen).toEqual({ orderId: id });
    expect((await http().get(asDriver(id)).set(driver).expect(200)).body.unread).toBe(0);
    expect((await http().get(asCustomer(id)).set(customer).expect(200)).body.messages[0].readAt).toEqual(expect.any(String));

    // A quick reply, stored by its key; and a photo from his uploads.
    const png = await sharp({ create: { width: 40, height: 40, channels: 3, background: '#F68B1D' } }).png().toBuffer();
    const photo = (await http().post('/v1/me/uploads').set(driver).attach('image', png, { filename: 'p.png', contentType: 'image/png' }).expect(201)).body.url;
    await http().post(asDriver(id)).set(driver).send({ text: '', quick: 'downstairs' }).expect(201);
    await http().post(asDriver(id)).set(driver).send({ text: '', photos: [photo] }).expect(201);
    await http().post(asDriver(id)).set(driver).send({ text: '', quick: 'nope' }).expect(400);
    await http().post(asDriver(id)).set(driver).send({ text: '  ' }).expect(400);
    const theirs = (await http().get(asCustomer(id)).set(customer).expect(200)).body;
    expect(theirs.unread).toBe(2);
    expect(theirs.messages[1]).toMatchObject({ from: 'driver', quick: 'downstairs' });
    expect(theirs.messages[0].photos).toEqual([expect.stringMatching(/^\/v1\/files\/requests\//)]);
    expect((await http().get(`/v1/me/orders/${id}`).set(customer).expect(200)).body.chatUnread).toBe(2);
  });

  it('only the order\'s customer and its current driver; a new driver sees the history', async () => {
    const id = await insertOrder('out_for_delivery', driverId);
    await http().post(asDriver(id)).set(driver).send({ text: 'أنا في الطريق' }).expect(201);
    await http().get(asCustomer(id)).set(stranger).expect(404);
    await http().post(asCustomer(id)).set(stranger).send({ text: 'x' }).expect(404);
    await http().get(asDriver(id)).set(other).expect(404);
    await http().post(asDriver(id)).set(other).send({ text: 'x' }).expect(404);

    // The admin hands it to another driver (C2): the first loses the thread.
    await sql('UPDATE orders SET driver_id = ? WHERE id = ?', [otherId, id]);
    await http().get(asDriver(id)).set(driver).expect(404);
    const now = (await http().get(asDriver(id)).set(other).expect(200)).body;
    expect(now.messages.map((m: { text: string }) => m.text)).toEqual(['أنا في الطريق']);
    await http().post(asDriver(id)).set(other).send({ text: 'أنا المندوب الجديد' }).expect(201);
  });

  it('read-only once delivered or cancelled', async () => {
    for (const status of ['delivered', 'cancelled']) {
      const id = await insertOrder('out_for_delivery', driverId);
      await http().post(asCustomer(id)).set(customer).send({ text: 'شكرا' }).expect(201);
      await sql('UPDATE orders SET status = ? WHERE id = ?', [status, id]);
      await http().post(asCustomer(id)).set(customer).send({ text: 'تاني' }).expect(409, /ORDER_CHAT_CLOSED/);
      await http().post(asDriver(id)).set(driver).send({ text: 'تاني' }).expect(409, /ORDER_CHAT_CLOSED/);
      expect((await http().get(asCustomer(id)).set(customer).expect(200)).body).toMatchObject({ open: false, messages: [{ text: 'شكرا' }] });
      expect((await http().get(asDriver(id)).set(driver).expect(200)).body.open).toBe(false);
    }
  });

  it('the other side is pushed once per unread burst', async () => {
    const id = await insertOrder('ready', driverId);
    await http().post('/v1/me/push-tokens').set(customer).send({ token: 'ExponentPushToken[customer]' }).expect(204);
    await http().post('/v1/me/push-tokens').set(driver).send({ token: 'ExponentPushToken[driver]' }).expect(204);
    const toCustomer = () => pushOutbox.filter((p) => p.to === 'ExponentPushToken[customer]');

    await http().post(asDriver(id)).set(driver).send({ text: 'أنا عند المطعم' }).expect(201);
    await expect.poll(() => toCustomer().length).toBe(1);
    expect(toCustomer()[0]).toMatchObject({ title: 'رسالة من المندوب', body: `طلب #${100000 + id}: أنا عند المطعم`, data: { path: `/order/${id}` } });
    await http().post(asDriver(id)).set(driver).send({ text: '', quick: 'running_late' }).expect(201);
    await new Promise((r) => setTimeout(r, 200));
    expect(toCustomer()).toHaveLength(1);

    await http().post(`${asCustomer(id)}/read`).set(customer).expect(204);
    await http().post(asDriver(id)).set(driver).send({ text: '', quick: 'come_down' }).expect(201);
    await expect.poll(() => toCustomer().length).toBe(2);
    expect(toCustomer()[1]!.body).toBe(`طلب #${100000 + id}: انزل استلم`);

    await http().post(asCustomer(id)).set(customer).send({ text: 'نازل' }).expect(201);
    await expect.poll(() => pushOutbox.filter((p) => p.to === 'ExponentPushToken[driver]')).toEqual([
      expect.objectContaining({ title: 'رسالة من العميل', data: { path: `/driver-order/${id}` } }),
    ]);
  });

  it('admins read it with orders.chat.read, never write', async () => {
    const id = await insertOrder('out_for_delivery', driverId);
    await http().post(asCustomer(id)).set(customer).send({ text: 'فين؟' }).expect(201);
    await http().post(asDriver(id)).set(driver).send({ text: '', quick: 'downstairs' }).expect(201);

    const chat = (await http().get(`/v1/admin/orders/${id}/chat`).set(admin).expect(200)).body;
    expect(chat.open).toBe(true);
    expect(chat.messages.map((m: { name: string; from: string }) => [m.from, m.name])).toEqual([
      ['driver', 'كريم حسن'],
      ['customer', 'منى علي'],
    ]);
    // Reading it marks nothing read for either side.
    expect((await http().get(asCustomer(id)).set(customer).expect(200)).body.unread).toBe(1);

    await setPermissions(staffId, ['orders.read']);
    await http().get(`/v1/admin/orders/${id}/chat`).set(staff).expect(403);
    await setPermissions(staffId, ['orders.read', 'orders.chat.read']);
    await http().get(`/v1/admin/orders/${id}/chat`).set(staff).expect(200);
    await http().get('/v1/admin/orders/999999/chat').set(staff).expect(404);
    await http().get(`/v1/admin/orders/${id}/chat`).set(customer).expect(403);
  });
});
