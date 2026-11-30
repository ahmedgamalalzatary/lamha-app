import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { createTestApp } from '../utils/app.js';
import { insertCategory, insertProduct, insertStore, linkPartner } from '../utils/catalog.js';
import { insertUser, resetDb, sql } from '../utils/db.js';

const PASSWORD = 'secret123';
const FAYOUM = [
  { lat: 29.25, lng: 30.78 },
  { lat: 29.36, lng: 30.78 },
  { lat: 29.36, lng: 30.9 },
  { lat: 29.25, lng: 30.9 },
];
const ADDRESS = { type: 'apartment', building: 'مبنى 2', apartment: 'شقه 2', floor: '3', street: 'شارع 2', landmark: 'temp', phone: '01554459196', isDefault: false, lat: 29.3205, lng: 30.8364 };

describe('حق التطبيق per product and category (e2e, D3)', () => {
  let app: INestApplication<App>;
  const http = () => request(app.getHttpServer());
  let admin: { Authorization: string };
  let customer: { Authorization: string };
  let partner: { Authorization: string };
  let store: number;
  let mains: number;
  let grills: number;
  let drinks: number;
  let kofta: number;
  let tikka: number;
  let cola: number;
  let address: number;
  let requests = 0;

  const signIn = async (phone: string) => ({
    Authorization: `Bearer ${(await http().post('/v1/auth/login').send({ phone, password: PASSWORD }).expect(201)).body.accessToken}`,
  });

  async function order(items: [number, number][]) {
    let cartId = 0;
    for (const [productId, quantity] of items) {
      cartId = (await http().post('/v1/me/cart/lines').set(customer).send({ productId, quantity, optionIds: [], removedIngredientIds: [] }).expect(201)).body.cart.id;
    }
    const where = { cartId, addressId: address };
    const bill = (await http().post('/v1/me/checkout/quote').set(customer).send(where).expect(200)).body;
    const requestId = `00000000-0000-4000-8000-${String(++requests).padStart(12, '0')}`;
    return (await http().post('/v1/me/orders').set(customer).send({ ...where, slot: null, expectedTotal: bill.total, requestId }).expect(201)).body.order.id as number;
  }

  beforeAll(async () => {
    app = await createTestApp();
  });
  beforeEach(async () => {
    await resetDb();
    await insertUser('admin', '01000000001', PASSWORD);
    await insertUser('customer', '01554459196', PASSWORD);
    admin = await signIn('01000000001');
    customer = await signIn('01554459196');
    const fayoum = (await http().post('/v1/admin/zones').set(admin).send({ name: 'الفيوم', polygon: FAYOUM, active: true }).expect(201)).body.id;
    store = await insertStore({ name: 'مشويات أبو علي' });
    await sql("UPDATE stores SET zone_id = ?, lat = 29.3, lng = 30.82, payout_option = 'app_share', app_percent = 12 WHERE id = ?", [fayoum, store]);
    mains = await insertCategory(store, 'مشويات');
    grills = await insertCategory(store, 'كفتة');
    await sql('UPDATE store_categories SET parent_id = ? WHERE id = ?', [mains, grills]);
    drinks = await insertCategory(store, 'مشروبات');
    kofta = await insertProduct(store, grills, 'كفتة', 100);
    tikka = await insertProduct(store, mains, 'تكة', 50);
    cola = await insertProduct(store, drinks, 'كولا', 20);
    await linkPartner(await insertUser('partner', '01000000002', PASSWORD), store);
    partner = await signIn('01000000002');
    address = (await http().post('/v1/me/addresses').set(customer).send(ADDRESS).expect(201)).body.id;
  });
  afterAll(async () => {
    await app.close();
  });

  it('the admin sets or clears a product\'s and a category\'s percent; each change is logged', async () => {
    await http().put(`/v1/admin/products/${kofta}/app-percent`).set(admin).send({ appPercent: 20 }).expect(200);
    await http().put(`/v1/admin/categories/${mains}/app-percent`).set(admin).send({ appPercent: 15 }).expect(200);
    await http().put(`/v1/admin/categories/${drinks}/app-percent`).set(admin).send({ appPercent: 0 }).expect(200);
    for (const appPercent of [-1, 101, 7.555, '10']) await http().put(`/v1/admin/products/${kofta}/app-percent`).set(admin).send({ appPercent }).expect(400);
    await http().put(`/v1/admin/products/${kofta}/app-percent`).set(admin).send({}).expect(400);
    await http().put('/v1/admin/products/999999/app-percent').set(admin).send({ appPercent: 5 }).expect(404);
    await http().put(`/v1/admin/products/${kofta}/app-percent`).set(partner).send({ appPercent: 1 }).expect(403);

    const shown = (await http().get(`/v1/admin/stores/${store}/commissions`).set(admin).expect(200)).body;
    expect(shown).toEqual({
      global: 10,
      store: 12,
      categories: [
        { id: mains, parentId: null, appPercent: 15 },
        { id: grills, parentId: mains, appPercent: null },
        { id: drinks, parentId: null, appPercent: 0 },
      ],
      products: [
        { id: kofta, categoryId: grills, appPercent: 20 },
        { id: tikka, categoryId: mains, appPercent: null },
        { id: cola, categoryId: drinks, appPercent: null },
      ],
    });
    await http().get(`/v1/admin/stores/${store}/commissions`).set(partner).expect(403);

    await http().put(`/v1/admin/products/${kofta}/app-percent`).set(admin).send({ appPercent: null }).expect(200);
    const log = await sql<{ action: string; target_type: string; target_name: string; details: unknown }[]>(
      "SELECT action, target_type, target_name, details FROM audit_log WHERE action IN ('product.commission', 'category.commission') ORDER BY id",
    );
    expect(log).toEqual([
      { action: 'product.commission', target_type: 'product', target_name: 'كفتة', details: { store: 'مشويات أبو علي', appPercent: 20 } },
      { action: 'category.commission', target_type: 'category', target_name: 'مشويات', details: { store: 'مشويات أبو علي', appPercent: 15 } },
      { action: 'category.commission', target_type: 'category', target_name: 'مشروبات', details: { store: 'مشويات أبو علي', appPercent: 0 } },
      { action: 'product.commission', target_type: 'product', target_name: 'كفتة', details: { store: 'مشويات أبو علي', appPercent: null } },
    ]);
  });

  it('the partner cannot set it through its own product and category forms', async () => {
    await http().patch(`/v1/partner/products/${kofta}`).set(partner).send({ appPercent: 1 }).expect(400);
    await http().patch(`/v1/partner/categories/${mains}`).set(partner).send({ appPercent: 1 }).expect(400);
  });

  it('never shows the percent to customers or partners', async () => {
    await http().put(`/v1/admin/products/${kofta}/app-percent`).set(admin).send({ appPercent: 20 }).expect(200);
    await http().put(`/v1/admin/categories/${mains}/app-percent`).set(admin).send({ appPercent: 15 }).expect(200);
    for (const [path, as] of [
      [`/v1/catalog/stores/${store}`, customer],
      ['/v1/catalog/search?q=%D9%83%D9%81%D8%AA%D8%A9', customer],
      ['/v1/partner/products', partner],
      ['/v1/partner/categories', partner],
    ] as const) {
      const res = await http().get(path).set(as).expect(200);
      expect(JSON.stringify(res.body)).not.toContain('ppPercent');
    }
  });

  it('each line pays its own percent, fixed when placed; the order\'s share is their sum', async () => {
    await http().put(`/v1/admin/products/${kofta}/app-percent`).set(admin).send({ appPercent: 20 }).expect(200);
    await http().put(`/v1/admin/categories/${mains}/app-percent`).set(admin).send({ appPercent: 15 }).expect(200);
    // كفتة 100 at its own 20%; تكة 2 × 50 at its category's 15%; كولا 20 at the store's 12%.
    const id = await order([
      [kofta, 1],
      [tikka, 2],
      [cola, 1],
    ]);
    const lines = await sql<{ name: string; app_percent: string; app_share: string }[]>('SELECT name, app_percent, app_share FROM order_lines WHERE order_id = ? ORDER BY id', [id]);
    expect(lines).toEqual([
      { name: 'كفتة', app_percent: '20.00', app_share: '20.00' },
      { name: 'تكة', app_percent: '15.00', app_share: '15.00' },
      { name: 'كولا', app_percent: '12.00', app_share: '2.40' },
    ]);
    const [o] = await sql<Record<string, string>[]>('SELECT items_total, app_share, store_gets, store_from_driver FROM orders WHERE id = ?', [id]);
    expect(o).toEqual({ items_total: '220.00', app_share: '37.40', store_gets: '182.60', store_from_driver: '182.60' });

    // Changed later: the placed order keeps its numbers.
    await http().put(`/v1/admin/products/${kofta}/app-percent`).set(admin).send({ appPercent: 50 }).expect(200);
    const [again] = await sql<{ app_share: string }[]>('SELECT app_share FROM orders WHERE id = ?', [id]);
    expect(again!.app_share).toBe('37.40');
  });

  it('a sub-category with no percent follows its main category; with none set, the store\'s', async () => {
    await http().put(`/v1/admin/categories/${mains}/app-percent`).set(admin).send({ appPercent: 15 }).expect(200);
    const id = await order([[kofta, 1]]);
    const [line] = await sql<{ app_percent: string; app_share: string }[]>('SELECT app_percent, app_share FROM order_lines WHERE order_id = ?', [id]);
    expect(line).toEqual({ app_percent: '15.00', app_share: '15.00' });

    // 3 × كولا 20, over the store's minimum: the store's 12%.
    const plain = await order([[cola, 3]]);
    const [o] = await sql<{ app_share: string }[]>('SELECT app_share FROM orders WHERE id = ?', [plain]);
    expect(o!.app_share).toBe('7.20');
  });
});
