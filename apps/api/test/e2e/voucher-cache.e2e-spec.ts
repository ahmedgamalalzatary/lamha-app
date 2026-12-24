import type { INestApplication } from '@nestjs/common';
import type { AdminCoupon, StorePage } from '@tawsela/shared';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { createTestApp } from '../utils/app.js';
import { insertStore } from '../utils/catalog.js';
import { insertUser, resetDb, sql } from '../utils/db.js';

// The other suites run with no cache; this one runs as production does. Set before the app's modules load.
vi.hoisted(() => {
  process.env.CATALOG_CACHE_SECONDS = '30';
});

const PASSWORD = 'secret123';
const CODE = { title: 'خصم', kind: 'amount', value: 6, maxDiscount: null, minOrder: 0, startsAt: null, endsAt: null, perCustomer: 1, totalLimit: null, paidBy: 'app', active: true, audience: 'all' };

describe('قسائمي with the codes kept in memory (e2e, contract §8.4)', () => {
  let app: INestApplication<App>;
  const http = () => request(app.getHttpServer());
  let admin: { Authorization: string };
  let customer: { Authorization: string };
  let customerId: number;
  let store: number;
  let other: number;

  const signIn = async (phone: string) => ({
    Authorization: `Bearer ${(await http().post('/v1/auth/login').send({ phone, password: PASSWORD }).expect(201)).body.accessToken}`,
  });
  const make = async (code: string, over: object = {}): Promise<AdminCoupon> => (await http().post('/v1/admin/coupons').set(admin).send({ ...CODE, code, storeId: store, ...over }).expect(201)).body;
  const shown = async (id = store, who: Record<string, string> = customer) => ((await http().get(`/v1/catalog/stores/${id}`).set(who).expect(200)).body as StorePage).vouchers.map((v) => v.code);

  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(async () => {
    await resetDb();
    await insertUser('admin', '01000000001', PASSWORD);
    customerId = await insertUser('customer', '01554459196', PASSWORD);
    store = await insertStore();
    other = await insertStore();
    admin = await signIn('01000000001');
    customer = await signIn('01554459196');
  });

  it('shows the admin\'s new, changed and deleted codes at once; the store\'s own first, each part newest first', async () => {
    const first = await make('ONE');
    expect(await shown()).toEqual(['ONE']);
    await make('EVERY', { storeId: null });
    await make('TWO');
    expect(await shown()).toEqual(['TWO', 'ONE', 'EVERY']);
    expect(await shown(other)).toEqual(['EVERY']);
    await http().patch(`/v1/admin/coupons/${first.id}`).set(admin).send({ active: false }).expect(200);
    expect(await shown()).toEqual(['TWO', 'EVERY']);
    await http().delete(`/v1/admin/coupons/${first.id}`).set(admin);
    expect(await shown()).toEqual(['TWO', 'EVERY']);
  });

  it('still looks at the customer on every call: new or not, linked or not', async () => {
    await make('NEW', { audience: 'new' });
    const vip = await make('VIP', { audience: 'listed' });
    expect(await shown()).toEqual(['NEW']);
    expect(await shown(store, {})).toEqual(['NEW']);
    await http().post(`/v1/admin/coupons/${vip.id}/customers`).set(admin).send({ text: '01554459196' }).expect(201);
    expect(await shown()).toEqual(['VIP', 'NEW']);
    await sql(
      `INSERT INTO orders (customer_id, store_id, request_id, status, mode, items_total, delivery_fee, total, payout_option, app_percent, app_share, store_gets, store_from_driver)
       VALUES (?, ?, UUID(), 'delivered', 'delivery', 0, 0, 0, 'fee_only', 0, 0, 0, 0)`,
      [customerId, store],
    );
    expect(await shown()).toEqual(['VIP']);
  });

  it('leaves out a code before its start and from its end, with no new read', async () => {
    const soon = new Date(Date.now() + 2000).toISOString();
    await make('STARTS', { startsAt: soon });
    await make('ENDS', { endsAt: soon });
    expect(await shown()).toEqual(['ENDS']);
    await new Promise((r) => setTimeout(r, 2700));
    expect(await shown()).toEqual(['STARTS']);
  });
});
