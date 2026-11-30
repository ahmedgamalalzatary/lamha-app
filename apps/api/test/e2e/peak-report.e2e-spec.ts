import type { INestApplication } from '@nestjs/common';
import type { ResultSetHeader } from 'mysql2/promise';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { createTestApp } from '../utils/app.js';
import { insertStore } from '../utils/catalog.js';
import { insertUser, resetDb, sql } from '../utils/db.js';

const PASSWORD = 'secret123';
/** A UTC time as the test session's own time zone (a dev MySQL may run in Cairo time). */
const UTC = "CONVERT_TZ(?, '+00:00', @@session.time_zone)";

/** "YYYY-MM-DD HH:MM:SS" in UTC, `minutes` after `base`. */
const plus = (base: string, minutes: number) => new Date(new Date(`${base.replace(' ', 'T')}Z`).getTime() + minutes * 60_000).toISOString().slice(0, 19).replace('T', ' ');

describe('تقرير ساعات الذروة (e2e, D9)', () => {
  let app: INestApplication<App>;
  const http = () => request(app.getHttpServer());
  let admin: { Authorization: string };
  let customer: number;
  let store: number;

  const signIn = async (phone: string) => ({
    Authorization: `Bearer ${(await http().post('/v1/auth/login').send({ phone, password: PASSWORD }).expect(201)).body.accessToken}`,
  });

  /** An order placed at `placed` (UTC) that went through each step `steps` minutes after it. */
  async function order(placed: string, status: string, steps: Partial<Record<'preparing' | 'ready' | 'delivered', number>> = {}, total = 100) {
    const res = await sql<ResultSetHeader>(
      `INSERT INTO orders (customer_id, store_id, request_id, status, mode, items_total, delivery_fee, total, payout_option, app_percent, app_share, store_gets, store_from_driver, created_at)
       VALUES (?, ?, UUID(), ?, 'delivery', 0, 20, ?, 'app_share', 10, 10, 0, 0, ${UTC})`,
      [customer, store, status, total, placed],
    );
    await sql(`INSERT INTO order_events (order_id, status, at) VALUES (?, 'pending_review', ${UTC})`, [res.insertId, placed]);
    for (const [step, after] of Object.entries(steps)) {
      await sql(`INSERT INTO order_events (order_id, status, at) VALUES (?, ?, ${UTC})`, [res.insertId, step, plus(placed, after)]);
    }
  }

  beforeAll(async () => {
    app = await createTestApp();
  });
  beforeEach(async () => {
    await resetDb();
    await insertUser('admin', '01000000001', PASSWORD);
    admin = await signIn('01000000001');
    customer = await insertUser('customer', '01554459196', PASSWORD);
    // Promises 40 minutes.
    store = await insertStore({ name: 'شاورما الساقية' });
    await sql('UPDATE stores SET delivery_minutes = 40 WHERE id = ?', [store]);
  });
  afterAll(async () => {
    await app.close();
  });

  it('counts the orders placed in the period by Cairo hour and weekday', async () => {
    // 17:00 UTC is 19:00 in Cairo; 2026-11-10 is a Tuesday.
    await order('2026-11-10 17:00:00', 'delivered', { preparing: 5, ready: 20, delivered: 50 }, 200);
    await order('2026-11-10 17:10:00', 'delivered', { preparing: 5, ready: 20, delivered: 30 }, 100);
    await order('2026-11-11 17:20:00', 'cancelled');
    await order('2026-11-11 08:00:00', 'delivered', { preparing: 2, ready: 10, delivered: 25 });
    // Outside the period.
    await order('2026-11-09 17:00:00', 'delivered', { delivered: 30 });

    const res = await http().get('/v1/admin/reports/peak-hours?from=2026-11-10&to=2026-11-11').set(admin).expect(200);
    expect(res.body.kpis).toEqual({ orders: 4, avgPerDay: 2, peakHour: 19, peakHours: [19, 10], busiestDay: 2, concentration: 100 });
    expect(res.body.heat[2][19]).toBe(2);
    expect(res.body.heat[3][19]).toBe(1);
    expect(res.body.heat[3][10]).toBe(1);
    expect(res.body.hours[19]).toEqual({ hour: 19, orders: 3, avgPerDay: 1.5, delivered: 2, cancelled: 1, late: 1, deliveryMinutes: 40, value: 150, peak: true });
    expect(res.body.hours[10]).toMatchObject({ orders: 1, deliveryMinutes: 25, late: 0 });
  });

  it('is for the admin only, and checks the period', async () => {
    await http().get('/v1/admin/reports/peak-hours').set(await signIn('01554459196')).expect(403);
    expect((await http().get('/v1/admin/reports/peak-hours?from=2026-11-12&to=2026-11-10').set(admin).expect(400)).body.code).toBe('REPORT_PERIOD');
    const none = await http().get('/v1/admin/reports/peak-hours').set(admin).expect(200);
    expect(none.body.kpis.peakHour).toBeNull();
    expect(none.body.hours).toHaveLength(24);
  });
});
