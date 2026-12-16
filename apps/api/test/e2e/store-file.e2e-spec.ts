import type { INestApplication } from '@nestjs/common';
import type { StoreSnapshot } from '@tawsela/shared';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { createTestApp } from '../utils/app.js';
import { insertCategory, insertProduct, insertStore } from '../utils/catalog.js';
import { insertUser, resetDb, setPermissions, sql } from '../utils/db.js';

const PASSWORD = 'secret123';
type Auth = { Authorization: string };

/** Item 16: a store's whole data, for the file the dashboard builds. */
describe('store file: the snapshot (e2e, item 16)', () => {
  let app: INestApplication<App>;
  const http = () => request(app.getHttpServer());
  let admin: Auth;
  const signIn = async (phone: string) => ({
    Authorization: `Bearer ${(await http().post('/v1/auth/login').send({ phone, password: PASSWORD }).expect(201)).body.accessToken}`,
  });

  beforeAll(async () => {
    app = await createTestApp();
  });
  beforeEach(async () => {
    await resetDb();
    await insertUser('admin', '01000000001', PASSWORD);
    admin = await signIn('01000000001');
  });
  afterAll(async () => {
    await app.close();
  });

  it('gives the store, its cuisines, categories (with parents) and products with their choices, in order', async () => {
    const store = await insertStore({ name: 'شاورما الساقية', pickupAllowed: true, opensAt: '09:00:00', closesAt: '23:30:00' });
    await sql("INSERT INTO zones (name, polygon) VALUES ('المعادي', '[]')");
    await sql("UPDATE stores SET zone_id = (SELECT id FROM zones WHERE name = 'المعادي'), app_percent = 12.5, logo = '/uploads/l.webp' WHERE id = ?", [store]);
    await sql("INSERT INTO cuisines (name, sort_order) VALUES ('شاورما', 0), ('بيتزا', 1)");
    await sql("INSERT INTO store_cuisines (store_id, cuisine_id) SELECT ?, id FROM cuisines WHERE name = 'شاورما'", [store]);
    const top = await insertCategory(store, 'سندوتشات', 0);
    const sub = await insertCategory(store, 'فراخ', 1);
    await sql('UPDATE store_categories SET parent_id = ?, app_percent = 10 WHERE id = ?', [top, sub]);
    const second = await insertProduct(store, top, 'كولا', 15, false);
    const first = await insertProduct(store, sub, 'شاورما فراخ', 85);
    await sql("UPDATE products SET sort_order = 1 WHERE id = ?", [second]);
    await sql("UPDATE products SET old_price = 95, discount_paid_by = 'app', images = '[\"/uploads/a.webp\",\"/uploads/b.webp\"]', image = '/uploads/a.webp', calories = 420 WHERE id = ?", [first]);
    await http()
      .patch(`/v1/admin/products/${first}`)
      .set(admin)
      .send({ optionGroups: [{ title: 'الحجم', required: true, maxChoices: 1, options: [{ name: 'كبير', priceDelta: 20 }, { name: 'صغير', priceDelta: 0 }] }], ingredients: ['خس', 'طماطم'] })
      .expect(200);
    const other = await insertStore({ name: 'متجر تاني' });
    await insertProduct(other, await insertCategory(other), 'مش بتاعنا', 10);

    const snap: StoreSnapshot = (await http().get(`/v1/admin/stores/${store}/snapshot`).set(admin).expect(200)).body;
    expect(snap.store).toMatchObject({
      name: 'شاورما الساقية',
      vertical: 'restaurant',
      pickupAllowed: true,
      opensAt: '09:00',
      closesAt: '23:30',
      zone: 'المعادي',
      appPercent: 12.5,
      logo: '/uploads/l.webp',
      payoutOption: null,
      usesTiers: false,
    });
    expect(snap.cuisines).toEqual(['شاورما']);
    expect(snap.categories).toEqual([
      { key: String(top), parent: null, name: 'سندوتشات', image: null, sortOrder: 0, appPercent: null },
      { key: String(sub), parent: String(top), name: 'فراخ', image: null, sortOrder: 1, appPercent: 10 },
    ]);
    expect(snap.products.map((p) => p.name)).toEqual(['كولا', 'شاورما فراخ']);
    expect(snap.products[1]).toEqual({
      key: String(first),
      category: String(sub),
      name: 'شاورما فراخ',
      description: null,
      price: 85,
      oldPrice: 95,
      discountPaidBy: 'app',
      unit: null,
      images: ['/uploads/a.webp', '/uploads/b.webp'],
      calories: 420,
      active: true,
      sortOrder: 0,
      appPercent: null,
      optionGroups: [{ title: 'الحجم', required: true, maxChoices: 1, options: [{ name: 'كبير', priceDelta: 20 }, { name: 'صغير', priceDelta: 0 }] }],
      ingredients: ['خس', 'طماطم'],
    });
    expect(snap.products[0]).toMatchObject({ active: false, optionGroups: [], ingredients: [] });
  });

  it('needs stores.export; an unknown store is 404', async () => {
    const store = await insertStore();
    const staff = await insertUser('admin', '01000000002', PASSWORD);
    await setPermissions(staff, ['stores.read', 'products.read']);
    await http().get(`/v1/admin/stores/${store}/snapshot`).set(await signIn('01000000002')).expect(403);
    await setPermissions(staff, ['stores.read', 'products.read', 'stores.export']);
    await http().get(`/v1/admin/stores/${store}/snapshot`).set(await signIn('01000000002')).expect(200);
    await http().get('/v1/admin/stores/99999/snapshot').set(admin).expect(404);
  });
});
