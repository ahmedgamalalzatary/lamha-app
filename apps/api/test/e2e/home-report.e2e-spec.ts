import type { INestApplication } from '@nestjs/common';
import { cairoDay } from '@tawsela/shared';
import type { ResultSetHeader } from 'mysql2/promise';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { createTestApp } from '../utils/app.js';
import { insertStore } from '../utils/catalog.js';
import { insertUser, resetDb, sql } from '../utils/db.js';

const PASSWORD = 'secret123';
/** A UTC time as the test session's own time zone (a dev MySQL may run in Cairo time). */
const UTC = "CONVERT_TZ(?, '+00:00', @@session.time_zone)";

describe('الرئيسية: the home report (e2e, D2)', () => {
  let app: INestApplication<App>;
  const http = () => request(app.getHttpServer());
  let admin: { Authorization: string };
  let store: number;

  const signIn = async (phone: string) => ({
    Authorization: `Bearer ${(await http().post('/v1/auth/login').send({ phone, password: PASSWORD }).expect(201)).body.accessToken}`,
  });

  /** An order placed at `placed` (UTC "YYYY-MM-DD HH:MM:SS"), and delivered at `delivered` when given. */
  async function order(customer: number, status: string, placed: string, money: { total: number; appShare: number }, delivered?: string) {
    const res = await sql<ResultSetHeader>(
      `INSERT INTO orders (customer_id, store_id, request_id, status, mode, items_total, delivery_fee, total, payout_option, app_percent, app_share, store_gets, store_from_driver, created_at)
       VALUES (?, ?, UUID(), ?, 'delivery', 0, 0, ?, 'app_share', 10, ?, 0, 0, ${UTC})`,
      [customer, store, status, money.total, money.appShare, placed],
    );
    await sql(`INSERT INTO order_events (order_id, status, at) VALUES (?, ?, ${UTC})`, [res.insertId, 'pending_review', placed]);
    if (delivered) await sql(`INSERT INTO order_events (order_id, status, at) VALUES (?, ?, ${UTC})`, [res.insertId, 'delivered', delivered]);
    return res.insertId;
  }

  const customer = async (phone: string, created: string) => {
    const id = await insertUser('customer', phone, PASSWORD);
    await sql(`UPDATE users SET created_at = ${UTC} WHERE id = ?`, [created, id]);
    return id;
  };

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

  it('counts the period in Cairo days, and the orders going now whatever the period', async () => {
    // Customers: two signed up on 10 Nov (Cairo), one before.
    const old = await customer('01554459190', '2026-09-01 10:00:00');
    const mona = await customer('01554459191', '2026-11-10 08:00:00');
    // 22:30 UTC on the 9th is already the 10th in Cairo.
    const sara = await customer('01554459192', '2026-11-09 22:30:00');
    await sql('UPDATE users SET deleted_at = NOW() WHERE id = ?', [await customer('01554459193', '2026-11-10 09:00:00')]);

    // The old customer's first delivery was in October: not a first order in the period.
    await order(old, 'delivered', '2026-10-05 10:00:00', { total: 100, appShare: 10 }, '2026-10-05 11:00:00');
    await order(old, 'delivered', '2026-11-10 10:00:00', { total: 200, appShare: 20 }, '2026-11-10 11:00:00');
    // Mona's first delivery, in the period.
    await order(mona, 'delivered', '2026-11-11 10:00:00', { total: 150.5, appShare: 15.05 }, '2026-11-11 11:00:00');
    // Placed in the period, delivered after it: counted as placed, not as delivered.
    await order(sara, 'delivered', '2026-11-12 21:00:00', { total: 80, appShare: 8 }, '2026-11-12 22:30:00');
    // Placed and stopped in the period.
    await order(sara, 'cancelled', '2026-11-11 12:00:00', { total: 60, appShare: 6 });
    // Going now, placed before the period.
    await order(sara, 'preparing', '2026-11-01 12:00:00', { total: 60, appShare: 6 });
    await order(mona, 'preparing', '2026-11-11 13:00:00', { total: 60, appShare: 6 });
    await order(mona, 'pending_review', '2026-11-11 14:00:00', { total: 60, appShare: 6 });
    await order(mona, 'out_for_delivery', '2026-11-11 15:00:00', { total: 60, appShare: 6 });

    const report = (await http().get('/v1/admin/reports/home?from=2026-11-10&to=2026-11-12').set(admin).expect(200)).body;
    expect(report).toEqual({
      days: { from: '2026-11-10', to: '2026-11-12' },
      current: { pending_review: 1, awaiting_approval: 0, preparing: 2, ready: 0, out_for_delivery: 1 },
      delivered: 2,
      sales: 350.5,
      commission: 35.05,
      orders: 7,
      signUps: 2,
      firstOrders: 1,
    });
  });

  it('opens on the last 30 days, and is for admins only', async () => {
    const report = (await http().get('/v1/admin/reports/home').set(admin).expect(200)).body;
    expect(report).toMatchObject({ days: { to: cairoDay(new Date()) }, delivered: 0, sales: 0, commission: 0, orders: 0, signUps: 0, firstOrders: 0 });
    await http().get('/v1/admin/reports/home?from=2026-11-20&to=2026-11-10').set(admin).expect(400).expect(({ body }) => expect(body.code).toBe('REPORT_PERIOD'));
    await insertUser('partner', '01000000002', PASSWORD);
    await http().get('/v1/admin/reports/home').set(await signIn('01000000002')).expect(403);
    await http().get('/v1/admin/reports/home').expect(401);
  });
});
