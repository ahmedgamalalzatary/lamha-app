import type { INestApplication } from '@nestjs/common';
import { rm } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { createTestApp } from '../utils/app.js';
import { insertCategory, insertProduct, insertStore, linkPartner } from '../utils/catalog.js';
import { insertUser, resetDb, sql } from '../utils/db.js';

const PASSWORD = 'secret123';
const A = '/uploads/catalog/a.jpg';
const B = '/uploads/catalog/b.jpg';
const C = '/uploads/catalog/c.jpg';
type Auth = { Authorization: string };

describe('product calories and photos, صور المنتجات (e2e, D18)', () => {
  let app: INestApplication<App>;
  const http = () => request(app.getHttpServer());
  let admin: Auth;
  let partner: Auth;
  let store: number;
  let other: number;
  let category: number;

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
    store = await insertStore({ name: 'شاورما الساقية' });
    other = await insertStore({ name: 'كشري التحرير' });
    category = await insertCategory(store);
    await linkPartner(await insertUser('partner', '01000000002', PASSWORD), store);
    partner = await signIn('01000000002');
  });
  afterAll(async () => {
    await app.close();
  });

  it('keeps up to 6 photos in order with the first as the main one, and optional calories', async () => {
    const made = (await http().post(`/v1/admin/stores/${store}/products`).set(admin).send({ categoryId: category, name: 'شاورما', price: 85, images: [A, B], calories: 450 }).expect(201)).body;
    expect(made).toMatchObject({ image: A, images: [A, B], calories: 450 });

    const reordered = (await http().patch(`/v1/admin/products/${made.id}`).set(admin).send({ images: [B, C, A] }).expect(200)).body;
    expect(reordered).toMatchObject({ image: B, images: [B, C, A], calories: 450 });
    // An app build before D18 sends only image: the main one changes, the rest stay.
    expect((await http().patch(`/v1/admin/products/${made.id}`).set(admin).send({ image: A }).expect(200)).body.images).toEqual([A, C]);
    expect((await http().patch(`/v1/admin/products/${made.id}`).set(admin).send({ images: [], calories: null }).expect(200)).body).toMatchObject({ image: null, images: [], calories: null });

    await http().patch(`/v1/admin/products/${made.id}`).set(admin).send({ images: Array.from({ length: 7 }, (_, i) => `/uploads/catalog/${i}.jpg`) }).expect(400);
    await http().patch(`/v1/admin/products/${made.id}`).set(admin).send({ images: ['https://x.com/a.jpg'] }).expect(400);
    await http().patch(`/v1/admin/products/${made.id}`).set(admin).send({ calories: -1 }).expect(400);
    await http().patch(`/v1/admin/products/${made.id}`).set(admin).send({ calories: 10_001 }).expect(400);
    await http().patch(`/v1/admin/products/${made.id}`).set(admin).send({ calories: 2.5 }).expect(400);
  });

  it("shows them on the store page; a product saved before D18 keeps its one photo", async () => {
    const old = await insertProduct(store, category, 'كفتة', 60);
    await sql("UPDATE products SET image = ?, images = '[]' WHERE id = ?", [A, old]);
    await http().patch(`/v1/admin/products/${old}`).set(admin).send({ calories: 300 }).expect(200);
    const page = (await http().get(`/v1/catalog/stores/${store}`).expect(200)).body;
    const product = page.categories.flatMap((c: { products: { id: number }[] }) => c.products).find((p: { id: number }) => p.id === old);
    expect(product).toMatchObject({ image: A, images: [A], calories: 300 });
  });

  it('the partner sets calories and photos on its own products, uploading its own', async () => {
    const id = await insertProduct(store, category, 'كفتة', 60);
    expect((await http().patch(`/v1/partner/products/${id}`).set(partner).send({ calories: 250, images: [C] }).expect(200)).body).toMatchObject({ calories: 250, image: C });
    const png = await sharp({ create: { width: 40, height: 40, channels: 3, background: '#F68B1D' } }).png().toBuffer();
    const up = (await http().post('/v1/partner/uploads').set(partner).attach('image', png, { filename: 'p.png', contentType: 'image/png' }).expect(201)).body;
    expect(up.url).toMatch(/^\/uploads\/catalog\/[0-9a-f-]{36}\.jpg$/);
    await rm(path.resolve('uploads/catalog', path.basename(up.url)), { force: true });
    await http().post('/v1/partner/uploads').set(partner).expect(400);
    await http().post('/v1/partner/uploads').set(await signIn('01000000001')).attach('image', png, { filename: 'p.png', contentType: 'image/png' }).expect(403);
  });

  it('صور المنتجات: every product with its photos, by store and without a photo', async () => {
    const withPhoto = (await http().post(`/v1/admin/stores/${store}/products`).set(admin).send({ categoryId: category, name: 'شاورما', price: 85, images: [A, B] }).expect(201)).body.id;
    const without = await insertProduct(store, category, 'كفتة', 60);
    const elsewhere = await insertProduct(other, await insertCategory(other, 'كشري'), 'كشري كبير', 40);
    const ids = async (q: string) => (await http().get(`/v1/admin/product-images${q}`).set(admin).expect(200)).body.map((r: { id: number }) => r.id);

    const all = (await http().get('/v1/admin/product-images').set(admin).expect(200)).body;
    expect(all.find((r: { id: number }) => r.id === withPhoto)).toEqual({ id: withPhoto, name: 'شاورما', storeId: store, storeName: 'شاورما الساقية', categoryName: 'سندوتشات', active: true, images: [A, B] });
    expect((await ids('')).sort()).toEqual([withPhoto, without, elsewhere].sort());
    expect((await ids(`?storeId=${store}`)).sort()).toEqual([withPhoto, without].sort());
    expect((await ids('?missing=true')).sort()).toEqual([without, elsewhere].sort());
    expect(await ids(`?storeId=${other}&missing=true`)).toEqual([elsewhere]);
    await http().get('/v1/admin/product-images').set(partner).expect(403);
  });
});
