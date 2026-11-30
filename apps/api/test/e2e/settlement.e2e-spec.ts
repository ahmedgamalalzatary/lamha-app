import type { INestApplication } from '@nestjs/common';
import type { AdminDriverMoney, DriverMoney, DriverSettlement, SettlementBalance } from '@tawsela/shared';
import type { ResultSetHeader } from 'mysql2/promise';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { createTestApp } from '../utils/app.js';
import { insertStore } from '../utils/catalog.js';
import { insertUser, resetDb, sql } from '../utils/db.js';

const PASSWORD = 'secret123';

type Auth = { Authorization: string };
interface Cash {
  total?: number;
  walletPaid?: number;
  storeFromDriver: number;
  driverFee?: number | null;
  points?: number;
}

describe('التصفير: settling a courier (e2e, D6)', () => {
  let app: INestApplication<App>;
  const http = () => request(app.getHttpServer());
  let admin: Auth;
  let karim: { id: number; auth: Auth };
  let customer: number;
  let store: number;

  const signIn = async (phone: string, password = PASSWORD): Promise<Auth> => ({
    Authorization: `Bearer ${(await http().post('/v1/auth/login').send({ phone, password }).expect(201)).body.accessToken}`,
  });

  /** A delivered cash order of his: items 170, delivery 30, total 200 unless told otherwise. */
  async function delivered(c: Cash, driver = karim.id, status = 'delivered'): Promise<number> {
    const res = await sql<ResultSetHeader>(
      `INSERT INTO orders (customer_id, store_id, driver_id, request_id, status, mode, items_total, delivery_fee, total, wallet_paid, payout_option, app_percent, app_share, store_gets, store_from_driver, driver_fee, driver_points)
       VALUES (?, ?, ?, UUID(), ?, 'delivery', 170, 30, ?, ?, 'app_share', 10, 17, 153, ?, ?, ?)`,
      [customer, store, driver, status, c.total ?? 200, c.walletPaid ?? 0, c.storeFromDriver, c.driverFee === undefined ? 30 : c.driverFee, c.points ?? 0],
    );
    return res.insertId;
  }

  const regulation = async (kind: 'reward' | 'penalty') =>
    (await http().post('/v1/admin/regulations').set(admin).send({ name: kind === 'reward' ? 'أسرع مندوب' : 'تأخير', kind, audience: 'driver', amount: 0 }).expect(201)).body.id as number;
  const record = async (regulationId: number, amount: number) =>
    (await http().post('/v1/admin/records').set(admin).send({ regulationId, driverId: karim.id, amount, reason: 'سبب' }).expect(201)).body.id as number;
  const balanceOf = async (): Promise<SettlementBalance> => ((await http().get(`/v1/admin/drivers/${karim.id}/money`).set(admin).expect(200)).body as AdminDriverMoney).balance;
  const settle = (b: Pick<SettlementBalance, 'difference' | 'payer'>) => http().post(`/v1/admin/drivers/${karim.id}/settlements`).set(admin).send({ difference: b.difference, payer: b.payer });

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
    customer = await insertUser('customer', '01554459196', PASSWORD);
    const made = (await http().post('/v1/admin/drivers').set(admin).send({ firstName: 'كريم', lastName: 'سعيد', phone: '01011111111' }).expect(201)).body;
    karim = { id: made.account.id, auth: await signIn('01011111111', made.password) };
    store = await insertStore({ name: 'شاورما الساقية' });
    await http().patch('/v1/admin/settings/drivers').set(admin).send({ pointValue: 2.5 }).expect(200);
  });

  it('counts app money he kept against what the app owes him, for every payout option', async () => {
    // Option 2: he keeps the 30 delivery and owes the 17 share.
    await delivered({ storeFromDriver: 153, points: 4 });
    // Option 3: he paid the store nothing and holds the 170 items.
    await delivered({ storeFromDriver: 0 });
    // Option 1 with 50 from the wallet: he collected 150, paid 170, and is owed 50.
    await delivered({ storeFromDriver: 170, walletPaid: 50 });
    // Not delivered, or someone else's: not counted.
    await delivered({ storeFromDriver: 0 }, karim.id, 'out_for_delivery');
    const omar = await insertUser('driver', '01022222222', PASSWORD);
    await delivered({ storeFromDriver: 0 }, omar);
    await record(await regulation('reward'), 20);
    await record(await regulation('penalty'), 5);

    const balance = await balanceOf();
    expect(balance).toEqual({
      orders: 3,
      owedToHim: { earnings: 50, points: 4, pointsCash: 10, rewards: 20, total: 80 },
      heHolds: { appCash: 187, penalties: 5, total: 192 },
      difference: 112,
      payer: 'driver',
    });
    // He sees the same in فواتيري.
    expect(((await http().get('/v1/driver/money').set(karim.auth).expect(200)).body as DriverMoney).balance).toEqual(balance);

    const list = (await http().get('/v1/admin/drivers/settlements').set(admin).expect(200)).body as { driver: { id: number; name: string }; balance: SettlementBalance }[];
    expect(list.map((r) => [r.driver.name, r.balance.difference, r.balance.payer])).toEqual([
      ['كريم سعيد', 112, 'driver'],
      ['Test driver', 170, 'driver'],
    ]);
    await http().get('/v1/admin/drivers/settlements').set(karim.auth).expect(403);
  });

  it('تصفير records who paid whom, zeroes both, pays his points and tells him; the next one starts again', async () => {
    const first = await delivered({ storeFromDriver: 153, points: 4 });
    const fast = await regulation('reward');
    const reward = await record(fast, 30);

    const balance = await balanceOf();
    // Owed 10 points cash + 30 reward = 40, he holds 17: the app pays him 23.
    expect(balance).toMatchObject({ difference: 23, payer: 'app' });
    expect((await settle({ difference: 20, payer: 'app' }).expect(409)).body.code).toBe('SETTLEMENT_CHANGED');
    expect((await settle({ difference: 23, payer: 'driver' }).expect(409)).body.code).toBe('SETTLEMENT_CHANGED');
    await http().post(`/v1/admin/drivers/${karim.id}/settlements`).set(admin).send({}).expect(400);
    await http().post(`/v1/admin/drivers/${karim.id}/settlements`).set(karim.auth).send({ difference: 23, payer: 'app' }).expect(403);

    const done: DriverSettlement = (await settle(balance).expect(201)).body;
    expect(done).toMatchObject({ orders: 1, owedToHim: 40, heHolds: 17, difference: 23, payer: 'app', by: { id: expect.any(Number) } });

    expect(await balanceOf()).toEqual({
      orders: 0,
      owedToHim: { earnings: 0, points: 0, pointsCash: 0, rewards: 0, total: 0 },
      heHolds: { appCash: 0, penalties: 0, total: 0 },
      difference: 0,
      payer: null,
    });
    expect((await settle({ difference: 0, payer: null }).expect(409)).body.code).toBe('NOTHING_TO_SETTLE');
    expect(await sql('SELECT driver_settlement_id AS s FROM orders WHERE id = ?', [first])).toEqual([{ s: done.id }]);
    expect(await sql('SELECT points, value, settlement_id AS s FROM driver_payouts')).toEqual([{ points: 4, value: '10.00', s: done.id }]);

    // A settled record stays as it was.
    expect((await http().put(`/v1/admin/records/${reward}`).set(admin).send({ regulationId: fast, driverId: karim.id, amount: 1, reason: 'x' }).expect(409)).body.code).toBe('RECORD_SETTLED');
    expect((await http().delete(`/v1/admin/records/${reward}`).set(admin).expect(409)).body.code).toBe('RECORD_SETTLED');
    expect((await http().get(`/v1/admin/records/${reward}`).set(admin).expect(200)).body.settled).toBe(true);

    await vi.waitFor(async () => {
      const notes = (await http().get('/v1/me/notifications').set(karim.auth).expect(200)).body.items;
      expect(notes.filter((n: { kind: string }) => n.kind === 'driver_settled').map((n: { body: string }) => n.body)).toEqual(['اتصفّى حسابك: التطبيق دفعلك 23.00 ج.م']);
    });
    expect(await sql("SELECT action FROM audit_log WHERE action = 'driver.settle'")).toHaveLength(1);

    // What comes after waits for the next تصفير, which lists above the first.
    await delivered({ storeFromDriver: 153 });
    expect(await balanceOf()).toMatchObject({ orders: 1, difference: 17, payer: 'driver' });
    const second: DriverSettlement = (await settle({ difference: 17, payer: 'driver' }).expect(201)).body;
    const money: DriverMoney = (await http().get('/v1/driver/money').set(karim.auth).expect(200)).body;
    expect(money.settlements.map((x) => [x.id, x.difference, x.payer])).toEqual([
      [second.id, 17, 'driver'],
      [done.id, 23, 'app'],
    ]);
  });

  it('settles even when nothing changes hands', async () => {
    await delivered({ storeFromDriver: 170 });
    const balance = await balanceOf();
    expect(balance).toMatchObject({ orders: 1, difference: 0, payer: null });
    expect((await settle(balance).expect(201)).body).toMatchObject({ orders: 1, difference: 0, payer: null });
  });
});
