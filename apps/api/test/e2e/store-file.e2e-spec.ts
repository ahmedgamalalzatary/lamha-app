import { readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { type StoreImportStatus, type StoreSnapshot, UPLOADS_DIR } from '@tawsela/shared';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { createTestApp, imageLinks } from '../utils/app.js';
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
    imageLinks.reset();
    // Store numbers start over with the database: no photo of an earlier test's store.
    await rm(path.resolve(UPLOADS_DIR, 'imports'), { recursive: true, force: true });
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

  describe('upload (D3b)', () => {
    let store: number;
    let top: number;
    let kofta: number;
    let cola: number;

    beforeEach(async () => {
      store = await insertStore({ name: 'شاورما الساقية' });
      await sql("INSERT INTO zones (name, polygon) VALUES ('المعادي', '[]'), ('الزمالك', '[]')");
      await sql("UPDATE stores SET zone_id = (SELECT id FROM zones WHERE name = 'المعادي') WHERE id = ?", [store]);
      await sql("INSERT INTO cuisines (name, sort_order) VALUES ('شاورما', 0), ('مشويات', 1)");
      top = await insertCategory(store, 'سندوتشات', 0);
      kofta = await insertProduct(store, top, 'كفتة', 70);
      cola = await insertProduct(store, top, 'كولا', 15);
      await http()
        .patch(`/v1/admin/products/${kofta}`)
        .set(admin)
        .send({ optionGroups: [{ title: 'الحجم', required: true, maxChoices: 1, options: [{ name: 'كبير', priceDelta: 20 }] }], ingredients: ['بصل'] })
        .expect(200);
    });

    const snapshot = async (): Promise<StoreSnapshot> => (await http().get(`/v1/admin/stores/${store}/snapshot`).set(admin).expect(200)).body;
    const preview = (snap: StoreSnapshot, as = admin) => http().post(`/v1/admin/stores/${store}/import/preview`).set(as).send({ snapshot: snap });
    const apply = (snap: StoreSnapshot, hash: string, as = admin) => http().post(`/v1/admin/stores/${store}/import`).set(as).send({ snapshot: snap, hash });
    const status = async (id = store): Promise<StoreImportStatus> => (await http().get(`/v1/admin/stores/${id}/import`).set(admin).expect(200)).body;
    /** The import's end: the save runs after the answer, so the dashboard asks until it is over. */
    const finished = async (id = store): Promise<StoreImportStatus> => {
      for (;;) {
        const s = await status(id);
        if (s.state === 'saved' || s.state === 'failed') return s;
        await new Promise((r) => setTimeout(r, 20));
      }
    };
    /** Previews and starts the file, then waits for its end. */
    const importFile = async (snap: StoreSnapshot): Promise<StoreImportStatus> => {
      const { body } = await preview(snap).expect(200);
      await apply(snap, body.hash).expect(202);
      return finished();
    };
    const catalogFiles = async () => (await readdir(path.resolve(UPLOADS_DIR, 'catalog')).catch(() => [] as string[])).length;
    const groupIds = async (product: number) => (await sql<{ id: number }[]>('SELECT id FROM product_option_groups WHERE product_id = ? ORDER BY id', [product])).map((r) => r.id);

    it('previews what the file changes, then applies it all in one go; unchanged choices keep their ids', async () => {
      const next = await snapshot();
      const keptGroups = await groupIds(kofta);
      next.store.minimumOrder = 80;
      next.store.zone = 'الزمالك';
      next.cuisines = ['مشويات'];
      next.categories.push({ key: 'حلو', parent: null, name: 'حلويات', image: null, sortOrder: 1, appPercent: 5 });
      next.categories.push({ key: 'شرقي', parent: 'حلو', name: 'شرقي', image: null, sortOrder: 0, appPercent: null });
      next.products[0]!.price = 75;
      next.products = next.products.filter((p) => p.name !== 'كولا');
      next.products.push({ ...next.products[0]!, key: null, name: 'بسبوسة', category: 'شرقي', price: 25, optionGroups: [], ingredients: ['سمنة'] });

      const { body } = await preview(next).expect(200);
      expect(body).toMatchObject({
        problems: [],
        diff: {
          store: ['الحد الأدنى للطلب (ج.م)', 'المنطقة'],
          cuisines: true,
          categories: { adds: ['حلويات', 'شرقي'], changes: [], deletes: [] },
          products: { adds: ['بسبوسة'], changes: ['كفتة'], deletes: ['كولا'] },
          adds: 3,
          changes: 4,
          deletes: 1,
        },
        hash: expect.any(String),
      });

      await apply(next, body.hash).expect(202);
      expect(await finished()).toMatchObject({ state: 'saved', diff: { adds: 3, changes: 4, deletes: 1 }, skipped: [] });
      const after = await snapshot();
      expect(after.store).toMatchObject({ minimumOrder: 80, zone: 'الزمالك' });
      expect(after.cuisines).toEqual(['مشويات']);
      expect(after.categories.map((c) => [c.name, c.parent === null ? null : after.categories.find((p) => p.key === c.parent)!.name])).toEqual([
        ['سندوتشات', null],
        ['حلويات', null],
        ['شرقي', 'حلويات'],
      ]);
      expect(after.products.map((p) => [p.name, p.price])).toEqual([
        ['كفتة', 75],
        ['بسبوسة', 25],
      ]);
      expect(after.products[1]!.ingredients).toEqual(['سمنة']);
      expect(await groupIds(kofta)).toEqual(keptGroups);
      expect(await sql('SELECT id FROM products WHERE id = ?', [cola])).toEqual([]);
      const log = (await http().get('/v1/admin/audit').set(admin).expect(200)).body.entries;
      expect(log[0]).toMatchObject({ action: 'store.import', target: { type: 'store', id: store }, details: { adds: 3, changes: 4, deletes: 1 } });
    });

    it('fills an empty new store from a file', async () => {
      const empty = await insertStore({ name: 'جديد' });
      await sql("UPDATE stores SET zone_id = (SELECT id FROM zones WHERE name = 'المعادي') WHERE id = ?", [empty]);
      const source = await snapshot();
      const fresh: StoreSnapshot = {
        ...source,
        store: { ...source.store, name: 'جديد' },
        categories: source.categories.map((c) => ({ ...c, key: `ق${c.key}`, parent: c.parent && `ق${c.parent}` })),
        products: source.products.map((p) => ({ ...p, key: null, category: `ق${p.category}` })),
      };
      const { body } = await http().post(`/v1/admin/stores/${empty}/import/preview`).set(admin).send({ snapshot: fresh }).expect(200);
      expect(body.diff).toMatchObject({ adds: 3, deletes: 0, problems: [] });
      await http().post(`/v1/admin/stores/${empty}/import`).set(admin).send({ snapshot: fresh, hash: body.hash }).expect(202);
      expect((await finished(empty)).state).toBe('saved');
      const filled: StoreSnapshot = (await http().get(`/v1/admin/stores/${empty}/snapshot`).set(admin).expect(200)).body;
      expect(filled.products.map((p) => p.name)).toEqual(['كفتة', 'كولا']);
      expect(filled.products[0]!.optionGroups).toEqual(source.products[0]!.optionGroups);
    });

    it('lists every problem by sheet and row, and saves nothing', async () => {
      const next = await snapshot();
      next.store.zone = 'مدينة مش موجودة';
      next.cuisines = ['سوشي'];
      next.products[1]!.category = 'x';
      next.products[0]!.key = '99999';
      const { body } = await preview(next).expect(200);
      expect(body.problems).toEqual([
        { sheet: 'المتجر', row: 18, message: 'المنطقة «مدينة مش موجودة» مش موجودة' },
        { sheet: 'المطابخ', row: null, message: 'نوع الأكل «سوشي» مش موجود في القائمة' },
        { sheet: 'المنتجات', row: 2, message: 'الرقم «99999» مش موجود في المتجر ده؛ للصف الجديد اكتب اسم مش رقم أو سيبه فاضي' },
        { sheet: 'المنتجات', row: 3, message: 'القسم «x» مش موجود في ورقة الأقسام' },
      ]);
      const res = await apply(next, body.hash ?? 'x').expect(422);
      expect(res.body.code).toBe('STORE_FILE_INVALID');
      expect((await snapshot()).products.map((p) => p.name)).toEqual(['كفتة', 'كولا']);
    });

    it('refuses a file previewed before the store changed', async () => {
      const next = await snapshot();
      next.products[0]!.price = 99;
      const { body } = await preview(next).expect(200);
      await sql('UPDATE products SET price = 71 WHERE id = ?', [kofta]);
      expect((await apply(next, body.hash).expect(409)).body.code).toBe('STORE_FILE_CHANGED');
      expect((await snapshot()).products[0]!.price).toBe(71);
    });

    it('downloads new image links through the upload pipeline, a link used twice once', async () => {
      const next = await snapshot();
      next.products[0]!.images = ['https://img.test/kofta.png'];
      next.products[1]!.images = ['https://img.test/kofta.png'];
      next.store.logo = 'https://img.test/logo.png';
      expect(await importFile(next)).toMatchObject({ state: 'saved', photosDone: 2, photosTotal: 2, skipped: [] });
      const after = await snapshot();
      expect(after.products[0]!.images).toEqual([expect.stringMatching(/^\/uploads\/catalog\/[\w-]+\.jpg$/)]);
      expect(after.store.logo).toMatch(/^\/uploads\/catalog\//);
      await http().get(after.products[0]!.images[0]!).expect(200);
      expect(imageLinks.asked).toHaveLength(2);
    });

    it('skips a dead link, lists every row it was on, and saves the rest; a row with no other photo keeps the one it had', async () => {
      await sql("UPDATE products SET image = '/uploads/old.jpg', images = '[\"/uploads/old.jpg\"]' WHERE id = ?", [cola]);
      const next = await snapshot();
      next.products[0]!.images = ['https://img.test/broken.png', 'https://img.test/kofta.png'];
      next.products[1]!.images = ['https://img.test/broken.png'];
      next.products.push({ ...next.products[1]!, key: null, name: 'بيبسي' });
      const end = await importFile(next);
      expect(end.state).toBe('saved');
      expect(end.skipped).toEqual([2, 3, 4].map((row) => ({ sheet: 'المنتجات', row, message: expect.stringContaining('https://img.test/broken.png') })));
      const after = await snapshot();
      expect(after.products.map((p) => p.images)).toEqual([[expect.stringMatching(/^\/uploads\/catalog\//)], ['/uploads/old.jpg'], []]);
    });

    it('asks once more for a link whose site did not answer', async () => {
      const next = await snapshot();
      next.products[0]!.images = ['https://img.test/flaky.png'];
      expect(await importFile(next)).toMatchObject({ state: 'saved', skipped: [] });
      expect(imageLinks.asked).toHaveLength(2);
    });

    it('saves nothing when most links are dead (the network is down, not the links)', async () => {
      const next = await snapshot();
      next.products = Array.from({ length: 30 }, (_, i) => ({ ...next.products[1]!, key: null, name: `منتج ${i}`, images: [`https://img.test/${i < 25 ? 'broken' : 'ok'}-${i}.png`] }));
      const files = await catalogFiles();
      const end = await importFile(next);
      expect(end).toMatchObject({ state: 'failed', code: 'STORE_FILE_INVALID' });
      expect(end.problems).toHaveLength(26);
      expect((await snapshot()).products.map((p) => p.name)).toEqual(['كفتة', 'كولا']);
      expect(await catalogFiles()).toBe(files);
    });

    it('answers at once and shows its progress; a second upload to the store waits its turn', async () => {
      let open = () => {};
      imageLinks.gate = new Promise((r) => (open = r));
      const next = await snapshot();
      next.products[0]!.images = ['https://img.test/a.png'];
      const { body } = await preview(next).expect(200);
      expect((await status(99_999)).state).toBe('none');
      expect((await apply(next, body.hash).expect(202)).body).toMatchObject({ state: 'photos', photosDone: 0, photosTotal: 1 });
      expect(await status()).toMatchObject({ state: 'photos', photosDone: 0, photosTotal: 1 });
      expect((await apply(next, body.hash).expect(409)).body.code).toBe('STORE_IMPORT_RUNNING');
      open();
      expect(await finished()).toMatchObject({ state: 'saved', photosDone: 1 });
    });

    it('a try that fails after the photos keeps them for the next one, and leaves none in the catalog', async () => {
      let open = () => {};
      imageLinks.gate = new Promise((r) => (open = r));
      const files = await catalogFiles();
      const next = await snapshot();
      next.products[0]!.images = ['https://img.test/keep-1.png', 'https://img.test/keep-2.png'];
      const { body } = await preview(next).expect(200);
      await apply(next, body.hash).expect(202);
      await sql('UPDATE products SET price = 16 WHERE id = ?', [cola]);
      open();
      expect(await finished()).toMatchObject({ state: 'failed', code: 'STORE_FILE_CHANGED' });
      expect(await catalogFiles()).toBe(files);

      expect(await importFile(next)).toMatchObject({ state: 'saved', photosDone: 2, photosTotal: 2 });
      expect(imageLinks.asked).toHaveLength(2);
      expect(await catalogFiles()).toBe(files + 2);
    });

    it('needs stores.import (and its keys); a malformed body is 400', async () => {
      const staff = await insertUser('admin', '01000000002', PASSWORD);
      await setPermissions(staff, ['stores.read', 'products.read', 'stores.export']);
      const as = await signIn('01000000002');
      await preview(await snapshot(), as).expect(403);
      await http().get(`/v1/admin/stores/${store}/import`).set(as).expect(403);
      await http().post(`/v1/admin/stores/${store}/import/preview`).set(admin).send({ snapshot: { store: 1 } }).expect(400);
    });

    /** The store with `count` new products, each about 1 KB as JSON, and the body's size in bytes. */
    const bigFile = async (count: number) => {
      const big = await snapshot();
      const base = big.products[0]!;
      big.products = Array.from({ length: count }, (_, i) => ({ ...base, key: null, name: `منتج ${i}`, description: 'وصف '.repeat(120) }));
      return { big, bytes: Buffer.byteLength(JSON.stringify({ snapshot: big })) };
    };

    it("takes a big market's whole file up to 20 MB (a real one was 7.7 MB)", async () => {
      const { big, bytes } = await bigFile(10_000);
      expect(bytes).toBeGreaterThan(8 * 1024 * 1024);
      expect(bytes).toBeLessThan(20 * 1024 * 1024);
      const { body } = await preview(big).expect(200);
      expect(body.diff.products.adds).toHaveLength(10_000);
    });

    it("previews a market's file of more than 5,000 products (the real one was refused as malformed)", async () => {
      const big = await snapshot();
      big.products = Array.from({ length: 6000 }, (_, i) => ({ ...big.products[0]!, key: null, name: `منتج ${i}`, description: null, optionGroups: [], ingredients: [] }));
      const { body } = await preview(big).expect(200);
      expect(body.problems).toEqual([]);
      expect(body.diff.products.adds).toHaveLength(6000);
    });

    it("fills a store without products from a market's own numbered file (1 to 8,200), whole", async () => {
      const source = await snapshot();
      const empty = await insertStore({ name: 'ماركت فاضي', vertical: 'market' });
      const own = (await http().get(`/v1/admin/stores/${empty}/snapshot`).set(admin).expect(200)).body as StoreSnapshot;
      const next: StoreSnapshot = {
        ...own,
        store: { ...source.store, name: 'ماركت' },
        categories: [1, 2].map((n) => ({ key: String(n), parent: null, name: `قسم ${n}`, image: null, sortOrder: n, appPercent: null })),
        products: Array.from({ length: 8200 }, (_, i) => ({ ...source.products[1]!, key: String(i + 1), name: `منتج ${i + 1}`, category: String((i % 2) + 1), sortOrder: i })),
      };
      const { body } = await http().post(`/v1/admin/stores/${empty}/import/preview`).set(admin).send({ snapshot: next }).expect(200);
      expect(body.problems).toEqual([]);
      await http().post(`/v1/admin/stores/${empty}/import`).set(admin).send({ snapshot: next, hash: body.hash }).expect(202);
      expect((await finished(empty)).state).toBe('saved');
      const rows = await sql<{ name: string; category: string }[]>('SELECT p.name, c.name category FROM products p JOIN store_categories c ON c.id = p.category_id WHERE p.store_id = ? ORDER BY p.sort_order', [empty]);
      expect(rows).toHaveLength(8200);
      expect(rows[0]).toMatchObject({ name: 'منتج 1', category: 'قسم 1' });
      expect(rows[8199]).toMatchObject({ name: 'منتج 8200', category: 'قسم 2' });
      expect((await snapshot()).products.map((p) => p.name)).toEqual(['كفتة', 'كولا']);
    }, 180_000);

    it('keeps every other route at 4 MB (413)', async () => {
      await http().post(`/v1/admin/stores/${store}/copy`).set(admin).send({ name: 'x'.repeat(5 * 1024 * 1024) }).expect(413);
    });

    it('refuses a file over 20 MB (413)', async () => {
      const { big, bytes } = await bigFile(25_000);
      expect(bytes).toBeGreaterThan(20 * 1024 * 1024);
      await preview(big).expect(413);
    });
  });
});
