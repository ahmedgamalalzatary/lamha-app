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

interface Money {
  items: number;
  appShare: number;
  storeGets: number;
  storeFromDriver: number;
}

describe('تقرير الإيرادات and the store\'s التقارير (e2e, D4)', () => {
  let app: INestApplication<App>;
  const http = () => request(app.getHttpServer());
  let admin: { Authorization: string };
  let partner: { Authorization: string };
  let customer: number;
  let driver: number;
  let a: number;
  let b: number;

  const signIn = async (phone: string) => ({
    Authorization: `Bearer ${(await http().post('/v1/auth/login').send({ phone, password: PASSWORD }).expect(201)).body.accessToken}`,
  });

  const NONE: Money = { items: 0, appShare: 0, storeGets: 0, storeFromDriver: 0 };

  /**
   * An order placed at `placed` (UTC), delivered at `delivered` when given, with its lines. A delivery
   * goes with the app's courier unless `courier` is false (a store delivering itself).
   */
  async function order(
    store: number,
    status: string,
    placed: string,
    m: Money = NONE,
    delivered?: string,
    lines: [string, number, number][] = [],
    mode = 'delivery',
    courier = true,
  ) {
    const res = await sql<ResultSetHeader>(
      `INSERT INTO orders (customer_id, store_id, request_id, status, mode, items_total, delivery_fee, total, payout_option, app_percent, app_share, store_gets, store_from_driver, driver_id, created_at)
       VALUES (?, ?, UUID(), ?, ?, ?, 20, ?, 'app_share', 10, ?, ?, ?, ?, ${UTC})`,
      [customer, store, status, mode, m.items, m.items + 20, m.appShare, m.storeGets, m.storeFromDriver, mode === 'delivery' && courier ? driver : null, placed],
    );
    const id = res.insertId;
    await sql(`INSERT INTO order_events (order_id, status, at) VALUES (?, 'pending_review', ${UTC})`, [id, placed]);
    if (delivered) await sql(`INSERT INTO order_events (order_id, status, at) VALUES (?, 'delivered', ${UTC})`, [id, delivered]);
    for (const [name, quantity, price] of lines) {
      await sql("INSERT INTO order_lines (order_id, name, options, removed_ingredients, unit_price, quantity) VALUES (?, ?, '[]', '[]', ?, ?)", [id, name, price, quantity]);
    }
    return id;
  }

  beforeAll(async () => {
    app = await createTestApp();
  });
  beforeEach(async () => {
    await resetDb();
    await insertUser('admin', '01000000001', PASSWORD);
    admin = await signIn('01000000001');
    customer = await insertUser('customer', '01554459196', PASSWORD);
    driver = await insertUser('driver', '01000000003', PASSWORD);
    a = await insertStore({ name: 'شاورما الساقية' });
    b = await insertStore({ name: 'كشري الحادقة' });
    await insertStore({ name: 'بيتزا إيطالي' });
    await linkPartner(await insertUser('partner', '01000000002', PASSWORD), a);
    partner = await signIn('01000000002');

    // 08:00 UTC is 10:00 in Cairo; 17:00 UTC is 19:00.
    await order(a, 'delivered', '2026-11-10 08:00:00', { items: 200, appShare: 20, storeGets: 180, storeFromDriver: 180 }, '2026-11-10 09:00:00', [
      ['شاورما', 2, 85],
      ['بطاطس', 1, 30],
    ]);
    // Payout "nothing": the courier hands the store nothing.
    await order(a, 'delivered', '2026-11-11 08:30:00', { items: 100, appShare: 10, storeGets: 90, storeFromDriver: 0 }, '2026-11-11 09:00:00', [
      ['شاورما', 1, 85],
      ['بيبسي', 1, 15],
    ]);
    await order(a, 'rejected', '2026-11-11 17:00:00');
    await order(a, 'cancelled', '2026-11-12 17:10:00');
    // Before the period.
    await order(a, 'delivered', '2026-11-05 08:00:00', { items: 500, appShare: 50, storeGets: 450, storeFromDriver: 450 }, '2026-11-05 09:00:00', [['شاورما', 9, 50]]);
    // A pickup: no courier hands anything over.
    await order(b, 'delivered', '2026-11-11 10:00:00', { items: 50, appShare: 5, storeGets: 45, storeFromDriver: 45 }, '2026-11-11 10:30:00', [['كشري', 1, 50]], 'pickup');
  });
  afterAll(async () => {
    await app.close();
  });

  it('تقرير الإيرادات: per supplier that sold, most sales first, with the totals', async () => {
    const report = (await http().get('/v1/admin/reports/revenue?from=2026-11-10&to=2026-11-12').set(admin).expect(200)).body;
    expect(report).toEqual({
      days: { from: '2026-11-10', to: '2026-11-12' },
      suppliers: 2,
      totals: { orders: 3, sales: 350, commission: 35, net: 315, rewards: 0, penalties: 0, final: 315 },
      rows: [
        { storeId: a, name: 'شاورما الساقية', orders: 2, sales: 300, commission: 30, net: 270, rewards: 0, penalties: 0, final: 270 },
        { storeId: b, name: 'كشري الحادقة', orders: 1, sales: 50, commission: 5, net: 45, rewards: 0, penalties: 0, final: 45 },
      ],
    });
    await http().get('/v1/admin/reports/revenue').set(partner).expect(403);
    await http().get('/v1/admin/reports/revenue?from=2026-11-12&to=2026-11-10').set(admin).expect(400);
  });

  it("the store's report: counts, the statement, the top items and the busy hours", async () => {
    const report = (await http().get('/v1/reports/store?from=2026-11-10&to=2026-11-12').set(partner).expect(200)).body;
    const hours = Array.from({ length: 24 }, () => 0);
    hours[10] = 2;
    hours[19] = 2;
    expect(report).toEqual({
      days: { from: '2026-11-10', to: '2026-11-12' },
      store: { id: a, name: 'شاورما الساقية' },
      counts: { placed: 4, delivered: 2, rejected: 1, cancelled: 1 },
      statement: { sales: 300, commission: 30, net: 270, fromCouriers: 180, rewards: 0, penalties: 0, final: 270 },
      topItems: [
        { name: 'شاورما', quantity: 3, sales: 255 },
        { name: 'بطاطس', quantity: 1, sales: 30 },
        { name: 'بيبسي', quantity: 1, sales: 15 },
      ],
      hours,
      records: [],
    });
  });

  it("counts the couriers' cash by who carried each order, not by how the store delivers now (review)", async () => {
    const own = await insertStore({ name: 'بيتزا البيت' });
    // Carried by the store's own people, then by the app's couriers after the store switched over.
    await order(own, 'delivered', '2026-11-10 08:00:00', { items: 100, appShare: 10, storeGets: 90, storeFromDriver: 90 }, '2026-11-10 09:00:00', [], 'delivery', false);
    await order(own, 'delivered', '2026-11-11 08:00:00', { items: 100, appShare: 10, storeGets: 90, storeFromDriver: 90 }, '2026-11-11 09:00:00');
    await sql("UPDATE stores SET delivered_by = 'store' WHERE id = ?", [own]);
    const report = (await http().get(`/v1/reports/store?storeId=${own}&from=2026-11-10&to=2026-11-12`).set(admin).expect(200)).body;
    expect(report.statement.fromCouriers).toBe(90);
  });

  it('a partner sees only its own store; the admin picks one', async () => {
    const mine = (await http().get(`/v1/reports/store?storeId=${b}&from=2026-11-10&to=2026-11-12`).set(partner).expect(200)).body;
    expect(mine.store.id).toBe(a);
    const theirs = (await http().get(`/v1/reports/store?storeId=${b}&from=2026-11-10&to=2026-11-12`).set(admin).expect(200)).body;
    expect(theirs).toMatchObject({ store: { id: b, name: 'كشري الحادقة' }, statement: { sales: 50, fromCouriers: 0 } });
    await http().get('/v1/reports/store').set(admin).expect(400);
    await http().get('/v1/reports/store').set(await signIn('01554459196')).expect(403);
  });
});
