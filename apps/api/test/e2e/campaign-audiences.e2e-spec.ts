import type { INestApplication } from '@nestjs/common';
import type { ResultSetHeader } from 'mysql2/promise';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { createTestApp, pushOutbox } from '../utils/app.js';
import { insertCategory, insertProduct, insertStore } from '../utils/catalog.js';
import { insertUser, resetDb, setPermissions, sql } from '../utils/db.js';

const PASSWORD = 'secret123';
type Auth = { Authorization: string };

/** D1 (item 15): a campaign to a chosen audience, opening a store or a product when tapped. */
describe('campaign audiences and taps (e2e, D1)', () => {
  let app: INestApplication<App>;
  const http = () => request(app.getHttpServer());
  let admin: Auth;
  let staffId: number;
  let staff: Auth;
  let pizza: number;
  let grill: number;
  let margherita: number;
  let kofta: number;
  /** Customers: regular (ordered pizza long ago), fan (ordered pizza twice yesterday, big), fresh (never), muted (ordered, offers off), gone (disabled). */
  let regular: number;
  let fan: number;
  let fresh: number;
  let muted: number;
  let gone: number;

  const signIn = async (phone: string) => ({
    Authorization: `Bearer ${(await http().post('/v1/auth/login').send({ phone, password: PASSWORD }).expect(201)).body.accessToken}`,
  });
  const preview = (audience: object) => http().post('/v1/admin/campaigns/preview').set(admin).send({ audience });
  const count = async (audience: object) => (await preview(audience).expect(200)).body.recipients as number;
  const send = (body: object, as = admin) => http().post('/v1/admin/campaigns').set(as).send({ title: 'عرض', body: 'خصم النهارده', ...body });
  async function order(customer: number, store: number, total: number, daysAgo: number, status = 'delivered') {
    await sql<ResultSetHeader>(
      `INSERT INTO orders (customer_id, store_id, request_id, status, mode, note, items_total, delivery_fee, total, payout_option, app_percent, app_share, store_gets, store_from_driver, created_at)
       VALUES (?, ?, UUID(), ?, 'pickup', '', ?, 0, ?, 'app_share', 10, 0, 0, 0, UTC_TIMESTAMP() - INTERVAL ? DAY)`,
      [customer, store, status, total, total, daysAgo],
    );
  }
  const cairoDay = (daysAgo: number) => new Date(Date.now() - daysAgo * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
  /** The frozen work of the newest campaign: who it will reach, and what a tap opens. */
  async function lastCampaignJob() {
    const [job] = await sql<{ id: number; total_items: number; payload: Record<string, unknown> }[]>("SELECT id, total_items, payload FROM jobs WHERE ref_type = 'campaign' ORDER BY id DESC LIMIT 1");
    return job!;
  }
  async function jobItems(id: number): Promise<number[]> {
    const chunks = await sql<{ items: number[] }[]>('SELECT items FROM job_chunks WHERE job_id = ? ORDER BY seq', [id]);
    return chunks.flatMap((c) => c.items);
  }

  beforeAll(async () => {
    app = await createTestApp();
  });
  beforeEach(async () => {
    await resetDb();
    pushOutbox.length = 0;
    await insertUser('admin', '01000000001', PASSWORD);
    staffId = await insertUser('admin', '01000000009', PASSWORD);
    admin = await signIn('01000000001');
    staff = await signIn('01000000009');
    pizza = await insertStore({ name: 'بيتزا' });
    grill = await insertStore({ name: 'مشويات' });
    margherita = await insertProduct(pizza, await insertCategory(pizza), 'مارجريتا', 100);
    kofta = await insertProduct(grill, await insertCategory(grill), 'كفتة', 90);
    regular = await insertUser('customer', '01100000001', PASSWORD);
    fan = await insertUser('customer', '01100000002', PASSWORD);
    fresh = await insertUser('customer', '01100000003', PASSWORD);
    muted = await insertUser('customer', '01100000004', PASSWORD);
    gone = await insertUser('customer', '01100000005', PASSWORD);
    await sql('UPDATE users SET offers_opt_in = 1 WHERE id IN (?, ?, ?, ?)', [regular, fan, fresh, gone]);
    await sql('UPDATE users SET disabled_at = UTC_TIMESTAMP() WHERE id = ?', [gone]);
    await order(regular, pizza, 80, 40);
    await order(fan, pizza, 300, 1);
    await order(fan, grill, 200, 1);
    await order(fan, pizza, 50, 1, 'cancelled');
    await order(muted, pizza, 500, 1);
    await order(gone, pizza, 900, 1);
    for (const [user, token] of [
      [regular, 'regular'],
      [fan, 'fan'],
      [fresh, 'fresh'],
      [muted, 'muted'],
    ] as const) {
      await sql("INSERT INTO push_tokens (user_id, token, channels) VALUES (?, ?, 'default')", [user, `ExponentPushToken[${token}]`]);
    }
  });
  afterAll(async () => {
    await app.close();
  });

  it('each audience counts only live customers with offers on', async () => {
    expect(await count({ kind: 'all' })).toBe(3);
    expect(await count({ kind: 'picked', userIds: [fan, muted, gone, fresh] })).toBe(2);
    expect(await count({ kind: 'ordered_from_store', storeId: pizza })).toBe(2);
    expect(await count({ kind: 'ordered_from_store', storeId: grill })).toBe(1);
    // Ordered before, nothing placed in the last 30 days: only the regular (the fan ordered yesterday, fresh never).
    expect(await count({ kind: 'inactive', days: 30 })).toBe(1);
    expect(await count({ kind: 'inactive', days: 60 })).toBe(0);
  });

  it('the top customers, by what they spent or by their delivered orders, in the days chosen', async () => {
    const days = { from: cairoDay(60), to: cairoDay(0) };
    expect(await count({ kind: 'top', by: 'spent', limit: 1, ...days })).toBe(1);
    expect(await count({ kind: 'top', by: 'orders', limit: 10, ...days })).toBe(2);
    // Only the days chosen: 45 to 30 days ago holds the regular's order alone.
    expect(await count({ kind: 'top', by: 'orders', limit: 10, from: cairoDay(45), to: cairoDay(30) })).toBe(1);

    expect((await send({ audience: { kind: 'top', by: 'spent', limit: 1, ...days } }).expect(201)).body).toMatchObject({ status: 'queued', delivered: 0 });
    const job = await lastCampaignJob();
    expect(job.total_items).toBe(1);
    expect(await jobItems(job.id)).toEqual([fan]);
  });

  it('a tap opens the store or its product; the list names the audience and the page', async () => {
    const sent = (await send({ audience: { kind: 'ordered_from_store', storeId: pizza }, storeId: pizza, productId: margherita }).expect(201)).body;
    expect(sent).toMatchObject({ recipients: 2, status: 'queued', audience: 'طلبوا من بيتزا', opens: { store: { id: pizza, name: 'بيتزا' }, product: { id: margherita, name: 'مارجريتا' } } });
    const first = await lastCampaignJob();
    expect(first.payload).toMatchObject({ path: `/store/${pizza}?product=${margherita}` });
    expect((await jobItems(first.id)).sort((a, b) => a - b)).toEqual([fan, regular].sort((a, b) => a - b));
    expect(await sql("SELECT COUNT(*) AS n FROM notifications WHERE kind = 'campaign'")).toEqual([{ n: 0 }]);

    await send({ audience: { kind: 'picked', userIds: [fresh] }, storeId: grill }).expect(201);
    const second = await lastCampaignJob();
    expect(second.payload).toMatchObject({ path: `/store/${grill}` });
    expect(await jobItems(second.id)).toEqual([fresh]);
    const list = (await http().get('/v1/admin/campaigns').set(admin).expect(200)).body;
    expect(list[0]).toMatchObject({ audience: '1 عملاء مختارين', opens: { store: { id: grill }, product: null } });
  });

  it('refuses a product of another store, an unknown store and a bad audience', async () => {
    expect((await send({ audience: { kind: 'all' }, storeId: pizza, productId: kofta }).expect(422)).body.code).toBe('CAMPAIGN_PRODUCT');
    await send({ audience: { kind: 'all' }, productId: margherita }).expect(400);
    await send({ audience: { kind: 'all' }, storeId: 999_999 }).expect(404);
    await send({ audience: { kind: 'ordered_from_store', storeId: 999_999 } }).expect(404);
    await preview({ kind: 'inactive', days: 0 }).expect(400);
    await preview({ kind: 'picked', userIds: [] }).expect(400);
    await preview({ kind: 'everyone' }).expect(400);
    expect(pushOutbox).toEqual([]);
  });

  it('the old body (a zone or everyone) still works', async () => {
    expect((await send({ zoneId: null }).expect(201)).body).toMatchObject({ recipients: 3, audience: 'كل العملاء', opens: null, status: 'queued' });
    const job = await lastCampaignJob();
    expect(await jobItems(job.id)).toHaveLength(3);
  });

  it('a send from the reports (🔔) opens the store too', async () => {
    const sent = await http()
      .post('/v1/admin/outreach')
      .set(admin)
      .send({ userIds: [fan], title: 'وحشتنا', body: 'اطلب تاني', storeId: pizza })
      .expect(201);
    expect(sent.body).toMatchObject({ sent: 1, status: 'queued' });
    const [job] = await sql<{ payload: Record<string, unknown> }[]>("SELECT payload FROM jobs WHERE ref_type = 'outreach_send' ORDER BY id DESC LIMIT 1");
    expect(job!.payload).toMatchObject({ path: `/store/${pizza}` });
    expect((await http().post('/v1/admin/outreach').set(admin).send({ userIds: [fan], title: 'x', body: 'y', storeId: pizza, productId: kofta }).expect(422)).body.code).toBe('CAMPAIGN_PRODUCT');
  });

  it('the preview needs campaigns.send, which also lists the stores, products and customers to pick', async () => {
    await setPermissions(staffId, ['campaigns.read']);
    await http().post('/v1/admin/campaigns/preview').set(staff).send({ audience: { kind: 'all' } }).expect(403);
    for (const path of ['/v1/admin/stores', `/v1/admin/stores/${pizza}/products`, '/v1/admin/customers?q=011']) await http().get(path).set(staff).expect(403);
    await setPermissions(staffId, ['campaigns.read', 'campaigns.send']);
    await http().post('/v1/admin/campaigns/preview').set(staff).send({ audience: { kind: 'all' } }).expect(200);
    // The page picks the store, its product and the customers.
    for (const path of ['/v1/admin/stores', `/v1/admin/stores/${pizza}/products`, '/v1/admin/customers?q=011']) await http().get(path).set(staff).expect(200);
  });
});
