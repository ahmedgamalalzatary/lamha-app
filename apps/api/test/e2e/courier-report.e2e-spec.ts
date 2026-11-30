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
const SQUARE = [
  { lat: 29.25, lng: 30.78 },
  { lat: 29.36, lng: 30.78 },
  { lat: 29.36, lng: 30.9 },
  { lat: 29.25, lng: 30.9 },
];

describe('إحصائيات المندوبين (e2e, D16)', () => {
  let app: INestApplication<App>;
  const http = () => request(app.getHttpServer());
  let admin: { Authorization: string };
  let store: number;
  let customer: number;

  const signIn = async (phone: string) => ({
    Authorization: `Bearer ${(await http().post('/v1/auth/login').send({ phone, password: PASSWORD }).expect(201)).body.accessToken}`,
  });
  async function courier(phone: string, first: string) {
    const id = await insertUser('driver', phone, PASSWORD);
    await sql("UPDATE users SET first_name = ?, last_name = '' WHERE id = ?", [first, id]);
    await sql('INSERT INTO drivers (user_id) VALUES (?)', [id]);
    return id;
  }
  /** Taken at `taken` (UTC), delivered `minutes` later. */
  async function delivery(driver: number | null, taken: string, minutes: number, fee = 20, earning = 15, status = 'delivered') {
    const res = await sql<ResultSetHeader>(
      `INSERT INTO orders (customer_id, store_id, request_id, status, mode, items_total, delivery_fee, total, payout_option, app_percent, app_share, store_gets, store_from_driver, driver_id, taken_at, driver_fee)
       VALUES (?, ?, UUID(), ?, 'delivery', 100, ?, 120, 'app_share', 10, 10, 0, 0, ?, ?, ?)`,
      [customer, store, status, fee, driver, taken, earning],
    );
    const done = new Date(Date.parse(`${taken.replace(' ', 'T')}Z`) + minutes * 60_000).toISOString().slice(0, 19).replace('T', ' ');
    if (status === 'delivered') await sql(`INSERT INTO order_events (order_id, status, at) VALUES (?, 'delivered', ${UTC})`, [res.insertId, done]);
  }

  beforeAll(async () => {
    app = await createTestApp();
  });
  beforeEach(async () => {
    await resetDb();
    await insertUser('admin', '01000000001', PASSWORD);
    admin = await signIn('01000000001');
    const zone = (await http().post('/v1/admin/zones').set(admin).send({ name: 'الفيوم', polygon: SQUARE, active: true }).expect(201)).body.id;
    store = await insertStore({ name: 'شاورما الساقية' });
    await sql('UPDATE stores SET zone_id = ? WHERE id = ?', [zone, store]);
    customer = await insertUser('customer', '01100000001', PASSWORD);
  });
  afterAll(async () => {
    await app.close();
  });

  it("counts each courier's delivered orders in the period, from taking it to تم التوصيل", async () => {
    const fast = await courier('01200000001', 'كريم');
    const slow = await courier('01200000002', 'سامح');
    for (const t of ['2026-11-02 10:00:00', '2026-11-02 12:00:00', '2026-11-03 10:00:00']) await delivery(fast, t, 20);
    for (const t of ['2026-11-04 10:00:00', '2026-11-04 12:00:00', '2026-11-04 14:00:00']) await delivery(slow, t, 40, 30, 20);
    // Outside: delivered on the 21st in Cairo (23:00 UTC on the 20th + 40 minutes), and one not delivered.
    await delivery(fast, '2026-11-20 22:30:00', 40);
    await delivery(fast, '2026-11-05 10:00:00', 10, 20, 15, 'cancelled');

    const res = (await http().get(`/v1/admin/reports/couriers?${PERIOD}`).set(admin).expect(200)).body;
    expect(res.kpis).toEqual({
      orders: 6,
      couriers: 2,
      fees: 150,
      commission: 45,
      averageFee: 25,
      averageMinutes: 30,
      perCourierDay: 2,
      concentration: 50,
      slowest: { name: 'سامح', minutes: 40 },
    });
    expect(res.couriers.map((c: { id: number; speed: string; days: number }) => [c.id, c.speed, c.days])).toEqual([
      [fast, 'fast', 2],
      [slow, 'slow', 1],
    ]);
    expect(res.couriers[0]).toMatchObject({ name: 'كريم', phone: '01200000001', orders: 3, fees: 60, earnings: 45, averageMinutes: 20 });
    expect(res.zones).toEqual([{ zone: 'الفيوم', orders: 6, couriers: 2, fees: 150, averageMinutes: 30 }]);
    expect(res.top.fastest.map((c: { id: number }) => c.id)).toEqual([fast, slow]);
  });

  it('checks the period and is for the admin only', async () => {
    await http().get('/v1/admin/reports/couriers?from=2026-11-20&to=2026-11-01').set(admin).expect(400);
    await http().get(`/v1/admin/reports/couriers?${PERIOD}`).set(await signIn('01100000001')).expect(403);
  });
});
