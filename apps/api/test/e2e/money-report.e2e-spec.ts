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

describe('النقاط والمحافظ (e2e, D17)', () => {
  let app: INestApplication<App>;
  const http = () => request(app.getHttpServer());
  let admin: { Authorization: string };
  let adminId: number;

  const signIn = async (phone: string) => ({
    Authorization: `Bearer ${(await http().post('/v1/auth/login').send({ phone, password: PASSWORD }).expect(201)).body.accessToken}`,
  });
  async function customer(phone: string, first: string, wallet = 0, points = 0) {
    const id = await insertUser('customer', phone, PASSWORD);
    await sql("UPDATE users SET first_name = ?, last_name = '', wallet_balance = ?, points_balance = ? WHERE id = ?", [first, wallet, points, id]);
    return id;
  }
  const move = (userId: number, kind: string, reason: string, amount: number, at: string, by: number | null = null, orderId: number | null = null, note = '') =>
    sql(`INSERT INTO wallet_transactions (user_id, kind, reason, amount, note, order_id, by_user_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ${UTC})`, [userId, kind, reason, amount, note, orderId, by, at]);

  beforeAll(async () => {
    app = await createTestApp();
  });
  beforeEach(async () => {
    await resetDb();
    adminId = await insertUser('admin', '01000000001', PASSWORD);
    admin = await signIn('01000000001');
  });
  afterAll(async () => {
    await app.close();
  });

  it('lists who can redeem now, each balance in cash, and one customer\'s points history', async () => {
    const rich = await customer('01100000001', 'منى', 0, 250);
    const just = await customer('01100000002', 'عمر', 0, 100);
    await customer('01100000003', 'سارة', 0, 99);
    const gone = await customer('01100000004', 'ريم', 0, 500);
    await sql("UPDATE users SET deleted_at = NOW(), phone = 'deleted-4' WHERE id = ?", [gone]);

    const res = (await http().get('/v1/admin/points/redeemable').set(admin).expect(200)).body;
    expect(res.settings).toEqual({ earnEvery: 10, pointValue: 0.1, minimum: 100 });
    expect(res.rows.map((r: { id: number; balance: number; worth: number }) => [r.id, r.balance, r.worth])).toEqual([
      [rich, 250, 25],
      [just, 100, 10],
    ]);

    await http().post(`/v1/admin/customers/${rich}/points`).set(admin).send({ kind: 'deduct', points: 50, note: 'تصحيح' }).expect(201);
    await sql("INSERT INTO points_transactions (user_id, kind, reason, points, note) VALUES (?, 'add', 'order', 20, '')", [rich]);
    const history = (await http().get(`/v1/admin/customers/${rich}/points`).set(admin).expect(200)).body;
    expect(history).toMatchObject({ customer: { id: rich, name: 'منى' }, balance: 200, worth: 20 });
    expect(history.entries.map((e: { kind: string; reason: string; points: number; by: string | null }) => [e.kind, e.reason, e.points, e.by])).toEqual([
      ['add', 'order', 20, null],
      ['deduct', 'admin', 50, 'Test admin'],
    ]);
    await http().get('/v1/admin/customers/9999/points').set(admin).expect(404);
    await http().get('/v1/admin/points/redeemable').set(await signIn('01100000001')).expect(403);
  });

  it('will not save a point worth what earns it or more', async () => {
    await http().patch('/v1/admin/settings/points').set(admin).send({ pointValue: 10 }).expect(400);
    await http().patch('/v1/admin/settings/points').set(admin).send({ earnEvery: 0.1 }).expect(400);
    await http().patch('/v1/admin/settings/points').set(admin).send({ earnEvery: 5, pointValue: 0.5 }).expect(200);
  });

  it('lists the wallets, the top top-ups in the period, and every movement with filters', async () => {
    const mona = await customer('01100000001', 'منى', 150);
    const omar = await customer('01100000002', 'عمر', 40);
    await customer('01100000003', 'سارة', 0);
    const store = await insertStore({ name: 'شاورما الساقية' });
    const order = (
      await sql<ResultSetHeader>(
        `INSERT INTO orders (customer_id, store_id, request_id, status, mode, items_total, delivery_fee, total, payout_option, app_percent, app_share, store_gets, store_from_driver)
         VALUES (?, ?, UUID(), 'delivered', 'delivery', 0, 20, 60, 'app_share', 10, 10, 0, 0)`,
        [omar, store],
      )
    ).insertId;
    await move(mona, 'add', 'admin', 100, '2026-11-05 10:00:00', adminId, null, 'تعويض');
    await move(mona, 'add', 'admin', 50, '2026-11-06 10:00:00', adminId);
    await move(omar, 'add', 'admin', 100, '2026-11-07 10:00:00', adminId);
    await move(omar, 'deduct', 'order', 60, '2026-11-08 10:00:00', null, order);
    await move(omar, 'add', 'admin', 999, '2026-10-01 10:00:00', adminId);

    const w = (await http().get(`/v1/admin/wallets?${PERIOD}`).set(admin).expect(200)).body;
    expect(w.total).toBe(190);
    expect(w.rows.map((r: { name: string; balance: number }) => [r.name, r.balance])).toEqual([
      ['منى', 150],
      ['عمر', 40],
    ]);
    expect(w.rows[1].lastMove).toBe('2026-11-08');
    expect(w.topUps.map((t: { name: string; added: number; times: number }) => [t.name, t.added, t.times])).toEqual([
      ['منى', 150, 2],
      ['عمر', 100, 1],
    ]);

    const all = (await http().get(`/v1/admin/wallets/movements?${PERIOD}`).set(admin).expect(200)).body.rows;
    expect(all).toHaveLength(4);
    expect(all[0]).toMatchObject({ customer: { id: omar, name: 'عمر', phone: '01100000002' }, kind: 'deduct', reason: 'order', amount: 60, orderCode: String(100000 + order), by: null });
    expect(all[3]).toMatchObject({ customer: { id: mona }, kind: 'add', reason: 'admin', amount: 100, note: 'تعويض', by: 'Test admin' });
    const deducted = (await http().get(`/v1/admin/wallets/movements?${PERIOD}&kind=deduct`).set(admin).expect(200)).body.rows;
    expect(deducted).toHaveLength(1);
    const admins = (await http().get(`/v1/admin/wallets/movements?${PERIOD}&reason=admin&kind=add`).set(admin).expect(200)).body.rows;
    expect(admins).toHaveLength(3);
    await http().get(`/v1/admin/wallets/movements?${PERIOD}&kind=nope`).set(admin).expect(400);
  });
});
