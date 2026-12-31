import type { INestApplication } from '@nestjs/common';
import { readdir, unlink } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { createTestApp } from '../utils/app.js';
import { insertStore } from '../utils/catalog.js';
import { insertUser, resetDb, sql } from '../utils/db.js';

const PASSWORD = 'secret123';

describe('cuisines, home tiles and uploads (e2e, contract §8.2, §8.3, §1.1 A12)', () => {
  let app: INestApplication<App>;
  const http = () => request(app.getHttpServer());
  let token: string;
  const auth = () => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    app = await createTestApp();
  });
  beforeEach(async () => {
    await resetDb();
    await insertUser('admin', '01000000001', PASSWORD);
    token = (await http().post('/v1/auth/login').send({ phone: '01000000001', password: PASSWORD })).body.accessToken;
  });
  afterAll(async () => {
    await app.close();
  });

  describe('/v1/admin/cuisines', () => {
    it('adds at the end, edits, reorders and deletes (the store loses the link)', async () => {
      const a = (await http().post('/v1/admin/cuisines').set(auth()).send({ name: 'بروست', image: null }).expect(201)).body;
      const b = (await http().post('/v1/admin/cuisines').set(auth()).send({ name: 'باستا' }).expect(201)).body;
      expect([a.sortOrder, b.sortOrder]).toEqual([0, 1]);
      await http().patch(`/v1/admin/cuisines/${a.id}`).set(auth()).send({ name: 'اكل صحى' }).expect(200);
      const ordered = await http().put('/v1/admin/cuisines/order').set(auth()).send({ ids: [b.id, a.id] }).expect(200);
      expect(ordered.body.map((c: { name: string }) => c.name)).toEqual(['باستا', 'اكل صحى']);

      const store = await insertStore();
      await sql('INSERT INTO store_cuisines (store_id, cuisine_id) VALUES (?, ?)', [store, b.id]);
      await http().delete(`/v1/admin/cuisines/${b.id}`).set(auth()).expect(204);
      expect(await sql<unknown[]>('SELECT * FROM store_cuisines')).toHaveLength(0);
    });
  });

  describe('/v1/admin/home-tiles', () => {
    it('adds tiles that open a vertical or a store, and reorders them', async () => {
      const store = await insertStore({ name: 'Maky' });
      const a = (
        await http().post('/v1/admin/home-tiles').set(auth()).send({ label: 'المطاعم', row: 'fixed', targetVertical: 'restaurant', badge: null }).expect(201)
      ).body;
      const b = (
        await http().post('/v1/admin/home-tiles').set(auth()).send({ label: 'Maky', row: 'scroll', targetStoreId: store, badge: 'الماكيز' }).expect(201)
      ).body;
      expect(b).toMatchObject({ targetStoreId: store, targetVertical: null, badge: 'الماكيز' });

      await http().patch(`/v1/admin/home-tiles/${a.id}`).set(auth()).send({ badge: 'سريع' }).expect(200);
      const ordered = await http().put('/v1/admin/home-tiles/order').set(auth()).send({ ids: [b.id, a.id] }).expect(200);
      // Each row keeps its own sequence; the list comes back row by row.
      expect(ordered.body.map((t: { id: number; sortOrder: number }) => [t.id, t.sortOrder])).toEqual([
        [a.id, 1],
        [b.id, 0],
      ]);
      await http().delete(`/v1/admin/home-tiles/${b.id}`).set(auth()).expect(204);
    });

    it('needs exactly one target that exists', async () => {
      const both = await http()
        .post('/v1/admin/home-tiles')
        .set(auth())
        .send({ label: 'x', row: 'fixed', targetVertical: 'restaurant', targetStoreId: 1 })
        .expect(400);
      expect(both.body.code).toBe('TILE_TARGET');
      const none = await http().post('/v1/admin/home-tiles').set(auth()).send({ label: 'x', row: 'fixed' }).expect(400);
      expect(none.body.code).toBe('TILE_TARGET');
      await http().post('/v1/admin/home-tiles').set(auth()).send({ label: 'x', row: 'fixed', targetStoreId: 9999 }).expect(404);
    });
  });

  describe('a tile that opens only some stores (owner, 2026-12-31)', () => {
    const tile = (body: object) => http().post('/v1/admin/home-tiles').set(auth()).send({ label: 'حلويات', row: 'scroll', targetVertical: 'restaurant', ...body });
    const opened = async (query: string): Promise<number[]> => (await http().get(`/v1/catalog/stores?${query}`).expect(200)).body.map((s: { id: number }) => s.id).sort();

    it('lists the picked stores only, in the app too; none picked lists every one of the type', async () => {
      const [a, b, c] = [await insertStore({ name: 'قويدر' }), await insertStore({ name: 'شاورما' }), await insertStore({ name: 'العبد' })];
      const all = (await tile({}).expect(201)).body;
      expect(all.storeIds).toEqual([]);
      const some = (await tile({ storeIds: [c, a] }).expect(201)).body;
      expect(some.storeIds).toEqual([c, a]);

      const list = (await http().get('/v1/admin/home-tiles').set(auth()).expect(200)).body;
      expect(list.map((t: { storeIds: number[] }) => t.storeIds)).toEqual([[], [c, a]]);
      expect((await http().get('/v1/catalog/home').expect(200)).body.tiles.map((t: { storeIds: number[] }) => t.storeIds)).toEqual([[], [c, a]]);

      expect(await opened(`vertical=restaurant&tileId=${some.id}`)).toEqual([a, c]);
      expect(await opened(`vertical=restaurant&tileId=${some.id}&q=قويدر`)).toEqual([a]);
      expect(await opened(`vertical=restaurant&tileId=${all.id}`)).toEqual([a, b, c]);
      // A tile deleted while the app still shows it opens the whole type.
      expect(await opened('vertical=restaurant&tileId=9999')).toEqual([a, b, c]);

      // A hidden store leaves the list, the others stay.
      await sql('UPDATE stores SET active = 0 WHERE id = ?', [c]);
      expect(await opened(`vertical=restaurant&tileId=${some.id}`)).toEqual([a]);
    });

    it('changes and clears the picks; another field leaves them; another target drops them', async () => {
      const [a, b] = [await insertStore({ name: 'قويدر' }), await insertStore({ name: 'شاورما' })];
      const { id } = (await tile({ storeIds: [a] }).expect(201)).body;
      const patch = async (body: object) => (await http().patch(`/v1/admin/home-tiles/${id}`).set(auth()).send(body).expect(200)).body;
      expect((await patch({ badge: 'جديد' })).storeIds).toEqual([a]);
      expect((await patch({ storeIds: [b, a] })).storeIds).toEqual([b, a]);
      expect((await patch({ storeIds: [] })).storeIds).toEqual([]);
      await patch({ storeIds: [a] });
      expect(await patch({ targetVertical: null, targetStoreId: b })).toMatchObject({ targetStoreId: b, storeIds: [] });
    });

    it("refuses a store of another type, a missing one, one twice, and picks on a one-store tile", async () => {
      const [a, pharmacy] = [await insertStore({ name: 'قويدر' }), await insertStore({ name: 'صيدلية' })];
      await sql("UPDATE stores SET vertical = 'pharmacy' WHERE id = ?", [pharmacy]);
      expect((await tile({ storeIds: [a, pharmacy] }).expect(400)).body.code).toBe('TILE_STORES');
      await tile({ storeIds: [9999] }).expect(404);
      await tile({ storeIds: [a, a] }).expect(400);
      expect((await tile({ targetVertical: null, targetStoreId: a, storeIds: [a] }).expect(400)).body.code).toBe('TILE_STORES');
      expect(await sql<unknown[]>('SELECT id FROM home_tiles')).toHaveLength(0);
    });
  });

  describe('/v1/admin/home-sections (L1 #2, coloured store sections)', () => {
    const section = (storeIds: number[], extra: Record<string, unknown> = {}) => ({
      title: 'الأكثر طلباً 🔥',
      image: null,
      background: '#E8A33D',
      ink: '#3A1E00',
      storeIds,
      ...extra,
    });

    it('adds sections at the end with their stores in order, edits, reorders and deletes them', async () => {
      const [x, y] = [await insertStore({ name: 'شاورما الساقية' }), await insertStore({ name: 'كشري الحادقة' })];
      const a = (await http().post('/v1/admin/home-sections').set(auth()).send(section([y, x])).expect(201)).body;
      expect(a).toMatchObject({ title: 'الأكثر طلباً 🔥', background: '#E8A33D', ink: '#3A1E00', storeIds: [y, x], sortOrder: 0 });
      const b = (await http().post('/v1/admin/home-sections').set(auth()).send(section([x], { title: 'الجديد' })).expect(201)).body;
      expect(b.sortOrder).toBe(1);

      const edited = (await http().patch(`/v1/admin/home-sections/${a.id}`).set(auth()).send({ storeIds: [x], ink: '#FFFFFF' }).expect(200)).body;
      expect(edited).toMatchObject({ storeIds: [x], ink: '#FFFFFF', title: 'الأكثر طلباً 🔥' });

      const ordered = await http().put('/v1/admin/home-sections/order').set(auth()).send({ ids: [b.id, a.id] }).expect(200);
      expect(ordered.body.map((s: { title: string }) => s.title)).toEqual(['الجديد', 'الأكثر طلباً 🔥']);

      await http().delete(`/v1/admin/home-sections/${b.id}`).set(auth()).expect(204);
      expect((await http().get('/v1/admin/home-sections').set(auth()).expect(200)).body).toHaveLength(1);
    });

    it('refuses a missing store, a repeated store, a colour that is not #RRGGBB, and an unknown section', async () => {
      const x = await insertStore();
      await http().post('/v1/admin/home-sections').set(auth()).send(section([9999])).expect(404);
      await http().post('/v1/admin/home-sections').set(auth()).send(section([x, x])).expect(400);
      await http().post('/v1/admin/home-sections').set(auth()).send(section([])).expect(400);
      await http().post('/v1/admin/home-sections').set(auth()).send(section([x], { background: 'orange' })).expect(400);
      await http().patch('/v1/admin/home-sections/9999').set(auth()).send({ title: 'x' }).expect(404);
    });

    it('drops a deleted store from its sections', async () => {
      const [x, y] = [await insertStore(), await insertStore()];
      const a = (await http().post('/v1/admin/home-sections').set(auth()).send(section([x, y])).expect(201)).body;
      await sql('DELETE FROM stores WHERE id = ?', [x]);
      const [after] = (await http().get('/v1/admin/home-sections').set(auth()).expect(200)).body;
      expect(after).toMatchObject({ id: a.id, storeIds: [y] });
    });

    it('is for admins only', async () => {
      await insertUser('customer', '01000000002', PASSWORD);
      const customer = (await http().post('/v1/auth/login').send({ phone: '01000000002', password: PASSWORD })).body.accessToken;
      await http().get('/v1/admin/home-sections').set({ Authorization: `Bearer ${customer}` }).expect(403);
    });
  });

  describe('/v1/admin/home-layout (H2: the order and switches of the home blocks)', () => {
    const seed = async () => {
      const store = await insertStore({ name: 'توصيلة ماركت' });
      await sql("INSERT INTO home_sections (id, title, image, background, ink, sort_order) VALUES (4, 'الأكثر طلباً', '/uploads/s.jpg', '#E8A33D', '#262626', 0)");
      await sql('INSERT INTO home_section_stores (section_id, store_id, sort_order) VALUES (4, ?, 0)', [store]);
      await sql("INSERT INTO banners (id, image, place, store_id, opens, active) VALUES (7, '/uploads/r.jpg', 'rail', ?, 'products', false), (8, '/uploads/c.jpg', 'carousel', ?, 'store', true)", [store, store]);
      return store;
    };
    const keys = (blocks: { key: string; visible: boolean }[]) => blocks.map((b) => [b.key, b.visible]);

    it("lists every block in the app's first order, all shown, with each section's title and each rail's store", async () => {
      await seed();
      const res = await http().get('/v1/admin/home-layout').set(auth()).expect(200);
      expect(keys(res.body)).toEqual([
        ['points', true],
        ['tiles', true],
        ['carousel', true],
        ['invite', true],
        ['offers', true],
        // H5: lamha's stores list and cart bar start switched off.
        ['stores', false],
        ['cartbar', false],
        ['section:4', true],
        ['rail:7', true],
      ]);
      expect(res.body[7]).toMatchObject({ kind: 'section', id: 4, title: 'الأكثر طلباً', image: '/uploads/s.jpg', active: true });
      // The rail's banner is switched off on its own page.
      expect(res.body[8]).toMatchObject({ kind: 'rail', id: 7, title: 'توصيلة ماركت', image: '/uploads/r.jpg', active: false });
      expect(res.body[0]).toMatchObject({ kind: 'points', id: null, title: null, active: true });
    });

    it('saves a new order and switches; a section made later joins at the bottom', async () => {
      const store = await seed();
      const order = ['rail:7', 'section:4', 'tiles', 'carousel', 'offers', 'stores', 'cartbar', 'invite', 'points'];
      const blocks = order.map((key) => ({ key, visible: key !== 'points' }));
      const saved = await http().put('/v1/admin/home-layout').set(auth()).send({ blocks }).expect(200);
      expect(keys(saved.body)).toEqual(blocks.map((b) => [b.key, b.visible]));

      await http()
        .post('/v1/admin/home-sections')
        .set(auth())
        .send({ title: 'الجديد', image: null, background: '#4E9A82', ink: '#FFFFFF', storeIds: [store] })
        .expect(201);
      const after = (await http().get('/v1/admin/home-layout').set(auth()).expect(200)).body;
      expect(after.map((b: { key: string }) => b.key).slice(0, -1)).toEqual(order);
      expect(after.at(-1)).toMatchObject({ kind: 'section', title: 'الجديد', visible: true });
    });

    it('limits a block to some zones; no zones means every zone, and a missing zone is refused (H6)', async () => {
      await seed();
      const zone = (await sql<{ insertId: number }>("INSERT INTO zones (name, polygon) VALUES ('الفيوم', '[]')")).insertId;
      const blocks = (await http().get('/v1/admin/home-layout').set(auth()).expect(200)).body.map((b: { key: string; visible: boolean }) => ({
        key: b.key,
        visible: b.visible,
        ...(b.key === 'offers' ? { zoneIds: [zone] } : {}),
      }));
      const saved = (await http().put('/v1/admin/home-layout').set(auth()).send({ blocks }).expect(200)).body;
      expect(saved.find((b: { key: string }) => b.key === 'offers').zoneIds).toEqual([zone]);
      expect(saved.find((b: { key: string }) => b.key === 'tiles').zoneIds).toEqual([]);

      const bad = blocks.map((b: { key: string }) => (b.key === 'offers' ? { ...b, zoneIds: [9999] } : b));
      await http().put('/v1/admin/home-layout').set(auth()).send({ blocks: bad }).expect(404);
    });

    it('needs every block exactly once', async () => {
      await seed();
      const all = ['points', 'tiles', 'carousel', 'invite', 'offers', 'stores', 'cartbar', 'section:4', 'rail:7'].map((key) => ({ key, visible: true }));
      const put = (blocks: unknown) => http().put('/v1/admin/home-layout').set(auth()).send({ blocks });
      expect((await put(all.slice(1)).expect(400)).body.code).toBe('LAYOUT_BLOCKS');
      expect((await put([...all, { key: 'section:99', visible: true }]).expect(400)).body.code).toBe('LAYOUT_BLOCKS');
      expect((await put([...all, all[0]]).expect(400)).body.code).toBe('LAYOUT_BLOCKS');
      await put([{ key: 'tiles' }]).expect(400);
    });

    it('is for admins only', async () => {
      await insertUser('customer', '01000000002', PASSWORD);
      const customer = (await http().post('/v1/auth/login').send({ phone: '01000000002', password: PASSWORD })).body.accessToken;
      await http().get('/v1/admin/home-layout').set({ Authorization: `Bearer ${customer}` }).expect(403);
      await http().put('/v1/admin/home-layout').set({ Authorization: `Bearer ${customer}` }).send({ blocks: [] }).expect(403);
    });
  });

  describe('/v1/admin/home-texts (H3: words and pictures of the fixed home blocks)', () => {
    const none = { title: null, image: null };
    const texts = {
      carouselTitle: '  عروض نار 🔥 ',
      pointsTitle: 'استخدم ووفر',
      offersTitle: '',
      offerTiles: { discounts: { title: 'عروض حصرية لك', image: '/uploads/catalog/a.jpg' }, coupons: none, delivery: { title: '', image: null } },
    };

    it('starts with nothing set, so the app keeps its own words', async () => {
      expect((await http().get('/v1/admin/home-texts').set(auth()).expect(200)).body).toEqual({
        carouselTitle: null,
        pointsTitle: null,
        offersTitle: null,
        offerTiles: { discounts: none, coupons: none, delivery: none },
      });
    });

    it('saves them trimmed, an empty title as none, and the home screen gives them', async () => {
      const want = {
        carouselTitle: 'عروض نار 🔥',
        pointsTitle: 'استخدم ووفر',
        offersTitle: null,
        offerTiles: { discounts: { title: 'عروض حصرية لك', image: '/uploads/catalog/a.jpg' }, coupons: none, delivery: none },
      };
      expect((await http().put('/v1/admin/home-texts').set(auth()).send(texts).expect(200)).body).toEqual(want);
      expect((await http().get('/v1/admin/home-texts').set(auth()).expect(200)).body).toEqual(want);
      expect((await http().get('/v1/catalog/home').set(auth()).expect(200)).body.texts).toEqual(want);
      // A second save replaces the first.
      await http().put('/v1/admin/home-texts').set(auth()).send({ ...texts, pointsTitle: null }).expect(200);
      expect((await http().get('/v1/admin/home-texts').set(auth()).expect(200)).body.pointsTitle).toBeNull();
    });

    it('refuses a title that is too long, a picture that is not an upload, and a missing tile', async () => {
      await http().put('/v1/admin/home-texts').set(auth()).send({ ...texts, carouselTitle: 'x'.repeat(61) }).expect(400);
      await http()
        .put('/v1/admin/home-texts')
        .set(auth())
        .send({ ...texts, offerTiles: { ...texts.offerTiles, coupons: { title: null, image: 'https://evil.example/a.jpg' } } })
        .expect(400);
      await http().put('/v1/admin/home-texts').set(auth()).send({ ...texts, offerTiles: { discounts: none, coupons: none } }).expect(400);
      // A list where a tile or the tiles belong passes nested checks; it must be refused, not crash the save.
      await http().put('/v1/admin/home-texts').set(auth()).send({ ...texts, offerTiles: [] }).expect(400);
      await http().put('/v1/admin/home-texts').set(auth()).send({ ...texts, offerTiles: { ...texts.offerTiles, coupons: [] } }).expect(400);
    });

    it('is for admins only', async () => {
      await insertUser('customer', '01000000002', PASSWORD);
      const customer = (await http().post('/v1/auth/login').send({ phone: '01000000002', password: PASSWORD })).body.accessToken;
      await http().put('/v1/admin/home-texts').set({ Authorization: `Bearer ${customer}` }).send(texts).expect(403);
    });
  });

  describe('/v1/admin/uploads', () => {
    it('stores a photo as a JPEG no larger than 1600 px and returns its path', async () => {
      const png = await sharp({ create: { width: 2400, height: 1200, channels: 3, background: '#F68B1D' } }).png().toBuffer();
      const res = await http().post('/v1/admin/uploads').set(auth()).attach('image', png, { filename: 'cover.png', contentType: 'image/png' }).expect(201);
      expect(res.body.url).toMatch(/^\/uploads\/catalog\/[0-9a-f-]{36}\.jpg$/);

      const name = path.basename(res.body.url);
      expect(await readdir(path.resolve('uploads/catalog'))).toContain(name);
      const meta = await sharp(path.resolve('uploads/catalog', name)).metadata();
      expect([meta.format, meta.width, meta.height]).toEqual(['jpeg', 1600, 800]);

      const served = await http().get(res.body.url).expect(200);
      expect(served.headers['content-type']).toBe('image/jpeg');
      // The tests share the dev uploads folder: leave nothing behind.
      await unlink(path.resolve('uploads/catalog', name));
    });

    it('refuses a file that is not an image', async () => {
      const res = await http()
        .post('/v1/admin/uploads')
        .set(auth())
        .attach('image', Buffer.from('not an image'), { filename: 'x.png', contentType: 'image/png' })
        .expect(400);
      expect(res.body.code).toBe('IMAGE_INVALID');
      await http().post('/v1/admin/uploads').set(auth()).expect(400);
    });

    it('is for admins only', async () => {
      await insertUser('partner', '01000000002', PASSWORD);
      const partner = (await http().post('/v1/auth/login').send({ phone: '01000000002', password: PASSWORD })).body.accessToken;
      await http().post('/v1/admin/uploads').set('Authorization', `Bearer ${partner}`).expect(403);
    });
  });
});
