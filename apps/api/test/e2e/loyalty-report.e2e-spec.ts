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

describe('العملاء الأوفياء لكل مورد (e2e, D15)', () => {
  let app: INestApplication<App>;
  const http = () => request(app.getHttpServer());
  let admin: { Authorization: string };
  let store: number;
  let other: number;

  const signIn = async (phone: string) => ({
    Authorization: `Bearer ${(await http().post('/v1/auth/login').send({ phone, password: PASSWORD }).expect(201)).body.accessToken}`,
  });
  async function customer(phone: string, first: string) {
    const id = await insertUser('customer', phone, PASSWORD);
    await sql("UPDATE users SET first_name = ?, last_name = '' WHERE id = ?", [first, id]);
    return id;
  }
  async function order(customerId: number, status: string, day: string, total = 100, at = store) {
    const res = await sql<ResultSetHeader>(
      `INSERT INTO orders (customer_id, store_id, request_id, status, mode, items_total, delivery_fee, total, payout_option, app_percent, app_share, store_gets, store_from_driver, created_at)
       VALUES (?, ?, UUID(), ?, 'delivery', 0, 20, ?, 'app_share', 10, 10, 0, 0, ${UTC})`,
      [customerId, at, status, total, `${day} 10:00:00`],
    );
    return res.insertId;
  }
  const rate = (orderId: number, customerId: number, stars: number) =>
    sql("INSERT INTO ratings (order_id, customer_id, store_id, stars, tags) VALUES (?, ?, ?, ?, '[]')", [orderId, customerId, store, stars]);

  beforeAll(async () => {
    app = await createTestApp();
  });
  beforeEach(async () => {
    await resetDb();
    await insertUser('admin', '01000000001', PASSWORD);
    admin = await signIn('01000000001');
    store = await insertStore({ name: 'شاورما الساقية' });
    other = await insertStore({ name: 'كشري التحرير' });
  });
  afterAll(async () => {
    await app.close();
  });

  it("puts each of the supplier's customers in its segments, with their rating and complaints", async () => {
    const vip = await customer('01100000001', 'منى');
    await order(vip, 'delivered', '2026-05-01');
    for (const day of ['2026-11-02', '2026-11-04', '2026-11-06', '2026-11-08', '2026-11-10']) await rate(await order(vip, 'delivered', day, 200), vip, 5);
    await order(vip, 'delivered', '2026-11-05', 5000, other);

    const newbie = await customer('01100000002', 'عمر');
    await rate(await order(newbie, 'delivered', '2026-11-15', 80), newbie, 2);

    const complainer = await customer('01100000003', 'سارة');
    await order(complainer, 'delivered', '2026-06-01');
    const bad = await order(complainer, 'delivered', '2026-11-12', 120);
    await sql("INSERT INTO tickets (customer_id, type, order_id, text) VALUES (?, 'complaint', ?, 'الأكل وصل بارد')", [complainer, bad]);
    await sql("INSERT INTO tickets (customer_id, type, order_id, text) VALUES (?, 'suggestion', ?, 'زودوا الصوص')", [complainer, bad]);

    const lapsed = await customer('01100000004', 'هالة');
    await order(lapsed, 'delivered', '2026-09-01');
    const quiet = await customer('01100000005', 'علا');
    await order(quiet, 'delivered', '2026-10-15');
    const elsewhere = await customer('01100000006', 'ريم');
    await order(elsewhere, 'delivered', '2026-11-10', 100, other);
    await sql("INSERT INTO push_tokens (user_id, token) VALUES (?, 'ExponentPushToken[vip]')", [vip]);

    const res = (await http().get(`/v1/admin/reports/loyal-customers?storeId=${store}&${PERIOD}`).set(admin).expect(200)).body;
    expect(res.store).toEqual({ id: store, name: 'شاورما الساقية' });
    expect(res.counts).toEqual({ new: 1, repeat: 1, vip: 1, troubled: 2, lapsed: 1 });
    const byName = Object.fromEntries(res.rows.map((r: { name: string }) => [r.name, r]));
    expect(Object.keys(byName).sort()).toEqual(['سارة', 'منى', 'هالة', 'عمر'].sort());
    expect(byName['منى']).toMatchObject({ id: vip, firstOrder: '2026-05-01', lastOrder: '2026-11-10', orders: 5, delivered: 5, spent: 1000, rating: 5, ratings: 5, complaints: 0, segments: ['repeat', 'vip'], canNotify: true });
    expect(byName['عمر']).toMatchObject({ firstOrder: '2026-11-15', orders: 1, rating: 2, segments: ['new', 'troubled'] });
    expect(byName['سارة']).toMatchObject({ orders: 1, complaints: 1, rating: null, ratings: 0, segments: ['troubled'] });
    expect(byName['هالة']).toMatchObject({ lastOrder: '2026-09-01', orders: 0, spent: 0, segments: ['lapsed'] });
    // Most spent first.
    expect(res.rows[0].name).toBe('منى');
  });

  it('needs a supplier that exists, a good period, and the admin', async () => {
    await http().get(`/v1/admin/reports/loyal-customers?${PERIOD}`).set(admin).expect(400);
    await http().get(`/v1/admin/reports/loyal-customers?storeId=9999&${PERIOD}`).set(admin).expect(404);
    await http().get(`/v1/admin/reports/loyal-customers?storeId=${store}&from=2026-11-20&to=2026-11-01`).set(admin).expect(400);
    await customer('01100000001', 'منى');
    await http().get(`/v1/admin/reports/loyal-customers?storeId=${store}`).set(await signIn('01100000001')).expect(403);
  });
});
