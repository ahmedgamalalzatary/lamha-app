import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import type { INestApplication } from '@nestjs/common';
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
type Row = { id: number; party: string; customer: { id: number } };

/** B1 (items 10 and 11): drivers chat live with the team like customers; the team answers with photos too. */
describe("the drivers' live chat and the team's photos (e2e, B1)", () => {
  let app: INestApplication<App>;
  const http = () => request(app.getHttpServer());
  let admin: Auth;
  let driver: Auth;
  let customer: Auth;
  let driverId: number;
  let customerId: number;
  let store: number;
  let png: Buffer;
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

  async function insertOrder(customer: number, driver: number | null): Promise<number> {
    const res = await sql<ResultSetHeader>(
      `INSERT INTO orders (customer_id, store_id, driver_id, request_id, status, mode, note, items_total, delivery_fee, total, payout_option, app_percent, app_share, store_gets, store_from_driver)
       VALUES (?, ?, ?, UUID(), 'out_for_delivery', 'delivery', '', 170, 30, 200, 'app_share', 10, 17, 153, 153)`,
      [customer, store, driver],
    );
    return res.insertId;
  }

  const write = (body: object, as = driver) => http().post('/v1/me/support/chat/messages').set(as).send(body);
  const mine = async (as = driver) => (await http().get('/v1/me/support/chat').set(as).expect(200)).body;
  const inbox = async (query = '', as = admin): Promise<Row[]> => (await http().get(`/v1/admin/support/chats${query}`).set(as).expect(200)).body;
  const upload = (as: Auth, path: string) => http().post(path).set(as).attach('image', png, { filename: 'p.png', contentType: 'image/png' });

  beforeAll(async () => {
    app = await createTestApp();
    await app.listen(0, '127.0.0.1');
    url = `http://127.0.0.1:${((app.getHttpServer() as unknown as Server).address() as AddressInfo).port}`;
    png = await sharp({ create: { width: 40, height: 40, channels: 3, background: '#F68B1D' } }).png().toBuffer();
  });
  afterEach(() => {
    for (const s of sockets.splice(0)) s.disconnect();
  });
  beforeEach(async () => {
    await resetDb();
    pushOutbox.length = 0;
    await insertUser('admin', '01000000001', PASSWORD);
    driverId = await insertUser('driver', '01000000003', PASSWORD);
    await sql("UPDATE users SET first_name = 'كريم', last_name = 'حسن' WHERE id = ?", [driverId]);
    customerId = await insertUser('customer', '01554459196', PASSWORD);
    admin = await signIn('01000000001');
    driver = await signIn('01000000003');
    customer = await signIn('01554459196');
    store = await insertStore({ name: 'شاورما الساقية' });
  });
  afterAll(async () => {
    await app.close();
  });

  it('a driver writes with photos and his own order; the thread is on the drivers\' side', async () => {
    const photo = (await upload(driver, '/v1/me/uploads').expect(201)).body.url;
    expect(photo).toMatch(/^\/uploads\/requests\/[\w-]+\.jpg$/);
    const mineOrder = await insertOrder(customerId, driverId);
    await write({ text: 'x', orderId: await insertOrder(customerId, null) }).expect(404);

    const sent = (await write({ text: ' العميل مش بيرد ', photos: [photo], orderId: mineOrder }).expect(201)).body;
    // The app compares `from` with its own side, as the customer's screen does: old shape kept.
    expect(sent).toMatchObject({ from: 'customer', text: 'العميل مش بيرد', order: { id: mineOrder, store: 'شاورما الساقية' } });
    expect(sent.photos).toEqual([expect.stringMatching(/^\/v1\/files\/requests\/[\w-]+\.jpg\?exp=\d+&sig=[0-9a-f]{64}$/)]);
    expect((await mine()).messages).toHaveLength(1);

    const [row] = await inbox('?party=driver');
    expect(row).toMatchObject({ party: 'driver', customer: { id: driverId, name: 'كريم حسن', phone: '01000000003', store: null }, unread: 1 });
    expect(await inbox('?party=customer')).toEqual([]);
  });

  it('lists each side apart, counts the waiting threads per side, and keeps both without a side (older admin apps)', async () => {
    await write({ text: 'سلام' }).expect(201);
    await write({ text: 'فين طلبي؟' }, customer).expect(201);
    expect((await inbox('?party=customer')).map((r) => r.customer.id)).toEqual([customerId]);
    expect((await inbox('?party=driver')).map((r) => r.customer.id)).toEqual([driverId]);
    expect((await inbox()).map((r) => r.party).sort()).toEqual(['customer', 'driver']);
    expect((await http().get('/v1/admin/support/chats/unread').set(admin).expect(200)).body).toEqual({ customer: 1, driver: 1 });
    await http().get('/v1/admin/support/chats?party=staff').set(admin).expect(400);
  });

  it('the team answers with photos (uploaded private) or words; the driver sees them, is pushed, and hears it live', async () => {
    await http().post('/v1/me/push-tokens').set(driver).send({ token: 'ExponentPushToken[driver]' }).expect(204);
    await write({ text: 'العنوان مش واضح' }).expect(201);
    const [{ id }] = await inbox('?party=driver');
    const live = await connect(driver);
    const toDriver = heard(live, 'support:message');

    const photo = (await upload(admin, '/v1/admin/support/chats/photos').expect(201)).body.url;
    expect(photo).toMatch(/^\/uploads\/requests\/[\w-]+\.jpg$/);
    await http().post(`/v1/admin/support/chats/${id}/messages`).set(admin).send({ text: ' ' }).expect(400);
    const four = Array(4).fill(photo);
    await http().post(`/v1/admin/support/chats/${id}/messages`).set(admin).send({ text: 'x', photos: four }).expect(400);
    await http().post(`/v1/admin/support/chats/${id}/messages`).set(admin).send({ text: '', photos: ['/uploads/catalog/a.jpg'] }).expect(400);
    const sent = (await http().post(`/v1/admin/support/chats/${id}/messages`).set(admin).send({ text: '', photos: [photo] }).expect(201)).body;
    expect(sent).toMatchObject({ from: 'admin', text: '' });
    expect(sent.photos).toEqual([expect.stringMatching(/^\/v1\/files\/requests\//)]);
    await toDriver;

    const chat = await mine();
    expect(chat.unread).toBe(1);
    expect(chat.messages[0].photos).toHaveLength(1);
    const files = (await http().get(chat.messages[0].photos[0]).expect(200)).headers['content-type'];
    expect(files).toBe('image/jpeg');
    await expect.poll(() => pushOutbox.map((p) => p.to)).toContain('ExponentPushToken[driver]');
    // Words still answer alone, as before B1.
    await http().post(`/v1/admin/support/chats/${id}/messages`).set(admin).send({ text: 'تمام' }).expect(201);
  });

  it("each side has its own keys: a staff account sees, answers and closes only the side it may", async () => {
    await write({ text: 'سلام' }).expect(201);
    await write({ text: 'فين طلبي؟' }, customer).expect(201);
    const all = await inbox();
    const driverChat = all.find((r) => r.party === 'driver')!.id;
    const customerChat = all.find((r) => r.party === 'customer')!.id;

    const staffId = await insertUser('admin', '01000000005', PASSWORD);
    await setPermissions(staffId, ['chats.customers.read', 'chats.customers.reply', 'chats.status']);
    const staff = await signIn('01000000005');
    expect((await inbox('', staff)).map((r) => r.id)).toEqual([customerChat]);
    await http().get('/v1/admin/support/chats?party=driver').set(staff).expect(403);
    expect((await http().get('/v1/admin/support/chats/unread').set(staff).expect(200)).body).toEqual({ customer: 1 });
    await http().get(`/v1/admin/support/chats/${driverChat}`).set(staff).expect(403);
    await http().post(`/v1/admin/support/chats/${driverChat}/messages`).set(staff).send({ text: 'x' }).expect(403);
    await http().post(`/v1/admin/support/chats/${driverChat}/read`).set(staff).expect(403);
    await http().patch(`/v1/admin/support/chats/${driverChat}`).set(staff).send({ status: 'closed' }).expect(403);
    await http().post(`/v1/admin/support/chats/${customerChat}/messages`).set(staff).send({ text: 'أهلاً' }).expect(201);

    // Reading the drivers' side without answering it.
    await setPermissions(staffId, ['chats.drivers.read']);
    expect((await inbox('?party=driver', staff)).map((r) => r.id)).toEqual([driverChat]);
    await http().get(`/v1/admin/support/chats/${driverChat}`).set(staff).expect(200);
    await http().post(`/v1/admin/support/chats/${driverChat}/messages`).set(staff).send({ text: 'x' }).expect(403);
    await upload(staff, '/v1/admin/support/chats/photos').expect(403);
    await http().get('/v1/admin/support/chats').set(customer).expect(403);
  });

  it("rings the bell and pushes only the admins who may read the drivers' chats", async () => {
    const staffId = await insertUser('admin', '01000000005', PASSWORD);
    await setPermissions(staffId, ['chats.customers.read', 'notifications.read']);
    const staff = await signIn('01000000005');
    await http().post('/v1/me/push-tokens').set(staff).send({ token: 'ExponentPushToken[staff]' }).expect(204);
    await http().post('/v1/me/push-tokens').set(admin).send({ token: 'ExponentPushToken[admin]' }).expect(204);
    const staffLive = await connect(staff);
    let staffHeard = false;
    staffLive.on('support:chat', () => (staffHeard = true));
    const adminLive = await connect(admin);
    const toAdmin = heard(adminLive, 'support:chat');

    await write({ text: 'المورد اتأخر في التجهيز' }).expect(201);
    await toAdmin;
    await new Promise((r) => setTimeout(r, 300));
    expect(staffHeard).toBe(false);

    const bell = (await http().get('/v1/admin/alerts').set(admin).expect(200)).body.alerts;
    expect(bell).toEqual([expect.objectContaining({ kind: 'driver_chat_message', title: 'رسالة جديدة من المندوب كريم حسن', body: 'المورد اتأخر في التجهيز', link: expect.stringMatching(/^\/customers\/chats\?chat=\d+$/) })]);
    expect((await http().get('/v1/admin/alerts').set(staff).expect(200)).body.alerts).toEqual([]);
    await expect.poll(() => pushOutbox.map((p) => p.to)).toContain('ExponentPushToken[admin]');
    expect(pushOutbox.map((p) => p.to)).not.toContain('ExponentPushToken[staff]');
  });
});
