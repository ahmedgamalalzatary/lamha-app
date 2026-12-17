import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import type { INestApplication } from '@nestjs/common';
import type { ResultSetHeader } from 'mysql2/promise';
import { io, type Socket } from 'socket.io-client';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { createTestApp, pushOutbox } from '../utils/app.js';
import { insertStore, linkPartner } from '../utils/catalog.js';
import { insertUser, resetDb, sql } from '../utils/db.js';

const PASSWORD = 'secret123';
type Auth = { Authorization: string };

describe('the live support chat and أسئلة بتتكرر (e2e, L12 #15)', () => {
  let app: INestApplication<App>;
  const http = () => request(app.getHttpServer());
  let admin: Auth;
  let customer: Auth;
  let other: Auth;
  let driver: Auth;
  let customerId: number;
  let otherId: number;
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

  async function insertOrder(ownerId: number, storeId = store): Promise<number> {
    const res = await sql<ResultSetHeader>(
      `INSERT INTO orders (customer_id, store_id, request_id, status, mode, note, items_total, delivery_fee, total, payout_option, app_percent, app_share, store_gets, store_from_driver)
       VALUES (?, ?, UUID(), 'delivered', 'delivery', '', 170, 30, 200, 'app_share', 10, 17, 153, 153)`,
      [ownerId, storeId],
    );
    return res.insertId;
  }

  const write = (body: object, as = customer) => http().post('/v1/me/support/chat/messages').set(as).send(body);
  const mine = async (as = customer) => (await http().get('/v1/me/support/chat').set(as).expect(200)).body;
  const inbox = async (status = 'open') => (await http().get(`/v1/admin/support/chats?status=${status}`).set(admin).expect(200)).body;
  const thread = async (id: number) => (await http().get(`/v1/admin/support/chats/${id}`).set(admin).expect(200)).body;
  const reply = (id: number, text: string) => http().post(`/v1/admin/support/chats/${id}/messages`).set(admin).send({ text });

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
    customerId = await insertUser('customer', '01554459196', PASSWORD);
    await sql("UPDATE users SET first_name = 'منى', last_name = 'السيد' WHERE id = ?", [customerId]);
    otherId = await insertUser('customer', '01100000001', PASSWORD);
    await insertUser('driver', '01000000003', PASSWORD);
    admin = await signIn('01000000001');
    customer = await signIn('01554459196');
    other = await signIn('01100000001');
    driver = await signIn('01000000003');
    store = await insertStore({ name: 'شاورما الساقية' });
  });
  afterAll(async () => {
    await app.close();
  });

  it('a customer with no chat yet sees an empty open thread', async () => {
    expect(await mine()).toEqual({ status: 'open', unread: 0, messages: [], next: null });
  });

  it('the customer writes, with photos and one of their orders; the admin sees it in the inbox, unread', async () => {
    const order = await insertOrder(customerId);
    await write({ text: '  ' }).expect(400);
    await write({ text: 'x', photos: ['/uploads/requests/a.jpg', '/uploads/requests/b.jpg', '/uploads/requests/c.jpg', '/uploads/requests/d.jpg'] }).expect(400);
    await write({ text: 'طلبي', orderId: await insertOrder(otherId) }).expect(404);

    const sent = (await write({ text: ' فين طلبي؟ ', orderId: order }).expect(201)).body;
    expect(sent).toMatchObject({ from: 'customer', text: 'فين طلبي؟', photos: [], order: { id: order, code: String(100000 + order), store: 'شاورما الساقية', status: 'delivered', total: 200 } });
    await write({ text: '', photos: ['/uploads/requests/me-a.jpg'] }).expect(201);

    const rows = await inbox();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ status: 'open', customer: { id: customerId, name: 'منى السيد', phone: '01554459196' }, last: { from: 'customer', text: '', photos: 1 }, unread: 2 });
    const t = await thread(rows[0].id);
    expect(t.messages.map((m: { text: string }) => m.text)).toEqual(['', 'فين طلبي؟']);
    // S8 a: a signed link to the photo, never its stored path.
    expect(t.messages[0].photos).toEqual([expect.stringMatching(/^\/v1\/files\/requests\/me-a\.jpg\?exp=\d+&sig=[0-9a-f]{64}$/)]);

    await http().post(`/v1/admin/support/chats/${rows[0].id}/read`).set(admin).expect(204);
    expect((await inbox())[0].unread).toBe(0);
  });

  it('a message to an existing thread never tries to make the thread again (load test v5, problem 1)', async () => {
    // The old upsert ran on every message: under load it locked other customers' threads (2,009 lock
    // waits at 60 senders), and each try used up a chat id, which is what this test can see.
    await write({ text: 'السلام عليكم' }).expect(201);
    await write({ text: 'فين طلبي؟' }).expect(201);
    await write({ text: 'لسه مستني' }).expect(201);
    await write({ text: 'أهلاً' }, other).expect(201);
    const ids = await sql<{ customer_id: number; id: number }[]>('SELECT customer_id, id FROM support_chats ORDER BY id');
    expect(ids).toEqual([
      { customer_id: customerId, id: 1 },
      { customer_id: otherId, id: 2 },
    ]);
    expect((await mine()).messages).toHaveLength(3);
    expect((await inbox()).find((c: { customer: { id: number } }) => c.customer.id === customerId).unread).toBe(3);
  });

  it('two first messages at once make one thread and count both unread', async () => {
    await Promise.all([write({ text: 'واحد' }).expect(201), write({ text: 'اتنين' }).expect(201)]);
    const rows = await inbox();
    expect(rows).toHaveLength(1);
    expect(rows[0].unread).toBe(2);
  });

  it('the admin answers: the customer sees it unread, is pushed, and reads it', async () => {
    await http().post('/v1/me/push-tokens').set(customer).send({ token: 'ExponentPushToken[customer]' }).expect(204);
    await write({ text: 'فين طلبي؟' }).expect(201);
    const id = (await inbox())[0].id;

    await reply(id, ' ').expect(400);
    expect((await reply(id, 'أهلاً يا منى، طلبك في الطريق').expect(201)).body).toMatchObject({ from: 'admin', text: 'أهلاً يا منى، طلبك في الطريق' });
    const chat = await mine();
    expect(chat.unread).toBe(1);
    expect(chat.messages.map((m: { from: string }) => m.from)).toEqual(['admin', 'customer']);
    await expect.poll(() => pushOutbox.filter((m) => m.to === 'ExponentPushToken[customer]')).toHaveLength(1);
    expect(pushOutbox.find((m) => m.to === 'ExponentPushToken[customer]')).toMatchObject({ title: 'دعم وصّل', body: 'أهلاً يا منى، طلبك في الطريق', data: { path: '/support-chat' } });

    await http().post('/v1/me/support/chat/read').set(customer).expect(204);
    expect((await mine()).unread).toBe(0);
  });

  it('admins are pushed when a customer writes to a chat nobody is on, not for every message', async () => {
    await http().post('/v1/me/push-tokens').set(admin).send({ token: 'ExponentPushToken[admin]' }).expect(204);
    await write({ text: 'السلام عليكم' }).expect(201);
    await write({ text: 'فين طلبي؟' }).expect(201);
    await expect.poll(() => pushOutbox.filter((m) => m.to === 'ExponentPushToken[admin]')).toHaveLength(1);
    expect(pushOutbox.find((m) => m.to === 'ExponentPushToken[admin]')).toMatchObject({ title: 'رسالة جديدة للدعم', body: 'منى السيد: السلام عليكم' });
  });

  it('the admin closes a chat; the customer sees it closed, and their next message opens it again', async () => {
    await write({ text: 'شكراً' }).expect(201);
    const id = (await inbox())[0].id;
    expect((await http().patch(`/v1/admin/support/chats/${id}`).set(admin).send({ status: 'closed' }).expect(200)).body.status).toBe('closed');
    expect(await inbox()).toEqual([]);
    expect((await inbox('closed')).map((c: { id: number }) => c.id)).toEqual([id]);
    expect((await mine()).status).toBe('closed');

    await write({ text: 'سؤال كمان' }).expect(201);
    expect((await mine()).status).toBe('open');
    expect((await inbox()).map((c: { id: number }) => c.id)).toEqual([id]);
  });

  it('live: admins hear a customer write, and the customer hears the answer', async () => {
    const adminLive = await connect(admin);
    const customerLive = await connect(customer);
    const toAdmins = heard(adminLive, 'support:chat');
    await write({ text: 'فين طلبي؟' }).expect(201);
    const { chatId } = (await toAdmins) as { chatId: number };
    expect(chatId).toBe((await inbox())[0].id);

    const toCustomer = heard(customerLive, 'support:message');
    await reply(chatId, 'في الطريق').expect(201);
    await toCustomer;
  });

  it('pages the inbox, 50 at a time, the latest first, so old chats stay reachable (review #7)', async () => {
    for (let i = 1; i <= 55; i++) {
      const id = await insertUser('customer', `0120000${String(i).padStart(4, '0')}`, PASSWORD);
      await sql('INSERT INTO support_chats (customer_id, last_message_at) VALUES (?, ? )', [id, new Date(Date.UTC(2026, 10, 1, 0, i))]);
    }
    const first = await inbox();
    expect(first).toHaveLength(50);
    const rest = (await http().get('/v1/admin/support/chats?status=open&offset=50').set(admin).expect(200)).body;
    expect(rest).toHaveLength(5);
    expect(rest[4].customer.phone).toBe('01200000001');
    expect(new Set([...first, ...rest].map((c: { id: number }) => c.id)).size).toBe(55);
  });

  it('pages the thread, newest first', async () => {
    for (let i = 1; i <= 55; i++) await write({ text: `رسالة ${i}` }).expect(201);
    const first = await mine();
    expect(first.messages).toHaveLength(50);
    expect(first.messages[0].text).toBe('رسالة 55');
    const older = (await http().get(`/v1/me/support/chat?before=${first.next}`).set(customer).expect(200)).body;
    expect(older.messages.map((m: { text: string }) => m.text)).toEqual(['رسالة 5', 'رسالة 4', 'رسالة 3', 'رسالة 2', 'رسالة 1']);
    expect(older.next).toBeNull();
  });

  it('a store writes from an order card: its own orders only; the inbox names the store, and the store hears and is pushed the answer', async () => {
    const partnerId = await insertUser('partner', '01000000002', PASSWORD);
    await linkPartner(partnerId, store);
    await sql("UPDATE users SET first_name = 'كريم', last_name = 'حسن' WHERE id = ?", [partnerId]);
    const partner = await signIn('01000000002');
    await http().post('/v1/me/push-tokens').set(partner).send({ token: 'ExponentPushToken[store]' }).expect(204);
    await http().post('/v1/me/push-tokens').set(admin).send({ token: 'ExponentPushToken[admin]' }).expect(204);
    const ours = await insertOrder(customerId);
    const theirs = await insertOrder(customerId, await insertStore({ name: 'كشري التحرير' }));

    await write({ text: 'طلب مش بتاعنا', orderId: theirs }, partner).expect(404);
    const sent = (await write({ text: 'العميل مش بيرد', orderId: ours }, partner).expect(201)).body;
    expect(sent).toMatchObject({ from: 'customer', text: 'العميل مش بيرد', order: { id: ours, store: 'شاورما الساقية' } });

    const [row] = await inbox();
    expect(row).toMatchObject({ customer: { id: partnerId, name: 'كريم حسن', phone: '01000000002', store: 'شاورما الساقية' }, unread: 1 });
    await expect.poll(() => pushOutbox.filter((m) => m.to === 'ExponentPushToken[admin]')).toHaveLength(1);
    expect(pushOutbox.find((m) => m.to === 'ExponentPushToken[admin]')).toMatchObject({ body: 'شاورما الساقية: العميل مش بيرد' });

    // A customer's thread names no store.
    await write({ text: 'فين طلبي؟' }).expect(201);
    expect((await inbox()).find((c: { customer: { id: number } }) => c.customer.id === customerId).customer.store).toBeNull();

    const live = await connect(partner);
    const answered = heard(live, 'support:message');
    await reply(row.id, 'هنكلمه حالاً').expect(201);
    await answered;
    expect((await mine(partner)).messages.map((m: { text: string }) => m.text)).toEqual(['هنكلمه حالاً', 'العميل مش بيرد']);
    await expect.poll(() => pushOutbox.filter((m) => m.to === 'ExponentPushToken[store]')).toHaveLength(1);
    expect(pushOutbox.find((m) => m.to === 'ExponentPushToken[store]')).toMatchObject({ body: 'هنكلمه حالاً', data: { path: '/support-chat' } });
  });

  it('a partner with no store yet still hears its support chat live', async () => {
    await insertUser('partner', '01000000009', PASSWORD);
    const partner = await signIn('01000000009');
    const live = await connect(partner);
    await write({ text: 'المتجر لسه مش ظاهر' }, partner).expect(201);
    const answered = heard(live, 'support:message');
    await reply((await inbox())[0].id, 'بنضيفه دلوقتي').expect(201);
    await answered;
  });

  it('only admins answer, and each account sees only its own thread (drivers chat too since B1)', async () => {
    await write({ text: 'سر' }).expect(201);
    expect((await mine(other)).messages).toEqual([]);
    expect((await mine(driver)).messages).toEqual([]);
    await http().get('/v1/admin/support/chats').set(customer).expect(403);
    await reply(999, 'x').expect(404);
  });

  it('أسئلة بتتكرر: the dashboard adds, edits, hides, orders and deletes; the app lists the shown ones, guests too', async () => {
    const seeded = (await http().get('/v1/support/faqs').expect(200)).body;
    expect(seeded).toEqual([]);

    await http().post('/v1/admin/faqs').set(admin).send({ question: ' ', answer: 'لأ' }).expect(400);
    const a = (await http().post('/v1/admin/faqs').set(admin).send({ question: 'هل في رسوم خدمة؟', answer: 'لأ.' }).expect(201)).body;
    const b = (await http().post('/v1/admin/faqs').set(admin).send({ question: 'أدفع إزاي؟', answer: 'كاش.' }).expect(201)).body;
    expect(a).toMatchObject({ question: 'هل في رسوم خدمة؟', answer: 'لأ.', active: true });

    await http().patch(`/v1/admin/faqs/${b.id}`).set(admin).send({ answer: 'كاش أو من المحفظة.' }).expect(200);
    await http().put('/v1/admin/faqs/order').set(admin).send({ ids: [b.id, a.id] }).expect(200);
    expect((await http().get('/v1/support/faqs').expect(200)).body).toEqual([
      { id: b.id, question: 'أدفع إزاي؟', answer: 'كاش أو من المحفظة.' },
      { id: a.id, question: 'هل في رسوم خدمة؟', answer: 'لأ.' },
    ]);

    await http().patch(`/v1/admin/faqs/${a.id}`).set(admin).send({ active: false }).expect(200);
    expect((await http().get('/v1/support/faqs').set(customer).expect(200)).body.map((f: { id: number }) => f.id)).toEqual([b.id]);
    expect((await http().get('/v1/admin/faqs').set(admin).expect(200)).body).toHaveLength(2);

    await http().delete(`/v1/admin/faqs/${b.id}`).set(admin).expect(204);
    expect((await http().get('/v1/admin/faqs').set(admin).expect(200)).body.map((f: { id: number }) => f.id)).toEqual([a.id]);
    await http().post('/v1/admin/faqs').set(customer).send({ question: 'س؟', answer: 'ج' }).expect(403);
    const logged = await sql<{ action: string }[]>("SELECT action FROM audit_log WHERE action = 'settings.faq'");
    expect(logged.length).toBeGreaterThanOrEqual(4);
  });
});
