import type { INestApplication } from '@nestjs/common';
import type { ResultSetHeader } from 'mysql2/promise';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { createTestApp } from '../utils/app.js';
import { insertStore } from '../utils/catalog.js';
import { insertUser, resetDb, sql } from '../utils/db.js';

const PASSWORD = 'secret123';
type Auth = { Authorization: string };

/** The cash he collected on delivery (owner, 2026-12-20): the exact amount, or more into the customer's wallet. */
describe('the cash collected on delivery (e2e)', () => {
  let app: INestApplication<App>;
  const http = () => request(app.getHttpServer());
  let admin: Auth;
  let driver: Auth;
  let customerId: number;
  let driverId: number;
  let store: number;

  const signIn = async (phone: string) => ({
    Authorization: `Bearer ${(await http().post('/v1/auth/login').send({ phone, password: PASSWORD }).expect(201)).body.accessToken}`,
  });
  /** On its way with him: 200 cash to collect; 153 for the store and 30 his, so 17 is the app's. */
  async function onTheWay(extra: Record<string, unknown> = {}): Promise<number> {
    const res = await sql<ResultSetHeader>(
      `INSERT INTO orders (customer_id, store_id, driver_id, request_id, status, mode, note, items_total, delivery_fee, total, payout_option, app_percent, app_share, store_gets, store_from_driver, taken_at, driver_fee, distance_km)
       VALUES (?, ?, ?, UUID(), 'out_for_delivery', 'delivery', '', 170, 30, 200, 'app_share', 10, 17, 153, 153, UTC_TIMESTAMP(), 30, 3)`,
      [customerId, store, driverId],
    );
    for (const [column, value] of Object.entries(extra)) await sql(`UPDATE orders SET ${column} = ? WHERE id = ?`, [value, res.insertId]);
    return res.insertId;
  }
  const deliver = (id: number, body?: object) => http().post(`/v1/driver/orders/${id}/delivered`).set(driver).send(body ?? {});
  const wallet = async () => (await sql<{ b: string }[]>('SELECT wallet_balance AS b FROM users WHERE id = ?', [customerId]))[0]!.b;
  const entries = () => sql<Record<string, unknown>[]>('SELECT kind, reason, amount, order_id AS orderId FROM wallet_transactions WHERE user_id = ? ORDER BY id', [customerId]);
  const appCash = async () => (await http().get(`/v1/admin/drivers/${driverId}/money`).set(admin).expect(200)).body.balance.heHolds.appCash;
  const moveBack = (id: number, body: object = {}) => http().post(`/v1/admin/orders/${id}/status`).set(admin).send({ status: 'out_for_delivery', ...body });

  beforeAll(async () => {
    app = await createTestApp();
  });
  beforeEach(async () => {
    await resetDb();
    await insertUser('admin', '01000000001', PASSWORD);
    customerId = await insertUser('customer', '01554459196', PASSWORD);
    driverId = await insertUser('driver', '01000000003', PASSWORD);
    await sql('INSERT INTO drivers (user_id) VALUES (?)', [driverId]);
    store = await insertStore({ name: 'شاورما الساقية' });
    admin = await signIn('01000000001');
    driver = await signIn('01000000003');
  });
  afterAll(async () => {
    await app.close();
  });

  it('asks on a cash delivery only: not when the wallet paid it all, nor on "ابعت أي حاجة"', async () => {
    const cash = await onTheWay();
    const paid = await onTheWay({ wallet_paid: 200 });
    const sent = await onTheWay({ send_what: 'documents' });
    const asks = async (id: number) => (await http().get(`/v1/driver/orders/${id}`).set(driver).expect(200)).body.asksCollected;
    expect([await asks(cash), await asks(paid), await asks(sent)]).toEqual([true, false, false]);
    expect((await deliver(paid, { collected: 50 }).expect(409)).body.code).toBe('CASH_NOT_ASKED');
    expect(await sql('SELECT status FROM orders WHERE id = ?', [paid])).toEqual([{ status: 'out_for_delivery' }]);
  });

  it('the exact amount (or an app with no body) delivers as before: no wallet money, 17 app cash in his hand', async () => {
    const id = await onTheWay();
    expect((await deliver(id).expect(200)).body.status).toBe('delivered');
    expect(await sql('SELECT cash_collected AS c FROM orders WHERE id = ?', [id])).toEqual([{ c: null }]);
    expect(await entries()).toEqual([]);
    expect(await appCash()).toBe(17);
  });

  it('another amount must be more than the cash and at most 1,000 more; the extra goes to the wallet and onto him', async () => {
    const id = await onTheWay();
    expect((await deliver(id, { collected: 200 }).expect(400)).body.code).toBe('CASH_NOT_MORE');
    expect((await deliver(id, { collected: 150 }).expect(400)).body.code).toBe('CASH_NOT_MORE');
    expect((await deliver(id, { collected: 1200.01 }).expect(400)).body.code).toBe('CASH_TOO_MUCH');
    await deliver(id, { collected: 'x' }).expect(400);
    expect(await sql('SELECT status FROM orders WHERE id = ?', [id])).toEqual([{ status: 'out_for_delivery' }]);

    expect((await deliver(id, { collected: 260 }).expect(200)).body.status).toBe('delivered');
    expect(await sql('SELECT cash_collected AS c FROM orders WHERE id = ?', [id])).toEqual([{ c: '260.00' }]);
    expect(await wallet()).toBe('60.00');
    expect(await entries()).toEqual([{ kind: 'add', reason: 'change', amount: '60.00', orderId: id }]);
    expect(await appCash()).toBe(77);
    await expect.poll(async () => sql('SELECT kind FROM notifications WHERE user_id = ?', [customerId])).toContainEqual({ kind: 'wallet_change' });
    // The customer's wallet shows it with its order.
    const customer = await signIn('01554459196');
    expect((await http().get('/v1/me/wallet').set(customer).expect(200)).body).toMatchObject({ balance: 60, entries: [{ reason: 'change', amount: 60, orderCode: String(100000 + id) }] });
  });

  it('moved back, the extra leaves the wallet and his hand; delivering again asks again', async () => {
    const id = await onTheWay();
    await deliver(id, { collected: 260 }).expect(200);
    await moveBack(id).expect(200);
    expect(await sql('SELECT status, cash_collected AS c FROM orders WHERE id = ?', [id])).toEqual([{ status: 'out_for_delivery', c: null }]);
    expect(await wallet()).toBe('0.00');
    expect((await entries()).at(-1)).toEqual({ kind: 'deduct', reason: 'change', amount: '60.00', orderId: id });
    expect((await deliver(id).expect(200)).body.status).toBe('delivered');
    expect(await appCash()).toBe(17);
  });

  it('when the customer spent it, moving back is refused until the admin confirms; then the wallet gives what it has', async () => {
    const id = await onTheWay();
    await deliver(id, { collected: 260 }).expect(200);
    // The customer spent 40 of the 60.
    await sql('UPDATE users SET wallet_balance = 20 WHERE id = ?', [customerId]);
    expect((await moveBack(id).expect(409)).body.code).toBe('CASH_EXTRA_SPENT');
    expect(await sql('SELECT status, cash_collected AS c FROM orders WHERE id = ?', [id])).toEqual([{ status: 'delivered', c: '260.00' }]);
    expect(await wallet()).toBe('20.00');

    await moveBack(id, { force: true }).expect(200);
    expect(await sql('SELECT status, cash_collected AS c FROM orders WHERE id = ?', [id])).toEqual([{ status: 'out_for_delivery', c: null }]);
    // Never below zero: what it held, and the rest written off.
    expect(await wallet()).toBe('0.00');
    expect((await entries()).at(-1)).toEqual({ kind: 'deduct', reason: 'change', amount: '20.00', orderId: id });
  });

  it('an order the admin marks delivered asks nothing and adds nothing', async () => {
    const id = await onTheWay();
    await http().post(`/v1/admin/orders/${id}/status`).set(admin).send({ status: 'delivered' }).expect(200);
    expect(await entries()).toEqual([]);
  });
});
