import type { INestApplication } from '@nestjs/common';
import type { Expense, ExpenseCategory, ExpensesPage, ExpensesReport } from '@tawsela/shared';
import type { ResultSetHeader } from 'mysql2/promise';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { createTestApp } from '../utils/app.js';
import { insertStore } from '../utils/catalog.js';
import { insertUser, resetDb, sql } from '../utils/db.js';

const PASSWORD = 'secret123';
/** A UTC time as the test session's own time zone (a dev MySQL may run in Cairo time). */
const UTC = "CONVERT_TZ(?, '+00:00', @@session.time_zone)";
const FAYOUM = [
  { lat: 29.25, lng: 30.78 },
  { lat: 29.36, lng: 30.78 },
  { lat: 29.36, lng: 30.9 },
  { lat: 29.25, lng: 30.9 },
];

type Auth = { Authorization: string };

describe('المصاريف (e2e, D7)', () => {
  let app: INestApplication<App>;
  const http = () => request(app.getHttpServer());
  let admin: Auth;
  let partner: Auth;

  const signIn = async (phone: string): Promise<Auth> => ({
    Authorization: `Bearer ${(await http().post('/v1/auth/login').send({ phone, password: PASSWORD }).expect(201)).body.accessToken}`,
  });
  const category = async (name: string): Promise<ExpenseCategory> => (await http().post('/v1/admin/expense-categories').set(admin).send({ name }).expect(201)).body;
  const expense = async (body: Record<string, unknown>): Promise<Expense> => (await http().post('/v1/admin/expenses').set(admin).send(body).expect(201)).body;

  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(async () => {
    await resetDb();
    await insertUser('admin', '01000000001', PASSWORD);
    admin = await signIn('01000000001');
    const store = await insertStore({ name: 'شاورما الساقية' });
    const owner = await insertUser('partner', '01033333333', PASSWORD);
    await sql('UPDATE users SET store_id = ? WHERE id = ?', [store, owner]);
    partner = await signIn('01033333333');
  });

  it('the admin makes, renames and deletes categories; a used one stays', async () => {
    await http().post('/v1/admin/expense-categories').set(admin).send({ name: '  ' }).expect(400);
    await http().post('/v1/admin/expense-categories').set(partner).send({ name: 'إيجار' }).expect(403);
    const rent = await category(' إيجار ');
    expect(rent).toMatchObject({ name: 'إيجار', uses: 0 });
    expect((await http().post('/v1/admin/expense-categories').set(admin).send({ name: 'إيجار' }).expect(409)).body.code).toBe('EXPENSE_CATEGORY_TAKEN');
    const ads = await category('إعلانات');
    expect((await http().put(`/v1/admin/expense-categories/${ads.id}`).set(admin).send({ name: 'إيجار' }).expect(409)).body.code).toBe('EXPENSE_CATEGORY_TAKEN');
    expect((await http().put(`/v1/admin/expense-categories/${ads.id}`).set(admin).send({ name: 'إعلانات فيسبوك' }).expect(200)).body.name).toBe('إعلانات فيسبوك');

    await expense({ categoryId: rent.id, amount: 5000, day: '2026-11-01' });
    expect((await http().delete(`/v1/admin/expense-categories/${rent.id}`).set(admin).expect(409)).body.code).toBe('EXPENSE_CATEGORY_USED');
    await http().delete(`/v1/admin/expense-categories/${ads.id}`).set(admin).expect(204);
    await http().delete(`/v1/admin/expense-categories/${ads.id}`).set(admin).expect(404);

    const list: ExpenseCategory[] = (await http().get('/v1/admin/expense-categories').set(admin).expect(200)).body;
    expect(list).toEqual([{ id: rent.id, name: 'إيجار', uses: 1 }]);
    const actions = await sql<{ action: string }[]>("SELECT action FROM audit_log WHERE target_type = 'expense_category' ORDER BY id");
    expect(actions.map((a) => a.action)).toEqual(['expense_category.create', 'expense_category.create', 'expense_category.update', 'expense_category.delete']);
  });

  it('adds, lists by period and category, edits and deletes an expense with its zone and receipt', async () => {
    const rent = await category('إيجار');
    const ads = await category('إعلانات');
    const zone = (await http().post('/v1/admin/zones').set(admin).send({ name: 'الفيوم', polygon: FAYOUM, active: true }).expect(201)).body.id;
    const tomorrow = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);

    await http().post('/v1/admin/expenses').set(admin).send({ categoryId: rent.id, amount: 0, day: '2026-11-01' }).expect(400);
    await http().post('/v1/admin/expenses').set(admin).send({ categoryId: rent.id, amount: 10, day: tomorrow }).expect(400);
    await http().post('/v1/admin/expenses').set(admin).send({ categoryId: rent.id, amount: 10, day: '2026-11-01', receipt: 'https://x.com/a.jpg' }).expect(400);
    await http().post('/v1/admin/expenses').set(admin).send({ categoryId: 9999, amount: 10, day: '2026-11-01' }).expect(404);
    await http().post('/v1/admin/expenses').set(admin).send({ categoryId: rent.id, amount: 10, day: '2026-11-01', zoneId: 9999 }).expect(404);
    await http().post('/v1/admin/expenses').set(partner).send({ categoryId: rent.id, amount: 10, day: '2026-11-01' }).expect(403);

    const made = await expense({ categoryId: rent.id, amount: 5000, day: '2026-11-01', zoneId: zone, notes: ' إيجار المكتب ', receipt: '/uploads/catalog/r1.jpg' });
    expect(made).toMatchObject({
      category: { id: rent.id, name: 'إيجار' },
      amount: 5000,
      day: '2026-11-01',
      zone: { id: zone, name: 'الفيوم' },
      notes: 'إيجار المكتب',
      receipt: '/uploads/catalog/r1.jpg',
      by: { id: expect.any(Number) },
    });
    await expense({ categoryId: ads.id, amount: 750.5, day: '2026-11-20' });
    await expense({ categoryId: ads.id, amount: 300, day: '2026-10-15' });

    const nov: ExpensesPage = (await http().get('/v1/admin/expenses?from=2026-11-01&to=2026-11-30').set(admin).expect(200)).body;
    expect(nov.expenses.map((e) => [e.day, e.amount])).toEqual([
      ['2026-11-20', 750.5],
      ['2026-11-01', 5000],
    ]);
    expect(nov.total).toBe(5750.5);
    const onlyAds: ExpensesPage = (await http().get(`/v1/admin/expenses?from=2026-10-01&to=2026-11-30&categoryId=${ads.id}`).set(admin).expect(200)).body;
    expect(onlyAds.expenses.map((e) => e.amount)).toEqual([750.5, 300]);
    await http().get('/v1/admin/expenses?from=2026-11-30&to=2026-11-01').set(admin).expect(400);

    const edited: Expense = (await http().put(`/v1/admin/expenses/${made.id}`).set(admin).send({ categoryId: ads.id, amount: 4500, day: '2026-11-02', zoneId: null, notes: '', receipt: null }).expect(200)).body;
    expect(edited).toMatchObject({ category: { name: 'إعلانات' }, amount: 4500, day: '2026-11-02', zone: null, notes: null, receipt: null });
    await http().put('/v1/admin/expenses/9999').set(admin).send({ categoryId: ads.id, amount: 1, day: '2026-11-02' }).expect(404);
    await http().delete(`/v1/admin/expenses/${made.id}`).set(admin).expect(204);
    await http().delete(`/v1/admin/expenses/${made.id}`).set(admin).expect(404);
    const actions = await sql<{ action: string }[]>("SELECT action FROM audit_log WHERE target_type = 'expense' ORDER BY id");
    expect(actions.map((a) => a.action)).toEqual(['expense.create', 'expense.create', 'expense.create', 'expense.update', 'expense.delete']);
  });

  it("تقرير المصاريف: by category and by month, and the app's net (commission − expenses)", async () => {
    const rent = await category('إيجار');
    const ads = await category('إعلانات');
    await category('مرتبات');
    await expense({ categoryId: rent.id, amount: 3000, day: '2026-10-05' });
    await expense({ categoryId: ads.id, amount: 500, day: '2026-10-20' });
    await expense({ categoryId: ads.id, amount: 500, day: '2026-11-03' });
    // Outside the period.
    await expense({ categoryId: rent.id, amount: 9999, day: '2026-09-30' });

    // The app's commission on an order delivered in the period, and one delivered after it.
    const customer = await insertUser('customer', '01554459196', PASSWORD);
    const store = (await sql<{ id: number }[]>('SELECT id FROM stores LIMIT 1'))[0]!.id;
    for (const [share, at] of [
      [4500, '2026-10-10 10:00:00'],
      [99, '2026-12-01 10:00:00'],
    ] as const) {
      const res = await sql<ResultSetHeader>(
        `INSERT INTO orders (customer_id, store_id, request_id, status, mode, items_total, delivery_fee, total, payout_option, app_percent, app_share, store_gets, store_from_driver)
         VALUES (?, ?, UUID(), 'delivered', 'delivery', 0, 0, 0, 'app_share', 10, ?, 0, 0)`,
        [customer, store, share],
      );
      await sql(`INSERT INTO order_events (order_id, status, at) VALUES (?, 'delivered', ${UTC})`, [res.insertId, at]);
    }

    const report: ExpensesReport = (await http().get('/v1/admin/reports/expenses?from=2026-10-01&to=2026-11-30').set(admin).expect(200)).body;
    expect(report).toEqual({
      days: { from: '2026-10-01', to: '2026-11-30' },
      total: 4000,
      count: 3,
      byCategory: [
        { id: rent.id, name: 'إيجار', amount: 3000, count: 1, share: 75 },
        { id: ads.id, name: 'إعلانات', amount: 1000, count: 2, share: 25 },
      ],
      byMonth: [
        { month: '2026-10', amount: 3500, count: 2 },
        { month: '2026-11', amount: 500, count: 1 },
      ],
      commission: 4500,
      net: 500,
    });
    await http().get('/v1/admin/reports/expenses').set(partner).expect(403);
  });
});
