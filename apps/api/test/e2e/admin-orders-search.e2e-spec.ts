import type { INestApplication } from '@nestjs/common';
import type { ResultSetHeader } from 'mysql2/promise';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { createTestApp } from '../utils/app.js';
import { insertStore } from '../utils/catalog.js';
import { insertUser, resetDb, sql } from '../utils/db.js';

const PASSWORD = 'secret123';
type Row = { id: number; status: string };

/** الطلبات as one table (owner, 2026-12-20): every status, several at once, a search, counts and pages. */
describe('the orders table: statuses, search, counts and pages (e2e)', () => {
  let app: INestApplication<App>;
  const http = () => request(app.getHttpServer());
  let admin: { Authorization: string };
  let mona: number;
  let ali: number;
  let driver: number;
  let kebab: number;
  let pizza: number;

  async function insertOrder(customer: number, store: number, status: string, driverId: number | null = null): Promise<number> {
    const res = await sql<ResultSetHeader>(
      `INSERT INTO orders (customer_id, store_id, driver_id, request_id, status, mode, note, items_total, delivery_fee, total, payout_option, app_percent, app_share, store_gets, store_from_driver)
       VALUES (?, ?, ?, UUID(), ?, 'delivery', '', 170, 30, 200, 'app_share', 10, 17, 153, 153)`,
      [customer, store, driverId, status],
    );
    return res.insertId;
  }
  const list = async (query = ''): Promise<Row[]> => (await http().get(`/v1/admin/orders${query}`).set(admin).expect(200)).body;
  const ids = async (query = '') => (await list(query)).map((r) => r.id);
  const counts = async (query = '') => (await http().get(`/v1/admin/orders/counts${query}`).set(admin).expect(200)).body;

  beforeAll(async () => {
    app = await createTestApp();
  });
  beforeEach(async () => {
    await resetDb();
    await insertUser('admin', '01000000001', PASSWORD);
    admin = {
      Authorization: `Bearer ${(await http().post('/v1/auth/login').send({ phone: '01000000001', password: PASSWORD }).expect(201)).body.accessToken}`,
    };
    mona = await insertUser('customer', '01511112222', PASSWORD);
    ali = await insertUser('customer', '01033334444', PASSWORD);
    driver = await insertUser('driver', '01277778888', PASSWORD);
    await sql("UPDATE users SET first_name = 'منى', last_name = 'علي' WHERE id = ?", [mona]);
    await sql("UPDATE users SET first_name = 'علي', last_name = 'حسن' WHERE id = ?", [ali]);
    await sql("UPDATE users SET first_name = 'كريم', last_name = 'سعيد' WHERE id = ?", [driver]);
    kebab = await insertStore({ name: 'كبابجي الساقية' });
    pizza = await insertStore({ name: 'بيتزا قارون' });
  });
  afterAll(async () => {
    await app.close();
  });

  it('lists every status by default, newest first, and one or several statuses on demand', async () => {
    const a = await insertOrder(mona, kebab, 'pending_review');
    const b = await insertOrder(ali, pizza, 'preparing');
    const c = await insertOrder(mona, pizza, 'delivered');
    expect(await ids()).toEqual([c, b, a]);
    expect((await list()).map((r) => r.status)).toEqual(['delivered', 'preparing', 'pending_review']);
    expect(await ids('?status=preparing')).toEqual([b]);
    expect(await ids('?status=pending_review,delivered')).toEqual([c, a]);
    await http().get('/v1/admin/orders?status=pending_review,lost').set(admin).expect(400);
  });

  it("finds by the order's code or number, the customer's name or phone, the store's name and the driver's name or phone", async () => {
    const a = await insertOrder(mona, kebab, 'pending_review');
    const b = await insertOrder(ali, pizza, 'out_for_delivery', driver);
    expect(await ids(`?q=${100000 + a}`)).toEqual([a]);
    expect(await ids(`?q=%23${100000 + b}`)).toEqual([b]);
    expect(await ids(`?q=${encodeURIComponent('منى')}`)).toEqual([a]);
    expect(await ids('?q=0151111')).toEqual([a]);
    expect(await ids(`?q=${encodeURIComponent('قارون')}`)).toEqual([b]);
    expect(await ids(`?q=${encodeURIComponent('كريم سعيد')}`)).toEqual([b]);
    expect(await ids('?q=01277778888')).toEqual([b]);
    // علي is Mona's last name and Ali's first: both.
    expect(await ids(`?q=${encodeURIComponent('علي')}`)).toEqual([b, a]);
    // With the chosen statuses at once.
    expect(await ids(`?q=${encodeURIComponent('علي')}&status=pending_review`)).toEqual([a]);
    expect(await ids('?q=nobody')).toEqual([]);
    // Wildcards are searched as written, never as "anything".
    expect(await ids('?q=%25')).toEqual([]);
  });

  it('counts each status for the current search, whatever statuses are shown', async () => {
    await insertOrder(mona, kebab, 'pending_review');
    await insertOrder(mona, kebab, 'pending_review');
    await insertOrder(ali, pizza, 'delivered');
    expect(await counts()).toMatchObject({ pending_review: 2, delivered: 1, preparing: 0, cancelled: 0 });
    expect(await counts(`?q=${encodeURIComponent('قارون')}`)).toMatchObject({ pending_review: 0, delivered: 1 });
    expect(await counts(`?customerId=${mona}`)).toMatchObject({ pending_review: 2, delivered: 0 });
  });

  it('pages 50 at a time with before=<the last id>, and keeps one customer (D14) and one order (A2)', async () => {
    const made: number[] = [];
    for (let i = 0; i < 55; i++) made.push(await insertOrder(i % 2 ? mona : ali, kebab, 'pending_review'));
    const first = await ids();
    expect(first).toHaveLength(50);
    expect(first[0]).toBe(made[54]);
    const second = await ids(`?before=${first[49]}`);
    expect(second).toEqual(made.slice(0, 5).reverse());
    expect((await ids(`?customerId=${mona}`)).every((id) => made.indexOf(id) % 2 === 1)).toBe(true);
    expect(await ids(`?id=${made[3]}`)).toEqual([made[3]]);
  });
});
