import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import type { INestApplication } from '@nestjs/common';
import { ADMIN_ALERT_EVENT, type AdminAlertPush } from '@tawsela/shared';
import { io, type Socket } from 'socket.io-client';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AdminAlertsService } from '../../src/modules/alerts/alerts.service.js';
import { OrderAlertsWatcher } from '../../src/modules/alerts/order-alerts.watcher.js';
import { RetentionService } from '../../src/modules/maintenance/retention.service.js';
import { createTestApp } from '../utils/app.js';
import { insertCategory, insertProduct, insertStore, linkPartner } from '../utils/catalog.js';
import { insertUser, resetDb, setPermissions, sql } from '../utils/db.js';

const PASSWORD = 'secret123';
const FAYOUM = [
  { lat: 29.25, lng: 30.78 },
  { lat: 29.36, lng: 30.78 },
  { lat: 29.36, lng: 30.9 },
  { lat: 29.25, lng: 30.9 },
];
const ADDRESS = {
  type: 'apartment',
  building: 'مبنى 2',
  apartment: 'شقه 2',
  floor: '3',
  street: 'شارع 2',
  landmark: 'temp',
  phone: '01554459196',
  isDefault: false,
  lat: 29.3205,
  lng: 30.8364,
};

type Auth = { Authorization: string };
type Alert = { id: number; kind: string; title: string; body: string; link: string | null; read: boolean; at: string };

describe('the admin bell (e2e, A2 / items 6 and 6.1)', () => {
  let app: INestApplication<App>;
  const http = () => request(app.getHttpServer());
  let url: string;
  const sockets: Socket[] = [];
  let admin: Auth;
  let adminId: number;
  let other: Auth;
  let chatsOnly: Auth;
  let customer: Auth;
  let partner: Auth;
  let shawarma: number;
  let address: number;
  let requests = 0;

  const signIn = async (phone: string) => ({
    Authorization: `Bearer ${(await http().post('/v1/auth/login').send({ phone, password: PASSWORD }).expect(201)).body.accessToken}`,
  });
  const bell = async (who: Auth) => (await http().get('/v1/admin/alerts').set(who).expect(200)).body as { alerts: Alert[]; unread: number; next: number | null };
  const watch = () => app.get(OrderAlertsWatcher).watch();

  async function order(): Promise<number> {
    const { cart } = (await http().post('/v1/me/cart/lines').set(customer).send({ productId: shawarma, quantity: 2, optionIds: [], removedIngredientIds: [] }).expect(201)).body;
    const where = { cartId: cart.id, addressId: address };
    const bill = (await http().post('/v1/me/checkout/quote').set(customer).send(where).expect(200)).body;
    const requestId = `00000000-0000-4000-8000-${String(++requests).padStart(12, '0')}`;
    return (await http().post('/v1/me/orders').set(customer).send({ ...where, slot: null, expectedTotal: bill.total, expectedWalletPaid: 0, requestId }).expect(201)).body.order.id;
  }

  async function connect(auth: Auth): Promise<Socket> {
    const socket = io(url, { transports: ['websocket'], reconnection: false, auth: { token: auth.Authorization.slice(7) } });
    sockets.push(socket);
    await new Promise<void>((resolve, reject) => {
      socket.once('ready', () => resolve());
      socket.once('connect_error', reject);
    });
    return socket;
  }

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
    adminId = await insertUser('admin', '01000000001', PASSWORD);
    await insertUser('admin', '01000000003', PASSWORD);
    await setPermissions(await insertUser('admin', '01000000004', PASSWORD), ['notifications.read', 'chats.customers.read']);
    await insertUser('customer', '01554459196', PASSWORD);
    admin = await signIn('01000000001');
    other = await signIn('01000000003');
    chatsOnly = await signIn('01000000004');
    customer = await signIn('01554459196');
    const fayoum = (await http().post('/v1/admin/zones').set(admin).send({ name: 'الفيوم', polygon: FAYOUM, active: true }).expect(201)).body.id;
    const store = await insertStore({ name: 'شاورما الساقية' });
    await sql('UPDATE stores SET zone_id = ?, lat = 29.3, lng = 30.82 WHERE id = ?', [fayoum, store]);
    shawarma = await insertProduct(store, await insertCategory(store), 'شاورما فراخ', 85);
    await linkPartner(await insertUser('partner', '01000000002', PASSWORD), store);
    partner = await signIn('01000000002');
    address = (await http().post('/v1/me/addresses').set(customer).send(ADDRESS).expect(201)).body.id;
  });
  afterAll(async () => {
    await app.close();
  });

  it('a new order rings the admins who can see orders, and only them', async () => {
    const id = await order();
    const { alerts, unread } = await bell(admin);
    expect(unread).toBe(1);
    expect(alerts).toEqual([
      expect.objectContaining({ kind: 'order_new', title: `طلب جديد #${100000 + id}`, body: expect.stringContaining('شاورما الساقية'), link: `/orders?id=${id}`, read: false }),
    ]);
    expect(await bell(chatsOnly)).toMatchObject({ alerts: [], unread: 0 });
  });

  it('the order link opens that one order in الطلبات', async () => {
    const id = await order();
    await order();
    const one = (await http().get(`/v1/admin/orders?id=${id}`).set(admin).expect(200)).body;
    expect(one.map((o: { id: number }) => o.id)).toEqual([id]);
    await http().get('/v1/admin/orders?id=0').set(admin).expect(400);
  });

  it('needs notifications.read for the bell itself', async () => {
    const staffId = await insertUser('admin', '01000000005', PASSWORD);
    await setPermissions(staffId, ['orders.read']);
    const staff = await signIn('01000000005');
    await http().get('/v1/admin/alerts').set(staff).expect(403);
    await http().get('/v1/admin/alerts').set(customer).expect(403);
  });

  it('keeps read marks per admin; read-all marks only what that admin can see', async () => {
    const first = await order();
    await order();
    const [newest, oldest] = (await bell(admin)).alerts;
    expect(oldest!.title).toBe(`طلب جديد #${100000 + first}`);
    await http().post(`/v1/admin/alerts/${oldest!.id}/read`).set(admin).expect(204);
    await http().post(`/v1/admin/alerts/${oldest!.id}/read`).set(admin).expect(204);
    expect(await bell(admin)).toMatchObject({ unread: 1, alerts: [{ id: newest!.id, read: false }, { id: oldest!.id, read: true }] });
    expect((await bell(other)).unread).toBe(2);
    await http().post('/v1/admin/alerts/read-all').set(admin).expect(204);
    expect((await bell(admin)).unread).toBe(0);
    expect((await bell(other)).unread).toBe(2);
    // An alert this account cannot see cannot be marked either.
    await http().post(`/v1/admin/alerts/${oldest!.id}/read`).set(chatsOnly).expect(404);
    await http().post('/v1/admin/alerts/999999/read').set(admin).expect(404);
  });

  it('pages 50 at a time, newest first', async () => {
    await sql(
      `INSERT INTO admin_alerts (kind, title) VALUES ${Array.from({ length: 55 }, () => '(?, ?)').join(', ')}`,
      Array.from({ length: 55 }, (_, i) => ['order_new', `طلب ${i + 1}`]).flat(),
    );
    const page = await bell(admin);
    expect(page.alerts).toHaveLength(50);
    expect(page.alerts[0]!.title).toBe('طلب 55');
    expect(page.unread).toBe(55);
    const rest = (await http().get(`/v1/admin/alerts?before=${page.next}`).set(admin).expect(200)).body;
    expect(rest.alerts.map((a: Alert) => a.title)).toEqual(['طلب 5', 'طلب 4', 'طلب 3', 'طلب 2', 'طلب 1']);
    expect(rest.next).toBeNull();
  });

  it('a customer message rings once while the chat is unread, then again after an admin read it', async () => {
    await http().post('/v1/me/support/chat/messages').set(customer).send({ text: 'الطلب اتأخر' }).expect(201);
    await http().post('/v1/me/support/chat/messages').set(customer).send({ text: 'فين الطلب؟' }).expect(201);
    let alerts = (await bell(chatsOnly)).alerts;
    expect(alerts).toEqual([expect.objectContaining({ kind: 'chat_message', body: 'الطلب اتأخر', link: expect.stringMatching(/^\/customers\/chats\?chat=\d+$/) })]);
    expect(alerts[0]!.title).toContain('رسالة جديدة');
    const chatId = Number(alerts[0]!.link!.split('=')[1]);
    await http().post(`/v1/admin/support/chats/${chatId}/read`).set(admin).expect(204);
    await http().post('/v1/me/support/chat/messages').set(customer).send({ text: 'تمام' }).expect(201);
    alerts = (await bell(chatsOnly)).alerts;
    expect(alerts.map((a) => a.body)).toEqual(['تمام', 'الطلب اتأخر']);
  });

  it('a new complaint or suggestion rings', async () => {
    await http().post('/v1/me/tickets').set(customer).send({ type: 'complaint', text: 'البطاطس ناقصة' }).expect(201);
    await http().post('/v1/me/tickets').set(customer).send({ type: 'suggestion', text: 'زودوا مطاعم' }).expect(201);
    const { alerts } = await bell(admin);
    expect(alerts).toEqual([
      expect.objectContaining({ kind: 'ticket_new', title: expect.stringContaining('اقتراح جديد'), body: 'زودوا مطاعم', link: '/customers/complaints' }),
      expect.objectContaining({ kind: 'ticket_new', title: expect.stringContaining('شكوى جديدة'), body: 'البطاطس ناقصة' }),
    ]);
    expect((await bell(chatsOnly)).alerts).toEqual([]);
  });

  describe('order problems', () => {
    const problems = async (who: Auth = other) => (await bell(who)).alerts.filter((a) => a.kind === 'order_problem');

    it('a store that does not accept within the minutes set rings once', async () => {
      const id = await order();
      await sql('UPDATE orders SET created_at = now() - INTERVAL 4 MINUTE WHERE id = ?', [id]);
      await watch();
      expect(await problems()).toEqual([]);
      await sql('UPDATE orders SET created_at = now() - INTERVAL 6 MINUTE WHERE id = ?', [id]);
      await watch();
      await watch();
      expect(await problems()).toEqual([expect.objectContaining({ title: `المورد لم يقبل الطلب #${100000 + id}`, link: `/orders?id=${id}` })]);
      expect((await problems())[0]!.body).toContain('شاورما الساقية');
    });

    it('an alert that failed to be raised is tried again the next minute (review fix)', async () => {
      const id = await order();
      await sql('UPDATE orders SET created_at = now() - INTERVAL 6 MINUTE WHERE id = ?', [id]);
      const alerts = app.get(AdminAlertsService);
      const once = vi.spyOn(alerts, 'storeLate').mockRejectedValueOnce(new Error('db hiccup'));
      try {
        await watch();
        expect(await problems()).toEqual([]);
        await watch();
        expect(await problems()).toEqual([expect.objectContaining({ title: `المورد لم يقبل الطلب #${100000 + id}` })]);
      } finally {
        once.mockRestore();
      }
    });

    it('follows the minutes set in the settings', async () => {
      await http().patch('/v1/admin/alerts/settings').set(admin).send({ storeAcceptMinutes: 10 }).expect(200);
      const id = await order();
      await sql('UPDATE orders SET created_at = now() - INTERVAL 6 MINUTE WHERE id = ?', [id]);
      await watch();
      expect(await problems()).toEqual([]);
    });

    it('a platform delivery with no driver after the minutes set rings once; one with a driver does not', async () => {
      const id = await order();
      const taken = await order();
      for (const o of [id, taken]) await http().post(`/v1/partner/orders/${o}/accept`).set(partner).expect(200);
      await sql("UPDATE order_events SET at = now() - INTERVAL 11 MINUTE WHERE status = 'preparing'");
      await sql('UPDATE orders SET driver_id = ? WHERE id = ?', [await insertUser('driver', '01000000009', PASSWORD), taken]);
      await watch();
      await watch();
      expect(await problems()).toEqual([expect.objectContaining({ title: `لا يوجد مندوب للطلب #${100000 + id}` })]);
    });

    it('a cancel or a reject rings; the admin who cancelled has it read already', async () => {
      const byCustomer = await order();
      await http().post(`/v1/me/orders/${byCustomer}/cancel`).set(customer).send({ reason: 'too_slow' }).expect(200);
      const rejected = await order();
      await http().post(`/v1/partner/orders/${rejected}/reject`).set(partner).send({ reason: 'item_unavailable' }).expect(200);
      const byAdmin = await order();
      await http().post(`/v1/admin/orders/${byAdmin}/cancel`).set(admin).send({ party: 'courier', reason: 'no_courier' }).expect(200);

      const seen = await problems();
      expect(seen.map((a) => a.title)).toEqual([`تم إلغاء الطلب #${100000 + byAdmin}`, `رفض المورد الطلب #${100000 + rejected}`, `تم إلغاء الطلب #${100000 + byCustomer}`]);
      expect(seen.every((a) => !a.read)).toBe(true);
      expect(seen[2]!.body).toContain('الطلب اتأخر');
      const mine = await problems(admin);
      expect(mine.map((a) => a.read)).toEqual([true, false, false]);
    });
  });

  it('pushes each alert live to the sockets whose keys can see it', async () => {
    const seen = await connect(other);
    const blind = await connect(chatsOnly);
    const got: AdminAlertPush[] = [];
    const missed: AdminAlertPush[] = [];
    seen.on(ADMIN_ALERT_EVENT, (p: AdminAlertPush) => got.push(p));
    blind.on(ADMIN_ALERT_EVENT, (p: AdminAlertPush) => missed.push(p));
    const id = await order();
    await new Promise((r) => setTimeout(r, 200));
    expect(got).toEqual([{ alert: expect.objectContaining({ kind: 'order_new', title: `طلب جديد #${100000 + id}`, read: false }), readBy: null }]);
    expect(missed).toEqual([]);
  });

  it('the settings need their key, take whole minutes 1–240 and are audited', async () => {
    expect((await http().get('/v1/admin/alerts/settings').set(admin).expect(200)).body).toEqual({ storeAcceptMinutes: 5, driverWaitMinutes: 10 });
    await http().get('/v1/admin/alerts/settings').set(chatsOnly).expect(403);
    await http().patch('/v1/admin/alerts/settings').set(admin).send({ driverWaitMinutes: 0 }).expect(400);
    await http().patch('/v1/admin/alerts/settings').set(admin).send({ driverWaitMinutes: 2.5 }).expect(400);
    expect((await http().patch('/v1/admin/alerts/settings').set(admin).send({ driverWaitMinutes: 15 }).expect(200)).body).toEqual({ storeAcceptMinutes: 5, driverWaitMinutes: 15 });
    const [entry] = await sql<{ action: string; actor_id: number }[]>("SELECT action, actor_id FROM audit_log WHERE action = 'settings.alerts'");
    expect(entry).toMatchObject({ action: 'settings.alerts', actor_id: adminId });
  });

  it('the hourly sweep deletes alerts older than 30 days', async () => {
    await sql("INSERT INTO admin_alerts (kind, title, created_at) VALUES ('order_new', 'قديم', now() - INTERVAL 31 DAY), ('order_new', 'جديد', now() - INTERVAL 29 DAY)");
    await app.get(RetentionService).sweep();
    expect((await bell(admin)).alerts.map((a) => a.title)).toEqual(['جديد']);
  });
});
