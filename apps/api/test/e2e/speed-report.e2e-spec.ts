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
const plus = (base: string, minutes: number) => new Date(new Date(`${base.replace(' ', 'T')}Z`).getTime() + minutes * 60_000).toISOString().slice(0, 19).replace('T', ' ');

type Step = 'awaiting_approval' | 'preparing' | 'ready' | 'out_for_delivery';

describe('تقرير سرعة القبول والتجهيز (e2e, D10)', () => {
  let app: INestApplication<App>;
  const http = () => request(app.getHttpServer());
  let admin: { Authorization: string };
  let customer: number;
  let courier: number;
  let shawarma: number;
  let koshary: number;

  const signIn = async (phone: string) => ({
    Authorization: `Bearer ${(await http().post('/v1/auth/login').send({ phone, password: PASSWORD }).expect(201)).body.accessToken}`,
  });

  /** An order placed at `placed` (UTC) that reached each step `steps` minutes after it, taken by `driver` `taken` minutes after. */
  async function order(store: number, placed: string, steps: Partial<Record<Step, number>>, driver?: { id: number; taken: number }) {
    const res = await sql<ResultSetHeader>(
      `INSERT INTO orders (customer_id, store_id, request_id, status, mode, items_total, delivery_fee, total, payout_option, app_percent, app_share, store_gets, store_from_driver, driver_id, taken_at, created_at)
       VALUES (?, ?, UUID(), 'ready', 'delivery', 0, 20, 100, 'app_share', 10, 10, 0, 0, ?, ?, ${UTC})`,
      // taken_at is a DATETIME kept in UTC as is.
      [customer, store, driver?.id ?? null, driver ? plus(placed, driver.taken) : null, placed],
    );
    for (const [step, after] of Object.entries(steps)) {
      await sql(`INSERT INTO order_events (order_id, status, at) VALUES (?, ?, ${UTC})`, [res.insertId, step, plus(placed, after)]);
    }
    return res.insertId;
  }

  beforeAll(async () => {
    app = await createTestApp();
  });
  beforeEach(async () => {
    await resetDb();
    const adminId = await insertUser('admin', '01000000001', PASSWORD);
    admin = await signIn('01000000001');
    customer = await insertUser('customer', '01554459196', PASSWORD);
    courier = await insertUser('driver', '01000000003', PASSWORD);
    shawarma = await insertStore({ name: 'شاورما الساقية' });
    koshary = await insertStore({ name: 'كشري الحادقة' });

    await order(shawarma, '2026-11-10 10:00:00', { preparing: 4, ready: 20 }, { id: courier, taken: 6 });
    await order(shawarma, '2026-11-10 11:00:00', { preparing: 6, ready: 30 }, { id: courier, taken: 8 });
    // A pharmacy request: its answer is the price.
    await order(koshary, '2026-11-11 10:00:00', { awaiting_approval: 3, preparing: 15, ready: 25 });
    // The admin gave this one to the courier: not his taking.
    const given = await order(koshary, '2026-11-11 12:00:00', { preparing: 1, ready: 9 }, { id: courier, taken: 30 });
    await sql(
      "INSERT INTO audit_log (actor_id, actor_name, action, target_type, target_id, target_name, details, created_at) VALUES (?, 'Test admin', 'order.assign', 'order', ?, ?, '{}', NOW())",
      [adminId, given, `#${100000 + given}`],
    );
    // Before the period.
    await order(shawarma, '2026-11-09 10:00:00', { preparing: 50, ready: 100 });
  });
  afterAll(async () => {
    await app.close();
  });

  it('averages each store\'s minutes to accept and prepare, and each courier\'s to take an offer', async () => {
    const res = await http().get('/v1/admin/reports/speed?from=2026-11-10&to=2026-11-11').set(admin).expect(200);
    expect(res.body.kpis).toEqual({ accept: 3.5, prepare: 14.5, take: 2, accepted: 4, taken: 2 });
    expect(res.body.stores).toEqual([
      { id: koshary, name: 'كشري الحادقة', orders: 2, accept: 2, prepare: 9, total: 11 },
      { id: shawarma, name: 'شاورما الساقية', orders: 2, accept: 5, prepare: 20, total: 25 },
    ]);
    expect(res.body.couriers).toEqual([{ id: courier, name: 'Test driver', orders: 2, take: 2 }]);
  });

  it('without تم التجهيز the store prepares until the courier leaves with it (B4)', async () => {
    await order(shawarma, '2026-11-12 10:00:00', { preparing: 2, out_for_delivery: 14 });
    await order(shawarma, '2026-11-12 11:00:00', { preparing: 2, ready: 10, out_for_delivery: 30 });
    const res = await http().get('/v1/admin/reports/speed?from=2026-11-12&to=2026-11-12').set(admin).expect(200);
    expect(res.body.stores).toEqual([{ id: shawarma, name: 'شاورما الساقية', orders: 2, accept: 2, prepare: 10, total: 12 }]);
  });

  it('is for the admin only, and checks the period', async () => {
    await http().get('/v1/admin/reports/speed').set(await signIn('01554459196')).expect(403);
    expect((await http().get('/v1/admin/reports/speed?from=2026-11-12&to=2026-11-10').set(admin).expect(400)).body.code).toBe('REPORT_PERIOD');
  });
});
