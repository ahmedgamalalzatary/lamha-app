import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { createTestApp } from '../utils/app.js';
import { insertCategory, insertProduct, insertStore } from '../utils/catalog.js';
import { insertUser, resetDb, sql } from '../utils/db.js';

const PASSWORD = 'secret123';

describe('browsing without an account (e2e, L8 #17)', () => {
  let app: INestApplication<App>;
  const http = () => request(app.getHttpServer());
  let hadaqa: number;
  let masalla: number;
  let shawarma: number;
  let koshary: number;
  let chicken: number;
  let off: number;
  let plate: number;

  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(async () => {
    await resetDb();
    const zone = async (name: string, active = true) =>
      (await sql<{ insertId: number }>('INSERT INTO zones (name, polygon, active) VALUES (?, ?, ?)', [name, '[]', active])).insertId;
    hadaqa = await zone('الحادقة');
    masalla = await zone('المسلة');
    await zone('المقفولة', false);
    shawarma = await insertStore({ name: 'شاورما الساقية' });
    koshary = await insertStore({ name: 'كشري التحرير' });
    await sql('UPDATE stores SET zone_id = ? WHERE id = ?', [hadaqa, shawarma]);
    await sql('UPDATE stores SET zone_id = ? WHERE id = ?', [masalla, koshary]);
    const category = await insertCategory(shawarma);
    chicken = await insertProduct(shawarma, category, 'شاورما فراخ', 85);
    off = await insertProduct(shawarma, category, 'شاورما لحمة', 120, false);
    plate = await insertProduct(koshary, await insertCategory(koshary), 'كشري كبير', 40);
  });

  it('reads the home, the store lists (one zone with zoneId), search, offers and a store page without a token', async () => {
    await http().get('/v1/catalog/home').expect(200);
    await http().get('/v1/catalog/cuisines').expect(200);
    const all = (await http().get('/v1/catalog/stores').expect(200)).body as { name: string }[];
    expect(all.map((s) => s.name).sort()).toEqual(['شاورما الساقية', 'كشري التحرير']);
    expect((await http().get(`/v1/catalog/stores?zoneId=${hadaqa}`).expect(200)).body.map((s: { name: string }) => s.name)).toEqual(['شاورما الساقية']);
    expect((await http().get(`/v1/catalog/search?q=${encodeURIComponent('شاورما')}&zoneId=${masalla}`).expect(200)).body).toEqual([]);
    expect((await http().get(`/v1/catalog/search?q=${encodeURIComponent('شاورما')}`).expect(200)).body).toHaveLength(1);
    await http().get(`/v1/catalog/search/suggestions?q=${encodeURIComponent('كش')}&zoneId=${masalla}`).expect(200);
    await http().get('/v1/catalog/offers?kind=discounts&scope=all').expect(200);
    expect((await http().get(`/v1/catalog/stores/${shawarma}`).expect(200)).body).toMatchObject({ name: 'شاورما الساقية', area: 'الحادقة' });
    // An address belongs to an account: a guest cannot pass one.
    await http().get('/v1/catalog/stores?addressId=1').expect(401);
  });

  it('a bad token is still refused, so the app renews it; account routes still need one', async () => {
    await http().get('/v1/catalog/stores').set('Authorization', 'Bearer nonsense').expect(401);
    await http().get('/v1/me/carts').expect(401);
    await http().get('/v1/me/orders').expect(401);
  });

  it('lists the switched-on zones for "نوصلك فين؟"', async () => {
    expect((await http().get('/v1/zones').expect(200)).body).toEqual([
      { id: hadaqa, name: 'الحادقة' },
      { id: masalla, name: 'المسلة' },
    ]);
  });

  it("prices a guest's cart like the account's cart, without saving anything", async () => {
    const body = {
      lines: [
        { productId: chicken, quantity: 2, optionIds: [], removedIngredientIds: [], note: 'حار' },
        { productId: off, quantity: 1, optionIds: [], removedIngredientIds: [] },
      ],
      note: 'الباب الخلفي',
      mode: 'delivery',
    };
    const { cart } = (await http().post('/v1/catalog/cart-preview').send(body).expect(200)).body;
    expect(cart).toMatchObject({
      id: 0,
      store: { id: shawarma, name: 'شاورما الساقية', isOpen: true },
      note: 'الباب الخلفي',
      mode: 'delivery',
      lines: [
        { id: 1, product: { name: 'شاورما فراخ' }, quantity: 2, unitPrice: 85, note: 'حار', available: true },
        { id: 2, product: { name: 'شاورما لحمة' }, quantity: 1, available: false },
      ],
    });
    // Summed as a saved cart sums it; "تابع للدفع" stops on the unavailable line.
    expect(cart.total).toBe(290);
    expect((await sql<unknown[]>('SELECT id FROM carts')).length).toBe(0);

    expect((await http().post('/v1/catalog/cart-preview').send({ lines: [] }).expect(200)).body).toEqual({ cart: null });
    await http().post('/v1/catalog/cart-preview').send({ lines: [body.lines[0], { productId: plate, quantity: 1, optionIds: [], removedIngredientIds: [] }] }).expect(400);
    await http().post('/v1/catalog/cart-preview').send({ lines: [{ productId: 99999, quantity: 1, optionIds: [], removedIngredientIds: [] }] }).expect(404);
    // A choice the product no longer offers (the store changed its options since): the line is marked
    // unavailable, as in a saved cart, so the guest can still open the cart and take it out.
    const changed = (await http().post('/v1/catalog/cart-preview').send({ lines: [{ productId: chicken, quantity: 1, optionIds: [12345], removedIngredientIds: [] }] }).expect(200)).body;
    expect(changed.cart.lines).toEqual([expect.objectContaining({ id: 1, available: false })]);
    await http().post('/v1/catalog/cart-preview').send({ lines: [{ productId: chicken, quantity: 100, optionIds: [], removedIngredientIds: [] }] }).expect(400);
  });

  it('a signed-in customer still gets their own scope from an address', async () => {
    await insertUser('customer', '01554459196', PASSWORD);
    const token = (await http().post('/v1/auth/login').send({ phone: '01554459196', password: PASSWORD }).expect(201)).body.accessToken as string;
    await http().get('/v1/catalog/stores?addressId=9999').set('Authorization', `Bearer ${token}`).expect(404);
    expect((await http().get(`/v1/catalog/stores?zoneId=${masalla}`).set('Authorization', `Bearer ${token}`).expect(200)).body).toHaveLength(1);
  });
});
