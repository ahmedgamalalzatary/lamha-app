import type { INestApplication } from '@nestjs/common';
import type { ResultSetHeader } from 'mysql2/promise';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { createTestApp } from '../utils/app.js';
import { insertStore, linkPartner } from '../utils/catalog.js';
import { insertUser, resetDb, sql } from '../utils/db.js';

const PASSWORD = 'secret123';
/** A UTC time as the test session's own time zone (a dev MySQL may run in Cairo time). */
const UTC = "CONVERT_TZ(?, '+00:00', @@session.time_zone)";

interface Stop {
  status?: 'cancelled' | 'rejected';
  placed: string;
  at: string | null;
  stage?: string | null;
  party?: string | null;
  reason?: string | null;
  note?: string | null;
  total?: number;
  appShare?: number;
  driver?: number | null;
}

describe('تقرير الطلبات الملغية (e2e, D8)', () => {
  let app: INestApplication<App>;
  const http = () => request(app.getHttpServer());
  let admin: { Authorization: string };
  let customer: number;
  let courier: number;
  let a: number;
  let b: number;

  const signIn = async (phone: string) => ({
    Authorization: `Bearer ${(await http().post('/v1/auth/login').send({ phone, password: PASSWORD }).expect(201)).body.accessToken}`,
  });

  async function stopped(store: number, s: Stop) {
    const res = await sql<ResultSetHeader>(
      `INSERT INTO orders (customer_id, store_id, request_id, status, mode, items_total, delivery_fee, total, payout_option, app_percent, app_share, store_gets, store_from_driver,
         driver_id, cancel_party, cancel_reason, cancel_note, cancel_stage, cancelled_at, created_at)
       VALUES (?, ?, UUID(), ?, 'delivery', 0, 20, ?, 'app_share', 10, ?, 0, 0, ?, ?, ?, ?, ?, ?, ${UTC})`,
      [customer, store, s.status ?? 'cancelled', s.total ?? 100, s.appShare ?? 10, s.driver ?? null, s.party ?? null, s.reason ?? null, s.note ?? null, s.stage ?? null, s.at, s.placed],
    );
    return res.insertId;
  }

  async function delivered(store: number, at: string) {
    const res = await sql<ResultSetHeader>(
      `INSERT INTO orders (customer_id, store_id, request_id, status, mode, items_total, delivery_fee, total, payout_option, app_percent, app_share, store_gets, store_from_driver, created_at)
       VALUES (?, ?, UUID(), 'delivered', 'delivery', 100, 20, 120, 'app_share', 10, 10, 90, 90, ${UTC})`,
      [customer, store, at],
    );
    await sql(`INSERT INTO order_events (order_id, status, at) VALUES (?, 'delivered', ${UTC})`, [res.insertId, at]);
  }

  beforeAll(async () => {
    app = await createTestApp();
  });
  beforeEach(async () => {
    await resetDb();
    await insertUser('admin', '01000000001', PASSWORD);
    admin = await signIn('01000000001');
    customer = await insertUser('customer', '01554459196', PASSWORD);
    courier = await insertUser('driver', '01000000003', PASSWORD);
    a = await insertStore({ name: 'شاورما الساقية' });
    b = await insertStore({ name: 'كشري الحادقة' });
  });
  afterAll(async () => {
    await app.close();
  });

  it('counts the orders stopped in the period, by when they stopped', async () => {
    // 08:00 UTC is 10:00 in Cairo.
    const first = await stopped(a, {
      placed: '2026-11-10 08:00:00',
      at: '2026-11-10 08:20:00',
      stage: 'pending_review',
      party: 'customer',
      reason: 'changed_mind',
      total: 150,
      appShare: 15,
    });
    const second = await stopped(b, {
      status: 'rejected',
      placed: '2026-11-11 17:00:00',
      at: '2026-11-11 17:10:00',
      stage: 'pending_review',
      party: 'supplier',
      reason: 'other',
      note: 'الفرن عطلان',
    });
    await stopped(a, {
      placed: '2026-11-12 09:00:00',
      at: '2026-11-12 09:40:00',
      stage: 'out_for_delivery',
      party: 'courier',
      reason: 'courier_delay',
      driver: courier,
    });
    // Rejected from an old app: no reason.
    await stopped(b, { status: 'rejected', placed: '2026-11-12 10:00:00', at: '2026-11-12 10:05:00', stage: 'pending_review', party: 'supplier' });
    // Placed in the period, stopped after it; and one stopped before it.
    await stopped(a, { placed: '2026-11-12 21:00:00', at: '2026-11-13 08:00:00', party: 'customer', reason: 'changed_mind' });
    await stopped(a, { placed: '2026-11-09 08:00:00', at: '2026-11-09 08:10:00', party: 'customer', reason: 'changed_mind' });
    for (const at of ['2026-11-10 10:00:00', '2026-11-11 10:00:00', '2026-11-12 10:00:00', '2026-11-12 11:00:00']) await delivered(a, at);

    const res = await http().get('/v1/admin/reports/cancellations?from=2026-11-10&to=2026-11-12').set(admin).expect(200);
    expect(res.body.days).toEqual({ from: '2026-11-10', to: '2026-11-12' });
    expect(res.body.kpis).toEqual({ count: 4, rate: 50, value: 450, commission: 45, avgMinutes: 19, late: 1, uncategorized: 1 });
    expect(res.body.byParty.map((g: { key: string; count: number }) => [g.key, g.count])).toEqual([
      ['supplier', 2],
      ['customer', 1],
      ['courier', 1],
    ]);
    expect(res.body.daily).toEqual([
      { day: '2026-11-10', count: 1, total: 1 },
      { day: '2026-11-11', count: 1, total: 2 },
      { day: '2026-11-12', count: 2, total: 4 },
    ]);
    expect(res.body.byHour[10]).toBe(1);
    expect(res.body.byHour[19]).toBe(1);
    expect(res.body.topCouriers).toEqual([{ id: courier, name: 'Test driver', count: 1 }]);
    expect(res.body.topStores.map((s: { name: string; count: number }) => [s.name, s.count])).toEqual([
      ['شاورما الساقية', 2],
      ['كشري الحادقة', 2],
    ]);
    expect(res.body.notes).toContain('1 طلب ملغي من غير سبب: اترفض من نسخة قديمة من التطبيق أو اتلغى قبل ما الأسباب تتسجل.');

    const rows = res.body.rows as { id: number; code: string; store: { name: string }; customer: { phone: string }; note: string | null; minutes: number; status: string }[];
    expect(rows).toHaveLength(4);
    expect(rows.at(-1)).toMatchObject({ id: first, code: String(100000 + first), store: { name: 'شاورما الساقية' }, customer: { phone: '01554459196' }, minutes: 20, status: 'cancelled' });
    expect(rows.find((r) => r.id === second)).toMatchObject({ status: 'rejected', note: 'الفرن عطلان', minutes: 10 });
  });

  it('is for the admin only, and checks the period', async () => {
    await linkPartner(await insertUser('partner', '01000000002', PASSWORD), a);
    await http().get('/v1/admin/reports/cancellations').set(await signIn('01000000002')).expect(403);
    const bad = await http().get('/v1/admin/reports/cancellations?from=2026-11-12&to=2026-11-10').set(admin).expect(400);
    expect(bad.body.code).toBe('REPORT_PERIOD');
    const none = await http().get('/v1/admin/reports/cancellations').set(admin).expect(200);
    expect(none.body.kpis.count).toBe(0);
    expect(none.body.daily).toHaveLength(30);
  });
});
