import type { INestApplication } from '@nestjs/common';
import type { ResultSetHeader } from 'mysql2/promise';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { createTestApp, pushOutbox } from '../utils/app.js';
import { insertStore, linkPartner } from '../utils/catalog.js';
import { insertUser, resetDb, setPermissions, sql } from '../utils/db.js';

const PASSWORD = 'secret123';
type Auth = { Authorization: string };

/** C2a (item 9): the admin sets any status, every effect runs and going back undoes it; forced assignment. */
describe('the admin\'s control over an order (e2e, C2a)', () => {
  let app: INestApplication<App>;
  const http = () => request(app.getHttpServer());
  let admin: Auth;
  let staff: Auth;
  let staffId: number;
  let customer: number;
  let inviter: number;
  let store: number;

  const signIn = async (phone: string) => ({
    Authorization: `Bearer ${(await http().post('/v1/auth/login').send({ phone, password: PASSWORD }).expect(201)).body.accessToken}`,
  });
  const setStatus = (id: number, status: string, as = admin) => http().post(`/v1/admin/orders/${id}/status`).set(as).send({ status, note: 'من الإدارة' });

  /** A delivery for 200: 50 from the wallet and 100 points worth 10 already paid, 30 points to earn. */
  async function insertOrder(status: string, values: { driver?: number | null; coupon?: number | null } = {}): Promise<number> {
    const res = await sql<ResultSetHeader>(
      `INSERT INTO orders (customer_id, store_id, driver_id, request_id, status, mode, note, items_total, delivery_fee, total, payout_option, app_percent, app_share, store_gets, store_from_driver,
         wallet_paid, points_spent, points_paid, points_earned, coupon_id, coupon_code, coupon_discount, lat, lng, distance_km)
       VALUES (?, ?, ?, UUID(), ?, 'delivery', '', 170, 30, 200, 'app_share', 10, 17, 153, 153, 50, 100, 10, 30, ?, ?, 0, 29.3205, 30.8364, 2.7)`,
      [customer, store, values.driver ?? null, status, values.coupon ?? null, values.coupon ? 'WELCOME' : null],
    );
    return res.insertId;
  }
  const balances = async (id = customer) =>
    (await sql<{ wallet_balance: string; points_balance: number }[]>('SELECT wallet_balance, points_balance FROM users WHERE id = ?', [id]))[0]!;
  async function onShift(phone: string): Promise<number> {
    const id = await insertUser('driver', phone, PASSWORD);
    await sql('INSERT INTO drivers (user_id) VALUES (?) ON DUPLICATE KEY UPDATE user_id = user_id', [id]);
    await sql('INSERT INTO shifts (driver_id, starts_at, ends_at, started_at) VALUES (?, UTC_TIMESTAMP(), UTC_TIMESTAMP() + INTERVAL 4 HOUR, UTC_TIMESTAMP())', [id]);
    return id;
  }

  beforeAll(async () => {
    app = await createTestApp();
  });
  beforeEach(async () => {
    await resetDb();
    pushOutbox.length = 0;
    await insertUser('admin', '01000000001', PASSWORD);
    staffId = await insertUser('admin', '01000000009', PASSWORD);
    customer = await insertUser('customer', '01554459196', PASSWORD);
    inviter = await insertUser('customer', '01554459197', PASSWORD);
    admin = await signIn('01000000001');
    staff = await signIn('01000000009');
    store = await insertStore({ name: 'شاورما الساقية' });
    await sql('UPDATE stores SET lat = 29.3, lng = 30.82 WHERE id = ?', [store]);
    await linkPartner(await insertUser('partner', '01000000002', PASSWORD), store);
    await sql("INSERT INTO invites (inviter_id, friend_id, status) VALUES (?, ?, 'waiting')", [inviter, customer]);
  });
  afterAll(async () => {
    await app.close();
  });

  it('delivered by the admin: points and the inviter\'s reward; back again takes them back', async () => {
    const id = await insertOrder('out_for_delivery');
    await setStatus(id, 'delivered').expect(200);
    expect((await balances()).points_balance).toBe(30);
    expect((await balances(inviter)).wallet_balance).toBe('300.00');
    const [event] = await sql<{ status: string; by_user_id: number }[]>('SELECT status, by_user_id FROM order_events WHERE order_id = ? ORDER BY id DESC LIMIT 1', [id]);
    expect(event!.status).toBe('delivered');
    const log = (await http().get('/v1/admin/audit').set(admin).expect(200)).body.entries;
    expect(log[0]).toMatchObject({ action: 'order.status', details: { from: 'out_for_delivery', to: 'delivered', note: 'من الإدارة' } });

    await setStatus(id, 'out_for_delivery').expect(200);
    expect(await balances()).toMatchObject({ points_balance: 0 });
    expect((await balances(inviter)).wallet_balance).toBe('0.00');
    expect(await sql('SELECT status, reward FROM invites WHERE friend_id = ?', [customer])).toEqual([{ status: 'waiting', reward: '0.00' }]);
    expect(await sql('SELECT COUNT(*) AS n FROM invite_credits WHERE user_id = ? AND `left` > 0', [inviter])).toEqual([{ n: 0 }]);
  });

  it('refuses to go back from delivered when it cannot undo it, and changes nothing', async () => {
    const id = await insertOrder('out_for_delivery');
    await setStatus(id, 'delivered').expect(200);
    await sql('UPDATE users SET points_balance = 10 WHERE id = ?', [customer]);
    expect((await setStatus(id, 'preparing').expect(409)).body.code).toBe('POINTS_SPENT');
    expect((await sql<{ status: string }[]>('SELECT status FROM orders WHERE id = ?', [id]))[0]!.status).toBe('delivered');

    await sql('UPDATE users SET points_balance = 30 WHERE id = ?', [customer]);
    await sql('UPDATE invite_credits SET `left` = 100 WHERE user_id = ?', [inviter]);
    expect((await setStatus(id, 'preparing').expect(409)).body.code).toBe('INVITE_REWARD_SPENT');
    expect((await balances()).points_balance).toBe(30);

    await sql('UPDATE invite_credits SET `left` = amount WHERE user_id = ?', [inviter]);
    await sql('UPDATE orders SET driver_settlement_id = 1 WHERE id = ?', [id]);
    expect((await setStatus(id, 'preparing').expect(409)).body.code).toBe('DRIVER_SETTLED');
  });

  it('cancelled gives back wallet, points and code; back to preparing takes them again, or refuses', async () => {
    const coupon = (await sql<ResultSetHeader>("INSERT INTO coupons (code, code_key, title, kind, value, per_customer, total_limit) VALUES ('WELCOME', 'WELCOME', 'أهلا', 'amount', 10, 1, 1)")).insertId;
    const id = await insertOrder('preparing', { coupon });
    await sql('INSERT INTO coupon_uses (coupon_id, user_id, order_id) VALUES (?, ?, ?)', [coupon, customer, id]);

    await setStatus(id, 'cancelled').expect(200);
    expect(await balances()).toEqual({ wallet_balance: '50.00', points_balance: 100 });
    expect(await sql('SELECT COUNT(*) AS n FROM coupon_uses WHERE order_id = ?', [id])).toEqual([{ n: 0 }]);
    expect(await sql('SELECT cancel_party, cancel_note FROM orders WHERE id = ?', [id])).toEqual([{ cancel_party: 'operations', cancel_note: 'من الإدارة' }]);

    // Someone else used the last of the code meanwhile.
    const other = await insertOrder('delivered');
    await sql('INSERT INTO coupon_uses (coupon_id, user_id, order_id) VALUES (?, ?, ?)', [coupon, inviter, other]);
    expect((await setStatus(id, 'preparing').expect(409)).body.code).toBe('COUPON_USED_UP');
    await sql('DELETE FROM coupon_uses WHERE order_id = ?', [other]);

    await sql('UPDATE users SET wallet_balance = 20 WHERE id = ?', [customer]);
    expect((await setStatus(id, 'preparing').expect(409)).body.code).toBe('WALLET_SPENT');
    await sql('UPDATE users SET wallet_balance = 50 WHERE id = ?', [customer]);

    await setStatus(id, 'preparing').expect(200);
    expect(await balances()).toEqual({ wallet_balance: '0.00', points_balance: 0 });
    expect(await sql('SELECT COUNT(*) AS n FROM coupon_uses WHERE order_id = ?', [id])).toEqual([{ n: 1 }]);
    expect(await sql('SELECT status, cancel_party FROM orders WHERE id = ?', [id])).toEqual([{ status: 'preparing', cancel_party: null }]);
  });

  it('needs orders.status; the same status is refused', async () => {
    const id = await insertOrder('preparing');
    await setPermissions(staffId, ['orders.read']);
    await setStatus(id, 'ready', staff).expect(403);
    await setPermissions(staffId, ['orders.read', 'orders.status']);
    await setStatus(id, 'ready', staff).expect(200);
    expect((await setStatus(id, 'ready').expect(409)).body.code).toBe('ORDER_STATUS');
    await setStatus(999_999, 'ready').expect(404);
  });

  it('gives an order on its way to another working captain: both are told, the new one with a ring', async () => {
    const first = await onShift('01000000003');
    const second = await onShift('01000000004');
    const off = await insertUser('driver', '01000000005', PASSWORD);
    await sql('INSERT INTO drivers (user_id) VALUES (?)', [off]);
    for (const [who, token] of [
      [first, 'first'],
      [second, 'second'],
    ] as const) {
      await sql("INSERT INTO push_tokens (user_id, token, channels) VALUES (?, ?, 'default,ring')", [who, `ExponentPushToken[${token}]`]);
    }
    const id = await insertOrder('out_for_delivery', { driver: first });

    const list = (await http().get(`/v1/admin/orders/${id}/drivers`).set(admin).expect(200)).body;
    expect(list.map((d: { id: number }) => d.id).sort()).toEqual([first, second].sort());
    expect(list.find((d: { id: number }) => d.id === first)).toMatchObject({ load: 1 });

    expect((await http().post(`/v1/admin/orders/${id}/driver`).set(admin).send({ driverId: off }).expect(409)).body.code).toBe('DRIVER_OFF_SHIFT');
    await http().post(`/v1/admin/orders/${id}/driver`).set(admin).send({ driverId: second }).expect(204);
    expect(await sql('SELECT driver_id, status FROM orders WHERE id = ?', [id])).toEqual([{ driver_id: second, status: 'out_for_delivery' }]);
    await expect.poll(() => pushOutbox.map((p) => p.to).sort()).toEqual(['ExponentPushToken[first]', 'ExponentPushToken[second]']);
    expect(pushOutbox.find((p) => p.to === 'ExponentPushToken[second]')).toMatchObject({ title: 'طلب جديد ليك', data: { path: `/driver-order/${id}` } });
    expect(pushOutbox.find((p) => p.to === 'ExponentPushToken[first]')).toMatchObject({ title: 'الطلب اتنقل لمندوب تاني' });
  });

  it('the list shows when each order should arrive, and flags the late ones', async () => {
    const late = await insertOrder('preparing');
    await sql('UPDATE orders SET created_at = UTC_TIMESTAMP() - INTERVAL 2 HOUR WHERE id = ?', [late]);
    const fresh = await insertOrder('preparing');
    const rows = (await http().get('/v1/admin/orders?status=preparing').set(admin).expect(200)).body as { id: number; eta: string | null; late: boolean }[];
    expect(rows.find((r) => r.id === late)).toMatchObject({ late: true, eta: expect.any(String) });
    expect(rows.find((r) => r.id === fresh)).toMatchObject({ late: false, eta: expect.any(String) });
  });
});
