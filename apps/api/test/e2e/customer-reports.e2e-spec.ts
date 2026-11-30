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

describe('تقارير العملاء (e2e, D11)', () => {
  let app: INestApplication<App>;
  const http = () => request(app.getHttpServer());
  let admin: { Authorization: string };
  let store: number;
  let ids: Record<'old' | 'recent' | 'quiet' | 'blocked' | 'week' | 'seven' | 'gone', number>;

  const signIn = async (phone: string) => ({
    Authorization: `Bearer ${(await http().post('/v1/auth/login').send({ phone, password: PASSWORD }).expect(201)).body.accessToken}`,
  });

  /** A customer who signed up at `at` (UTC). */
  async function customer(phone: string, first: string, at: string) {
    const id = await insertUser('customer', phone, PASSWORD);
    await sql(`UPDATE users SET first_name = ?, last_name = '', created_at = ${UTC} WHERE id = ?`, [first, at, id]);
    return id;
  }

  async function order(customerId: number, status: string, at: string, total = 100, lines: [string, number, number][] = []) {
    const res = await sql<ResultSetHeader>(
      `INSERT INTO orders (customer_id, store_id, request_id, status, mode, items_total, delivery_fee, total, payout_option, app_percent, app_share, store_gets, store_from_driver, created_at)
       VALUES (?, ?, UUID(), ?, 'delivery', 0, 20, ?, 'app_share', 10, 10, 0, 0, ${UTC})`,
      [customerId, store, status, total, at],
    );
    for (const [name, quantity, price] of lines) {
      await sql("INSERT INTO order_lines (order_id, name, options, removed_ingredients, unit_price, quantity) VALUES (?, ?, '[]', '[]', ?, ?)", [res.insertId, name, price, quantity]);
    }
    return res.insertId;
  }

  const opened = (userId: number, day: string) => sql('INSERT INTO app_opens (user_id, day) VALUES (?, ?)', [userId, day]);

  beforeAll(async () => {
    app = await createTestApp();
  });
  beforeEach(async () => {
    await resetDb();
    await insertUser('admin', '01000000001', PASSWORD);
    admin = await signIn('01000000001');
    store = await insertStore({ name: 'شاورما الساقية' });
    ids = {
      old: await customer('01100000001', 'أحمد', '2026-10-01 10:00:00'),
      recent: await customer('01100000002', 'بسمة', '2026-10-01 10:00:00'),
      quiet: await customer('01100000003', 'كريم', '2026-11-10 10:00:00'),
      blocked: await customer('01100000004', 'دينا', '2026-11-10 10:00:00'),
      week: await customer('01100000005', 'إيمان', '2026-11-02 10:00:00'),
      seven: await customer('01100000006', 'فادي', '2026-11-02 10:00:00'),
      gone: await customer('01100000007', 'جمال', '2026-11-10 10:00:00'),
    };
    await sql('UPDATE users SET disabled_at = NOW() WHERE id = ?', [ids.blocked]);
    await sql("UPDATE users SET deleted_at = NOW(), phone = 'deleted-7' WHERE id = ?", [ids.gone]);
    await sql("INSERT INTO push_tokens (user_id, token) VALUES (?, 'token-recent')", [ids.recent]);

    await order(ids.old, 'delivered', '2026-10-05 10:00:00', 120, [
      ['شاورما', 2, 50],
      ['بيبسي', 1, 20],
    ]);
    await order(ids.old, 'cancelled', '2026-10-10 10:00:00', 80);
    await order(ids.recent, 'delivered', '2026-10-03 10:00:00', 50);
    await order(ids.recent, 'delivered', '2026-11-15 10:00:00', 150);
    await order(ids.recent, 'rejected', '2026-11-16 10:00:00', 60);
    await order(ids.week, 'delivered', '2026-11-09 10:00:00', 90);
    await opened(ids.quiet, '2026-11-12');
    await opened(ids.week, '2026-11-09');
    await opened(ids.week, '2026-11-20');
    // Day 7 only: not "after a week".
    await opened(ids.seven, '2026-11-08');
  });
  afterAll(async () => {
    await app.close();
  });

  it('العملاء غير النشطين: enabled customers who ordered before, none since the date', async () => {
    const res = await http().get('/v1/admin/reports/customers/inactive?since=2026-11-01').set(admin).expect(200);
    expect(res.body.since).toBe('2026-11-01');
    expect(res.body.rows).toEqual([
      {
        id: ids.old,
        name: 'أحمد',
        phone: '01100000001',
        canNotify: false,
        disabled: false,
        signedUp: '2026-10-01',
        orders: 2,
        spent: 120,
        lastOrder: '2026-10-10',
        daysSince: expect.any(Number),
      },
    ]);
    expect((await http().get('/v1/admin/reports/customers/inactive?since=2099-01-01').set(admin).expect(400)).body.code).toBe('REPORT_PERIOD');
  });

  it('العملاء اللي لم يطلبوا: signed up in the period, no order ever', async () => {
    const res = await http().get('/v1/admin/reports/customers/never-ordered?from=2026-11-01&to=2026-11-30').set(admin).expect(200);
    expect(res.body.signUps).toBe(4);
    expect(res.body.rows.map((r: { name: string; disabled: boolean; lastOpened: string | null }) => [r.name, r.disabled, r.lastOpened])).toEqual([
      ['دينا', true, null],
      ['كريم', false, '2026-11-12'],
      ['فادي', false, '2026-11-08'],
    ]);
  });

  it('الأكثر طلباً: orders placed in the period per customer, money from the delivered ones', async () => {
    const res = await http().get('/v1/admin/reports/customers/top?from=2026-11-01&to=2026-11-30').set(admin).expect(200);
    expect(res.body.rows).toEqual([
      expect.objectContaining({ id: ids.recent, canNotify: true, orders: 2, delivered: 1, cancelled: 1, spent: 150, average: 150, lastOrder: '2026-11-16' }),
      expect.objectContaining({ id: ids.week, orders: 1, delivered: 1, cancelled: 0, spent: 90, average: 90, lastOrder: '2026-11-09' }),
    ]);
  });

  it('النشطين بعد أسبوع: signed up in the period and opened the app from day 8', async () => {
    const res = await http().get('/v1/admin/reports/customers/active-after-week?from=2026-11-01&to=2026-11-30').set(admin).expect(200);
    expect(res.body).toMatchObject({ signUps: 4, active: 1, ordered: 1 });
    expect(res.body.rows).toEqual([expect.objectContaining({ id: ids.week, firstActiveDay: '2026-11-09', openDays: 2, orders: 1 })]);
  });

  it('العملاء ومشترياتهم: a customer\'s orders and what they bought', async () => {
    const res = await http().get(`/v1/admin/reports/customers/${ids.old}/purchases?from=2026-10-01&to=2026-10-31`).set(admin).expect(200);
    expect(res.body.customer).toMatchObject({ id: ids.old, name: 'أحمد' });
    expect(res.body.totals).toEqual({ orders: 2, delivered: 1, spent: 120 });
    expect(res.body.orders.map((o: { status: string; total: number }) => [o.status, o.total])).toEqual([
      ['cancelled', 80],
      ['delivered', 120],
    ]);
    expect(res.body.items).toEqual([
      { name: 'شاورما', quantity: 2, spent: 100 },
      { name: 'بيبسي', quantity: 1, spent: 20 },
    ]);
    await http().get(`/v1/admin/reports/customers/${ids.gone}/purchases`).set(admin).expect(404);
  });

  it('is for the admin only', async () => {
    await http().get('/v1/admin/reports/customers/top').set(await signIn('01100000002')).expect(403);
  });
});
