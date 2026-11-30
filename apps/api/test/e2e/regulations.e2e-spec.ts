import type { INestApplication } from '@nestjs/common';
import type { DriverMoney, RecordsPage, Regulation, RegulationsPage, RevenueReport, RewardRecord, StoreReport } from '@tawsela/shared';
import type { ResultSetHeader } from 'mysql2/promise';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { createTestApp } from '../utils/app.js';
import { insertStore, linkPartner } from '../utils/catalog.js';
import { insertUser, resetDb, sql } from '../utils/db.js';

const PASSWORD = 'secret123';
/** A UTC time as the test session's own time zone (a dev MySQL may run in Cairo time). */
const UTC = "CONVERT_TZ(?, '+00:00', @@session.time_zone)";
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());

type Auth = { Authorization: string };

describe('اللوائح and المكافآت والمخالفات (e2e, D5)', () => {
  let app: INestApplication<App>;
  const http = () => request(app.getHttpServer());
  let admin: Auth;
  let karim: { id: number; auth: Auth };
  let omar: number;
  let customer: number;
  let shawarma: number;
  let koshary: number;
  let partner: Auth;

  const signIn = async (phone: string, password = PASSWORD): Promise<Auth> => ({
    Authorization: `Bearer ${(await http().post('/v1/auth/login').send({ phone, password }).expect(201)).body.accessToken}`,
  });

  const regulation = async (body: Record<string, unknown>): Promise<Regulation> => (await http().post('/v1/admin/regulations').set(admin).send(body).expect(201)).body;
  const add = async (body: Record<string, unknown>): Promise<RewardRecord> => (await http().post('/v1/admin/records').set(admin).send(body).expect(201)).body;
  const records = async (query = ''): Promise<RecordsPage> => (await http().get(`/v1/admin/records?${query}`).set(admin).expect(200)).body;

  /** A delivered order of the store, maybe carried by a courier. */
  async function order(store: number, driver: number | null = null, items = 100): Promise<number> {
    const res = await sql<ResultSetHeader>(
      `INSERT INTO orders (customer_id, store_id, driver_id, request_id, status, mode, items_total, delivery_fee, total, payout_option, app_percent, app_share, store_gets, store_from_driver)
       VALUES (?, ?, ?, UUID(), 'delivered', 'delivery', ?, 20, ?, 'app_share', 10, ?, ?, ?)`,
      [customer, store, driver, items, items + 20, items / 10, items - items / 10, items - items / 10],
    );
    await sql("INSERT INTO order_events (order_id, status) VALUES (?, 'pending_review'), (?, 'delivered')", [res.insertId, res.insertId]);
    return res.insertId;
  }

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
    omar = (await http().post('/v1/admin/drivers').set(admin).send({ firstName: 'عمر', lastName: 'علي', phone: '01022222222' }).expect(201)).body.account.id;
    shawarma = await insertStore({ name: 'شاورما الساقية' });
    koshary = await insertStore({ name: 'كشري الحادقة' });
    const owner = await insertUser('partner', '01033333333', PASSWORD);
    await linkPartner(owner, shawarma);
    partner = await signIn('01033333333');
  });

  describe('اللوائح', () => {
    it('adds, edits and suspends a regulation; only the admin may', async () => {
      await http().post('/v1/admin/regulations').set(admin).send({ name: ' ', kind: 'penalty', audience: 'driver', amount: 20 }).expect(400);
      await http().post('/v1/admin/regulations').set(admin).send({ name: 'تأخير', kind: 'bonus', audience: 'driver', amount: 20 }).expect(400);
      await http().post('/v1/admin/regulations').set(admin).send({ name: 'تأخير', kind: 'penalty', audience: 'customer', amount: 20 }).expect(400);
      await http().post('/v1/admin/regulations').set(admin).send({ name: 'تأخير', kind: 'penalty', audience: 'driver', amount: -1 }).expect(400);
      await http().post('/v1/admin/regulations').set(karim.auth).send({ name: 'تأخير', kind: 'penalty', audience: 'driver', amount: 20 }).expect(403);
      await http().get('/v1/admin/regulations').set(partner).expect(403);

      const late = await regulation({ name: ' تأخير في التوصيل ', kind: 'penalty', audience: 'driver', amount: 20 });
      expect(late).toMatchObject({ name: 'تأخير في التوصيل', kind: 'penalty', audience: 'driver', amount: 20, active: true, uses: 0, lastUsedAt: null });

      const edited = (await http().put(`/v1/admin/regulations/${late.id}`).set(admin).send({ name: 'تأخير', kind: 'reward', audience: 'store', amount: 15, active: false }).expect(200)).body;
      expect(edited).toMatchObject({ name: 'تأخير', kind: 'reward', audience: 'store', amount: 15, active: false });
      await http().put('/v1/admin/regulations/9999').set(admin).send({ name: 'x', kind: 'reward', audience: 'store', amount: 0 }).expect(404);

      const actions = await sql<{ action: string; target_type: string; target_name: string }[]>('SELECT action, target_type, target_name FROM audit_log ORDER BY id');
      expect(actions.filter((a) => a.target_type === 'regulation')).toEqual([
        { action: 'regulation.create', target_type: 'regulation', target_name: 'تأخير في التوصيل' },
        { action: 'regulation.update', target_type: 'regulation', target_name: 'تأخير' },
      ]);
    });

    it('a used regulation keeps its kind and who it is for, but its name, amount and switch change', async () => {
      const late = await regulation({ name: 'تأخير', kind: 'penalty', audience: 'driver', amount: 20 });
      await add({ regulationId: late.id, driverId: karim.id, amount: 20, reason: 'اتأخر' });
      expect((await http().put(`/v1/admin/regulations/${late.id}`).set(admin).send({ name: 'تأخير', kind: 'reward', audience: 'driver', amount: 20 }).expect(409)).body.code).toBe('REGULATION_USED');
      await http().put(`/v1/admin/regulations/${late.id}`).set(admin).send({ name: 'تأخير التوصيل', kind: 'penalty', audience: 'driver', amount: 25, active: false }).expect(200);
    });

    it("lists every regulation with its uses, and the page's cards", async () => {
      const late = await regulation({ name: 'تأخير', kind: 'penalty', audience: 'driver', amount: 20 });
      const rude = await regulation({ name: 'سوء معاملة', kind: 'penalty', audience: 'store', amount: 50 });
      const fast = await regulation({ name: 'أسرع مندوب', kind: 'reward', audience: 'driver', amount: 30 });
      await regulation({ name: 'قديمة', kind: 'reward', audience: 'store', amount: 0, active: false });
      await add({ regulationId: late.id, driverId: karim.id, amount: 20, reason: 'اتأخر' });
      await add({ regulationId: late.id, driverId: omar, amount: 20, reason: 'اتأخر' });
      await add({ regulationId: fast.id, driverId: karim.id, amount: 30, reason: 'أسرع الأسبوع' });

      const page: RegulationsPage = (await http().get('/v1/admin/regulations').set(admin).expect(200)).body;
      expect(page.regulations.map((r) => [r.name, r.uses])).toEqual([
        ['تأخير', 2],
        ['سوء معاملة', 0],
        ['أسرع مندوب', 1],
        ['قديمة', 0],
      ]);
      expect(page.regulations[0]!.lastUsedAt).not.toBeNull();
      expect(page.cards).toEqual({ activePenalties: 2, activeRewards: 1, suspended: 1, neverUsed: 2, mostUsed: { id: late.id, name: 'تأخير', uses: 2 } });
      expect(rude.uses).toBe(0);
    });
  });

  describe('المكافآت والمخالفات', () => {
    it('adds a penalty on a courier with its order and complaint; he is told and his فواتيري takes it off', async () => {
      const late = await regulation({ name: 'تأخير', kind: 'penalty', audience: 'driver', amount: 20 });
      const shop = await regulation({ name: 'تأخير التجهيز', kind: 'penalty', audience: 'store', amount: 50 });
      const off = await regulation({ name: 'قديمة', kind: 'penalty', audience: 'driver', amount: 5, active: false });
      const his = await order(shawarma, karim.id);
      const notHis = await order(shawarma, omar);
      const ticket = (await sql<ResultSetHeader>("INSERT INTO tickets (customer_id, type, text) VALUES (?, 'complaint', 'الأكل وصل بارد')", [customer])).insertId;

      await http().post('/v1/admin/records').set(admin).send({ regulationId: late.id, driverId: karim.id, amount: 0, reason: 'اتأخر' }).expect(400);
      await http().post('/v1/admin/records').set(admin).send({ regulationId: late.id, driverId: karim.id, amount: 20, reason: '  ' }).expect(400);
      expect((await http().post('/v1/admin/records').set(admin).send({ regulationId: late.id, storeId: shawarma, amount: 20, reason: 'اتأخر' }).expect(422)).body.code).toBe('RECORD_WHO');
      await http().post('/v1/admin/records').set(admin).send({ regulationId: shop.id, driverId: karim.id, amount: 20, reason: 'اتأخر' }).expect(422);
      await http().post('/v1/admin/records').set(admin).send({ regulationId: late.id, driverId: customer, amount: 20, reason: 'اتأخر' }).expect(422);
      expect((await http().post('/v1/admin/records').set(admin).send({ regulationId: off.id, driverId: karim.id, amount: 5, reason: 'اتأخر' }).expect(422)).body.code).toBe('REGULATION_SUSPENDED');
      await http().post('/v1/admin/records').set(admin).send({ regulationId: 9999, driverId: karim.id, amount: 5, reason: 'اتأخر' }).expect(404);
      await http().post('/v1/admin/records').set(admin).send({ regulationId: late.id, driverId: karim.id, amount: 20, reason: 'اتأخر', orderId: notHis }).expect(404);
      await http().post('/v1/admin/records').set(admin).send({ regulationId: late.id, driverId: karim.id, amount: 20, reason: 'اتأخر', ticketId: 9999 }).expect(404);
      await http().post('/v1/admin/records').set(karim.auth).send({ regulationId: late.id, driverId: karim.id, amount: 20, reason: 'اتأخر' }).expect(403);

      const made = await add({ regulationId: late.id, driverId: karim.id, amount: 20, reason: ' اتأخر 40 دقيقة ', notes: 'اتكلمنا معاه', orderId: his, ticketId: ticket });
      expect(made).toMatchObject({
        kind: 'penalty',
        audience: 'driver',
        regulation: { id: late.id, name: 'تأخير' },
        who: { id: karim.id, name: 'كريم سعيد', phone: '01011111111' },
        amount: 20,
        reason: 'اتأخر 40 دقيقة',
        notes: 'اتكلمنا معاه',
        order: { id: his, code: String(100000 + his) },
        ticket: { id: ticket },
        by: { name: expect.any(String) },
      });
      const reward = await regulation({ name: 'أسرع مندوب', kind: 'reward', audience: 'driver', amount: 30 });
      await add({ regulationId: reward.id, driverId: karim.id, amount: 30, reason: 'أسرع الأسبوع' });

      await vi.waitFor(async () => {
        const notes = (await http().get('/v1/me/notifications').set(karim.auth).expect(200)).body.items;
        expect(notes.map((n: { kind: string; body: string }) => [n.kind, n.body])).toEqual([
          ['driver_reward', 'اتضافلك 30.00 ج.م: أسرع الأسبوع'],
          ['driver_fine', 'تم خصم 20.00 ج.م: اتأخر 40 دقيقة'],
        ]);
      });

      const money: DriverMoney = (await http().get('/v1/driver/money').set(karim.auth).expect(200)).body;
      expect(money).toMatchObject({ earnings: 20, rewards: 30, fines: 20, net: 30 });
      // An app built before D5 lists the penalties only.
      expect(money.list).toEqual([{ id: made.id, kind: 'penalty', regulation: 'تأخير', amount: 20, reason: 'اتأخر 40 دقيقة', order: made.order, createdAt: made.createdAt }]);
      expect(money.records.map((r) => [r.kind, r.amount])).toEqual([
        ['reward', 30],
        ['penalty', 20],
      ]);
      expect((await http().get(`/v1/admin/drivers/${karim.id}/money`).set(admin).expect(200)).body).toMatchObject({ rewards: 30, fines: 20, net: 30 });
    });

    it("a supplier's record goes to its partners and changes its statement and the revenue report", async () => {
      const slow = await regulation({ name: 'تأخير التجهيز', kind: 'penalty', audience: 'store', amount: 50 });
      const good = await regulation({ name: 'تقييم عالي', kind: 'reward', audience: 'store', amount: 25 });
      await order(shawarma, null, 200);
      await add({ regulationId: slow.id, storeId: shawarma, amount: 50, reason: 'اتأخر في التجهيز' });
      await add({ regulationId: good.id, storeId: shawarma, amount: 25, reason: 'تقييم 5 نجوم' });
      // Koshary sold nothing, but its penalty still shows on the revenue report.
      await add({ regulationId: slow.id, storeId: koshary, amount: 10, reason: 'اتأخر' });

      await vi.waitFor(async () => {
        const notes = (await http().get('/v1/me/notifications').set(partner).expect(200)).body.items;
        expect(notes.map((n: { kind: string }) => n.kind)).toEqual(['store_reward', 'store_penalty']);
      });

      const day = today();
      const mine: StoreReport = (await http().get(`/v1/reports/store?from=${day}&to=${day}`).set(partner).expect(200)).body;
      expect(mine.statement).toEqual({ sales: 200, commission: 20, net: 180, fromCouriers: 180, rewards: 25, penalties: 50, final: 155 });
      expect(mine.records.map((r) => [r.kind, r.regulation, r.amount])).toEqual([
        ['reward', 'تقييم عالي', 25],
        ['penalty', 'تأخير التجهيز', 50],
      ]);

      const revenue: RevenueReport = (await http().get(`/v1/admin/reports/revenue?from=${day}&to=${day}`).set(admin).expect(200)).body;
      expect(revenue.suppliers).toBe(1);
      expect(revenue.rows).toEqual([
        { storeId: shawarma, name: 'شاورما الساقية', orders: 1, sales: 200, commission: 20, net: 180, rewards: 25, penalties: 50, final: 155 },
        { storeId: koshary, name: 'كشري الحادقة', orders: 0, sales: 0, commission: 0, net: 0, rewards: 0, penalties: 10, final: -10 },
      ]);
      expect(revenue.totals).toEqual({ orders: 1, sales: 200, commission: 20, net: 180, rewards: 25, penalties: 60, final: 145 });
    });

    it('lists the period with its totals, most penalized and most used; searches every field; filters by kind and who', async () => {
      const late = await regulation({ name: 'تأخير', kind: 'penalty', audience: 'driver', amount: 20 });
      const fast = await regulation({ name: 'أسرع مندوب', kind: 'reward', audience: 'driver', amount: 30 });
      const slow = await regulation({ name: 'تأخير التجهيز', kind: 'penalty', audience: 'store', amount: 50 });
      const ticket = (await sql<ResultSetHeader>("INSERT INTO tickets (customer_id, type, text) VALUES (?, 'complaint', 'x')", [customer])).insertId;
      const a = await add({ regulationId: late.id, driverId: karim.id, amount: 20, reason: 'اتأخر', notes: 'المرة التانية' });
      await add({ regulationId: late.id, driverId: karim.id, amount: 15, reason: 'اتأخر تاني' });
      await add({ regulationId: late.id, driverId: omar, amount: 20, reason: 'اتأخر' });
      await add({ regulationId: fast.id, driverId: omar, amount: 30, reason: 'أسرع الأسبوع' });
      const s = await add({ regulationId: slow.id, storeId: koshary, amount: 50, reason: 'اتأخر', ticketId: ticket });
      // A record from long ago stays out of today's list.
      const old = await add({ regulationId: late.id, driverId: karim.id, amount: 99, reason: 'قديم' });
      await sql(`UPDATE reward_records SET created_at = ${UTC} WHERE id = ?`, ['2026-01-10 10:00:00', old.id]);

      const day = today();
      const page = await records(`from=${day}&to=${day}`);
      expect(page.records).toHaveLength(5);
      expect(page.records[0]!.id).toBe(s.id);
      expect(page.totals).toEqual({ driver: { rewards: 30, penalties: 55, count: 4 }, store: { rewards: 0, penalties: 50, count: 1 } });
      expect(page.mostPenalized).toEqual([
        { audience: 'driver', id: karim.id, name: 'كريم سعيد', count: 2, amount: 35 },
        { audience: 'store', id: koshary, name: 'كشري الحادقة', count: 1, amount: 50 },
        { audience: 'driver', id: omar, name: 'عمر علي', count: 1, amount: 20 },
      ]);
      expect(page.mostUsed[0]).toEqual({ id: late.id, name: 'تأخير', kind: 'penalty', uses: 3 });

      const ids = async (q: string) => (await records(`from=${day}&to=${day}&${q}`)).records.map((r) => r.id).sort((x, y) => x - y);
      expect(await ids('q=01011111111')).toHaveLength(2);
      expect(await ids(`q=${encodeURIComponent('الحادقة')}`)).toEqual([s.id]);
      expect(await ids(`q=${encodeURIComponent('التانية')}`)).toEqual([a.id]);
      expect(await ids(`q=${encodeURIComponent('أسرع مندوب')}`)).toHaveLength(1);
      expect(await ids(`q=${a.id}`)).toContain(a.id);
      expect(await ids(`q=${encodeURIComponent(`#${ticket}`)}`)).toEqual([s.id]);
      expect(await ids('kind=reward')).toHaveLength(1);
      expect(await ids('audience=store')).toEqual([s.id]);
      expect(await ids('kind=penalty&audience=driver')).toHaveLength(3);
      // The totals follow the search too.
      expect((await records(`from=${day}&to=${day}&audience=store`)).totals.driver.count).toBe(0);

      await http().get('/v1/admin/records?from=2026-02-01&to=2026-01-01').set(admin).expect(400);
      await http().get('/v1/admin/records?kind=bonus').set(admin).expect(400);
      expect((await records('from=2026-01-10&to=2026-01-10')).records.map((r) => r.id)).toEqual([old.id]);
    });

    it('shows, edits and deletes a record, each in سجل التغييرات', async () => {
      const late = await regulation({ name: 'تأخير', kind: 'penalty', audience: 'driver', amount: 20 });
      const rude = await regulation({ name: 'سوء معاملة', kind: 'penalty', audience: 'driver', amount: 40 });
      const made = await add({ regulationId: late.id, driverId: karim.id, amount: 20, reason: 'اتأخر' });

      expect((await http().get(`/v1/admin/records/${made.id}`).set(admin).expect(200)).body).toEqual(made);
      await http().get('/v1/admin/records/9999').set(admin).expect(404);

      const edited: RewardRecord = (
        await http().put(`/v1/admin/records/${made.id}`).set(admin).send({ regulationId: rude.id, driverId: omar, amount: 40, reason: 'كلام وحش', notes: '' }).expect(200)
      ).body;
      expect(edited).toMatchObject({ regulation: { name: 'سوء معاملة' }, who: { id: omar }, amount: 40, reason: 'كلام وحش', notes: null });
      // Suspending the regulation later does not stop editing what used it.
      await http().put(`/v1/admin/regulations/${rude.id}`).set(admin).send({ name: 'سوء معاملة', kind: 'penalty', audience: 'driver', amount: 40, active: false }).expect(200);
      await http().put(`/v1/admin/records/${made.id}`).set(admin).send({ regulationId: rude.id, driverId: omar, amount: 45, reason: 'كلام وحش' }).expect(200);

      await http().delete(`/v1/admin/records/${made.id}`).set(admin).expect(204);
      await http().delete(`/v1/admin/records/${made.id}`).set(admin).expect(404);
      const actions = await sql<{ action: string }[]>("SELECT action FROM audit_log WHERE target_type = 'record' ORDER BY id");
      expect(actions.map((a) => a.action)).toEqual(['record.create', 'record.update', 'record.update', 'record.delete']);
    });
  });
});
