import type { INestApplication } from '@nestjs/common';
import type { StoreCopied, StoreSnapshot } from '@tawsela/shared';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { createTestApp } from '../utils/app.js';
import { insertCategory, insertProduct, insertStore, linkPartner } from '../utils/catalog.js';
import { insertUser, resetDb, setPermissions, sql } from '../utils/db.js';

const PASSWORD = 'secret123';
type Auth = { Authorization: string };

/** Item 17: a new store from an existing one, with a new partner account; nothing of its history. */
describe('copy a partner (e2e, item 17)', () => {
  let app: INestApplication<App>;
  const http = () => request(app.getHttpServer());
  let admin: Auth;
  let source: number;
  const signIn = async (phone: string, password = PASSWORD) => ({
    Authorization: `Bearer ${(await http().post('/v1/auth/login').send({ phone, password }).expect(201)).body.accessToken}`,
  });
  const snapshot = async (id: number): Promise<StoreSnapshot> => (await http().get(`/v1/admin/stores/${id}/snapshot`).set(admin).expect(200)).body;
  const copy = (body: Record<string, unknown>, as = admin) => http().post(`/v1/admin/stores/${source}/copy`).set(as).send(body);
  const INPUT = { name: 'شاورما الساقية - المعادي', partner: { firstName: 'كريم', lastName: 'سمير', phone: '01055555555' } };

  beforeAll(async () => {
    app = await createTestApp();
  });
  beforeEach(async () => {
    await resetDb();
    await insertUser('admin', '01000000001', PASSWORD);
    admin = await signIn('01000000001');
    source = await insertStore({ name: 'شاورما الساقية', pickupAllowed: true });
    await sql("INSERT INTO zones (name, polygon) VALUES ('المعادي', '[]')");
    await sql(
      "UPDATE stores SET zone_id = (SELECT id FROM zones WHERE name = 'المعادي'), app_percent = 12.5, payout_option = 'app_share', uses_tiers = 1, logo = '/uploads/catalog/l.jpg', rating_sum = 45, rating_count = 10 WHERE id = ?",
      [source],
    );
    await sql("INSERT INTO cuisines (name) VALUES ('شاورما')");
    await sql("INSERT INTO store_cuisines (store_id, cuisine_id) SELECT ?, id FROM cuisines", [source]);
    const top = await insertCategory(source, 'سندوتشات', 0);
    const sub = await insertCategory(source, 'فراخ', 1);
    await sql('UPDATE store_categories SET parent_id = ? WHERE id = ?', [top, sub]);
    const product = await insertProduct(source, sub, 'شاورما فراخ', 85);
    await sql("UPDATE products SET old_price = 95, images = '[\"/uploads/catalog/p.jpg\"]', image = '/uploads/catalog/p.jpg' WHERE id = ?", [product]);
    await http()
      .patch(`/v1/admin/products/${product}`)
      .set(admin)
      .send({ optionGroups: [{ title: 'الحجم', required: true, maxChoices: 1, options: [{ name: 'كبير', priceDelta: 20 }] }], ingredients: ['ثومية'] })
      .expect(200);
    await linkPartner(await insertUser('partner', '01000000002', PASSWORD), source);
    await sql("INSERT INTO coupons (code, code_key, title, store_id, kind, value, active) VALUES ('SAQIA10', 'saqia10', 'خصم 10%', ?, 'percent', 10, 1), ('ALL5', 'all5', 'للكل', NULL, 'amount', 5, 1)", [source]);
  });
  afterAll(async () => {
    await app.close();
  });

  it('copies the store whole as a hidden store with a new partner, and its codes switched off', async () => {
    const res = await copy(INPUT).expect(201);
    const body: StoreCopied = res.body;
    expect(body.store).toMatchObject({ name: 'شاورما الساقية - المعادي', active: false });
    expect(body.partner.password).toMatch(/\S{8,}/);
    expect(body.coupons).toBe(1);
    const id = body.store.id;
    expect(id).not.toBe(source);

    const [from, to] = [await snapshot(source), await snapshot(id)];
    expect(to.store).toEqual({ ...from.store, name: 'شاورما الساقية - المعادي', active: false });
    expect(to.cuisines).toEqual(from.cuisines);
    const strip = (s: StoreSnapshot) => ({
      categories: s.categories.map((c) => ({ ...c, key: null, parent: c.parent === null ? null : s.categories.find((p) => p.key === c.parent)!.name })),
      products: s.products.map((p) => ({ ...p, key: null, category: s.categories.find((c) => c.key === p.category)!.name })),
    });
    expect(strip(to)).toEqual(strip(from));
    expect(to.products[0]).toMatchObject({ oldPrice: 95, images: ['/uploads/catalog/p.jpg'] });

    const [store] = await sql<{ rating_count: number }[]>('SELECT rating_count FROM stores WHERE id = ?', [id]);
    expect(store!.rating_count).toBe(0);
    const codes = await sql<{ code: string; code_key: string; active: number; title: string }[]>('SELECT code, code_key, active, title FROM coupons WHERE store_id = ?', [id]);
    expect(codes).toEqual([{ code: expect.stringMatching(/^SAQIA10[A-Z2-9]{3}$/), code_key: expect.any(String), active: 0, title: 'خصم 10%' }]);
    expect(codes[0]!.code_key).toBe(codes[0]!.code.toLowerCase());

    const partner = await signIn('01055555555', body.partner.password);
    expect((await http().get('/v1/partner/store').set(partner).expect(200)).body).toMatchObject({ id });
    const log = (await http().get('/v1/admin/audit').set(admin).expect(200)).body.entries;
    expect(log[0]).toMatchObject({ action: 'store.copy', target: { type: 'store', id }, details: { from: source, fromName: 'شاورما الساقية', coupons: 1 } });
  });

  it('leaves the favourites and partner accounts of the source behind', async () => {
    const customer = await insertUser('customer', '01011111111', PASSWORD);
    await sql('INSERT INTO favorite_stores (user_id, store_id) VALUES (?, ?)', [customer, source]);
    const { body } = await copy(INPUT).expect(201);
    const id = body.store.id;
    expect(await sql('SELECT user_id FROM favorite_stores WHERE store_id = ?', [id])).toEqual([]);
    expect(await sql("SELECT id FROM users WHERE store_id = ? AND phone <> '01055555555'", [id])).toEqual([]);
  });

  it('refuses a phone that has an account, and creates nothing', async () => {
    const before = await sql<{ n: number }[]>('SELECT COUNT(*) n FROM stores');
    const res = await copy({ ...INPUT, partner: { ...INPUT.partner, phone: '01000000002' } }).expect(409);
    expect(res.body.code).toBe('PHONE_TAKEN');
    expect(await sql('SELECT COUNT(*) n FROM stores')).toEqual(before);
  });

  it('needs stores.copy; an unknown store is 404; a missing name is 400', async () => {
    const staff = await insertUser('admin', '01000000003', PASSWORD);
    await setPermissions(staff, ['stores.create', 'stores.read', 'partners.manage']);
    await copy(INPUT, await signIn('01000000003')).expect(403);
    await http().post('/v1/admin/stores/99999/copy').set(admin).send(INPUT).expect(404);
    await copy({ ...INPUT, name: '' }).expect(400);
  });
});
