import type { INestApplication } from '@nestjs/common';
import type { ResultSetHeader } from 'mysql2/promise';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { createTestApp } from '../utils/app.js';
import { insertStore } from '../utils/catalog.js';
import { insertUser, resetDb, sql } from '../utils/db.js';

const PASSWORD = 'secret123';
const UTC = "CONVERT_TZ(?, '+00:00', @@session.time_zone)";
const PERIOD = 'from=2026-11-01&to=2026-11-20';

describe('نشاط العملاء (e2e, D14)', () => {
  let app: INestApplication<App>;
  const http = () => request(app.getHttpServer());
  let admin: { Authorization: string };
  let store: number;

  const signIn = async (phone: string) => ({
    Authorization: `Bearer ${(await http().post('/v1/auth/login').send({ phone, password: PASSWORD }).expect(201)).body.accessToken}`,
  });
  async function customer(phone: string, first: string) {
    const id = await insertUser('customer', phone, PASSWORD);
    await sql("UPDATE users SET first_name = ?, last_name = '', created_at = '2026-10-01 10:00:00' WHERE id = ?", [first, id]);
    return id;
  }
  async function order(customerId: number, status: string, at: string, total = 100) {
    const res = await sql<ResultSetHeader>(
      `INSERT INTO orders (customer_id, store_id, request_id, status, mode, items_total, delivery_fee, total, payout_option, app_percent, app_share, store_gets, store_from_driver, created_at)
       VALUES (?, ?, UUID(), ?, 'delivery', 0, 20, ?, 'app_share', 10, 10, 0, 0, ${UTC})`,
      [customerId, store, status, total, at],
    );
    return res.insertId;
  }
  const opened = (userId: number, ...days: string[]) => Promise.all(days.map((day) => sql('INSERT INTO app_opens (user_id, day) VALUES (?, ?)', [userId, day])));

  beforeAll(async () => {
    app = await createTestApp();
  });
  beforeEach(async () => {
    await resetDb();
    await insertUser('admin', '01000000001', PASSWORD);
    admin = await signIn('01000000001');
    store = await insertStore({ name: 'شاورما الساقية' });
  });
  afterAll(async () => {
    await app.close();
  });

  it('lists who opened the app or ordered in the period, their orders, and a suggested action each', async () => {
    const browser = await customer('01100000001', 'منى');
    await opened(browser, '2026-11-03', '2026-11-05', '2026-10-20');
    const loyal = await customer('01100000002', 'عمر');
    await order(loyal, 'delivered', '2026-11-02 10:00:00', 100);
    await order(loyal, 'delivered', '2026-11-04 10:00:00', 50);
    await order(loyal, 'delivered', '2026-11-06 10:00:00', 50);
    await order(loyal, 'delivered', '2026-10-25 10:00:00', 999);
    // Ordered, then opened again later without ordering: still among those who ordered.
    await opened(loyal, '2026-11-02', '2026-11-18');
    const unlucky = await customer('01100000003', 'سارة');
    await order(unlucky, 'rejected', '2026-11-10 10:00:00');
    await order(unlucky, 'cancelled', '2026-11-11 10:00:00');
    const before = await customer('01100000004', 'هالة');
    await opened(before, '2026-10-30');
    await order(before, 'delivered', '2026-10-30 10:00:00');
    const gone = await customer('01100000005', 'ريم');
    await opened(gone, '2026-11-03');
    await sql("UPDATE users SET deleted_at = NOW(), phone = 'deleted-5' WHERE id = ?", [gone]);
    // 23:30 UTC on the 20th is the 21st in Cairo: outside.
    const late = await customer('01100000006', 'علا');
    await order(late, 'delivered', '2026-11-20 23:30:00');
    await sql("INSERT INTO push_tokens (user_id, token) VALUES (?, 'ExponentPushToken[loyal]')", [loyal]);

    const res = (await http().get(`/v1/admin/reports/customers/activity?${PERIOD}`).set(admin).expect(200)).body;
    expect(res.days).toEqual({ from: '2026-11-01', to: '2026-11-20' });
    expect(res.kpis).toEqual({ customers: 3, opened: 2, ordered: 2, browsed: 1, orderedUnseen: 1, conversion: 50, orders: 5 });
    const byName = Object.fromEntries(res.rows.map((r: { name: string }) => [r.name, r]));
    expect(Object.keys(byName).sort()).toEqual(['سارة', 'عمر', 'منى']);
    expect(byName['منى']).toMatchObject({ id: browser, openDays: 2, lastOpened: '2026-11-05', orders: 0, lastOrder: null, action: 'coupon', canNotify: false });
    expect(byName['عمر']).toMatchObject({ openDays: 2, lastOpened: '2026-11-18', orders: 3, delivered: 3, cancelled: 0, spent: 200, lastOrder: '2026-11-06', action: 'loyalty', canNotify: true });
    expect(byName['سارة']).toMatchObject({ openDays: 0, lastOpened: null, orders: 2, delivered: 0, cancelled: 2, spent: 0, lastOrder: '2026-11-11', action: 'call' });
    // Those who ordered first, most orders first.
    expect(res.rows.map((r: { name: string }) => r.name)).toEqual(['عمر', 'سارة', 'منى']);
  });

  it('checks the period and is for the admin only', async () => {
    await http().get('/v1/admin/reports/customers/activity?from=2026-11-20&to=2026-11-01').set(admin).expect(400);
    await customer('01100000001', 'منى');
    await http().get(`/v1/admin/reports/customers/activity?${PERIOD}`).set(await signIn('01100000001')).expect(403);
  });

  it("الطلبات takes one customer's orders (?customerId=), with or without a status", async () => {
    const a = await customer('01100000001', 'منى');
    const b = await customer('01100000002', 'عمر');
    const done = await order(a, 'delivered', '2026-11-02 10:00:00');
    const stopped = await order(a, 'cancelled', '2026-11-03 10:00:00');
    await order(b, 'delivered', '2026-11-02 10:00:00');
    const ids = async (q: string) => (await http().get(`/v1/admin/orders?${q}`).set(admin).expect(200)).body.map((o: { id: number }) => o.id);
    expect(await ids(`customerId=${a}`)).toEqual([stopped, done]);
    expect(await ids(`customerId=${a}&status=delivered`)).toEqual([done]);
    expect(await ids('status=delivered')).toHaveLength(2);
    await http().get('/v1/admin/orders?customerId=abc').set(admin).expect(400);
  });
});
