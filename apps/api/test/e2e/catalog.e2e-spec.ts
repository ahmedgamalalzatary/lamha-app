import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { createTestApp } from '../utils/app.js';
import { insertCategory, insertProduct, insertStore } from '../utils/catalog.js';
import { insertUser, resetDb, sql } from '../utils/db.js';

const PASSWORD = 'secret123';

describe('/v1/catalog (e2e, what the apps read; contract §8.2–§8.4)', () => {
  let app: INestApplication<App>;
  const http = () => request(app.getHttpServer());
  let token: string;
  const get = (url: string) => http().get(url).set('Authorization', `Bearer ${token}`);

  beforeAll(async () => {
    app = await createTestApp();
  });
  beforeEach(async () => {
    await resetDb();
    await insertUser('customer', '01554459196', PASSWORD, 'a@b.co');
    token = (await http().post('/v1/auth/login').send({ phone: '01554459196', password: PASSWORD })).body.accessToken;
  });
  afterAll(async () => {
    await app.close();
  });

  it('a guest reads it without a token (L8 #17); a bad token is refused', async () => {
    await http().get('/v1/catalog/stores').expect(200);
    await http().get('/v1/catalog/stores').set('Authorization', 'Bearer nonsense').expect(401);
  });

  it('lists active stores only, by type and cuisine, with "جديد" (no rating yet) and open now', async () => {
    const shawarma = await insertStore({ name: 'شاورما' });
    const closed = await insertStore({ name: 'مغلق', closedNow: true });
    await insertStore({ name: 'مخفي', active: false });
    const pharmacy = await insertStore({ name: 'صيدلية', vertical: 'pharmacy', layout: 'grid' });
    const [cuisine] = [(await sql<{ insertId: number }>("INSERT INTO cuisines (name) VALUES ('شاورما')")).insertId];
    await sql('INSERT INTO store_cuisines (store_id, cuisine_id) VALUES (?, ?)', [shawarma, cuisine]);

    const restaurants = await get('/v1/catalog/stores?vertical=restaurant').expect(200);
    expect(restaurants.body.map((s: { id: number; isOpen: boolean }) => [s.id, s.isOpen])).toEqual([
      [shawarma, true],
      [closed, false],
    ]);
    expect(restaurants.body[0]).toMatchObject({ rating: null, ratingCount: 0, cuisineIds: [cuisine], deliveryFee: 20 });
    expect(restaurants.body[0]).not.toHaveProperty('partners');

    const byCuisine = await get(`/v1/catalog/stores?cuisineId=${cuisine}`).expect(200);
    expect(byCuisine.body.map((s: { id: number }) => s.id)).toEqual([shawarma]);
    const pharmacies = await get('/v1/catalog/stores?vertical=pharmacy').expect(200);
    expect(pharmacies.body.map((s: { id: number }) => s.id)).toEqual([pharmacy]);
  });

  it('a store closed by its hours says when it opens ("يفتح الساعة", capture 2026-11-26); one closed by its switch does not', async () => {
    // Opens two hours from now in Cairo, for one minute, so it is closed whenever the test runs.
    const [h, m] = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .format(new Date()).split(':').map(Number) as [number, number];
    // Count in minutes of the day, so 23:59 + 1 minute is 00:00, not 23:00 (which read as open all day).
    const at = (minutes: number) => {
      const t = minutes % (24 * 60);
      return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
    };
    const opensAt = at(h * 60 + m + 120);
    const closesAt = at(h * 60 + m + 121);
    const later = await insertStore({ name: 'لاحقاً', opensAt, closesAt });
    const switched = await insertStore({ name: 'مقفول', closedNow: true });
    const open = await insertStore({ name: 'مفتوح' });

    const stores = (await get('/v1/catalog/stores?vertical=restaurant').expect(200)).body as { id: number; opensAt: string | null }[];
    const opensOf = (id: number) => stores.find((s) => s.id === id)?.opensAt;
    expect(opensOf(later)).toBe(opensAt);
    expect(opensOf(switched)).toBeNull();
    expect(opensOf(open)).toBeNull();
    expect((await get(`/v1/catalog/stores/${later}`).expect(200)).body.opensAt).toBe(opensAt);
  });

  it('searches a list by name, sorts it and keeps fast or pickup stores (§8.3)', async () => {
    const shawarma = await insertStore({ name: 'شاورما الساقية', deliveryMinutes: 45 });
    const fast = await insertStore({ name: 'بيتزا سريعة', deliveryMinutes: 20, pickupAllowed: true });
    const pizza = await insertStore({ name: 'Pizza Hut', deliveryMinutes: 40 });
    const list = async (query: string) => (await get(`/v1/catalog/stores?vertical=restaurant&${query}`).expect(200)).body.map((s: { id: number }) => s.id);

    expect(await list('q=%D8%A8%D9%8A%D8%AA%D8%B2%D8%A7')).toEqual([fast]); // بيتزا
    expect(await list('q=pizza')).toEqual([pizza]); // case does not matter
    expect(await list('q=%25')).toEqual([]); // "%" is a character, not a wildcard
    expect(await list('sort=newest')).toEqual([pizza, fast, shawarma]);
    expect(await list('fast=true')).toEqual([fast]);
    expect(await list('pickup=true')).toEqual([fast]);
    expect(await list('minRating=4')).toEqual([]); // new stores have no rating yet
    for (const bad of ['sort=cheapest', 'minRating=2', 'fast=yes']) await get(`/v1/catalog/stores?${bad}`).expect(400);
  });

  it('searches stores and products: each store with its matching products, by tab (§8.13)', async () => {
    const crinkle = await insertStore({ name: 'Crinkle' });
    const pizzaPlace = await insertStore({ name: 'بيتزا كينج' });
    const market = await insertStore({ name: 'ماركت', vertical: 'market', layout: 'grid' });
    const hidden = await insertStore({ name: 'بيتزا مخفي', active: false });
    const crinkleCat = await insertCategory(crinkle);
    await insertProduct(crinkle, crinkleCat, 'مايو بيتزا فرايز', 110);
    await insertProduct(crinkle, crinkleCat, 'برجر', 90);
    await insertProduct(crinkle, crinkleCat, 'بيتزا قديمة', 50, false);
    const marketCat = await insertCategory(market);
    await insertProduct(market, marketCat, 'صوص بيتزا', 30);
    await insertProduct(hidden, await insertCategory(hidden), 'بيتزا', 10);
    const search = (query: string) => get(`/v1/catalog/search?q=${encodeURIComponent('بيتزا')}${query}`).expect(200);

    const all = (await search('')).body as { store: { id: number }; products: { name: string }[] }[];
    expect(all.map((r) => [r.store.id, r.products.map((p) => p.name)])).toEqual([
      [crinkle, ['مايو بيتزا فرايز']],
      [pizzaPlace, []],
      [market, ['صوص بيتزا']],
    ]);
    expect((await search('&scope=restaurants')).body.map((r: { store: { id: number } }) => r.store.id)).toEqual([crinkle, pizzaPlace]);
    expect((await search('&scope=others')).body.map((r: { store: { id: number } }) => r.store.id)).toEqual([market]);

    const suggestions = await get(`/v1/catalog/search/suggestions?q=${encodeURIComponent('بيتزا')}&scope=all`).expect(200);
    expect(suggestions.body).toEqual([
      { name: 'مايو بيتزا فرايز', vertical: 'restaurant' },
      { name: 'صوص بيتزا', vertical: 'market' },
    ]);
    await get('/v1/catalog/search?q=%20').expect(400);
  });

  it('finds every store with a matching product, even past the first 200 matching products', async () => {
    const big = await insertStore({ name: 'هايبر' });
    const bigCat = await insertCategory(big);
    const values = Array.from({ length: 205 }, (_, i) => `(${big}, ${bigCat}, 'شاي ${i}', 10)`).join(', ');
    await sql(`INSERT INTO products (store_id, category_id, name, price) VALUES ${values}`);
    const small = await insertStore({ name: 'كافيه' });
    await insertProduct(small, await insertCategory(small), 'شاي بلبن', 15);
    const res = await get(`/v1/catalog/search?q=${encodeURIComponent('شاي')}`).expect(200);
    expect(res.body.map((r: { store: { id: number } }) => r.store.id)).toEqual([big, small]);
  });

  it('opens a store page with its categories in order; switched-off products come marked, as Tawsilty greys them ("غير متوفر")', async () => {
    const store = await insertStore();
    const meals = await insertCategory(store, 'وجبات', 1);
    const sandwiches = await insertCategory(store, 'سندوتشات', 0);
    const breakfast = await insertCategory(store, 'فطار', 3);
    await insertCategory(store, 'فاضي', 2);
    await insertProduct(store, sandwiches, 'شاورما فراخ', 85);
    await insertProduct(store, meals, 'وجبة عربي', 175);
    await insertProduct(store, meals, 'غير متوفر', 10, false);
    await insertProduct(store, breakfast, 'فطار فلاحي', 110, false);

    const res = await get(`/v1/catalog/stores/${store}`).expect(200);
    type Row = { name: string; products: { name: string; active: boolean }[] };
    expect(res.body.categories.map((c: Row) => [c.name, c.products.map((p) => [p.name, p.active])])).toEqual([
      ['سندوتشات', [['شاورما فراخ', true]]],
      ['وجبات', [['وجبة عربي', true], ['غير متوفر', false]]],
      // A category with only switched-off products still shows them.
      ['فطار', [['فطار فلاحي', false]]],
    ]);
    expect(res.body.categories[1].productCount).toBe(2);
  });

  it('does not open a hidden store', async () => {
    const hidden = await insertStore({ active: false });
    await get(`/v1/catalog/stores/${hidden}`).expect(404);
    await get('/v1/catalog/stores/9999').expect(404);
  });

  it('gives the home screen: tiles by row and order, leaving out tiles of hidden stores (§8.2)', async () => {
    const hidden = await insertStore({ active: false });
    const shown = await insertStore({ name: 'Maky' });
    await sql(
      `INSERT INTO home_tiles (label, tile_row, sort_order, target_vertical, target_store_id) VALUES
       ('صيدليات', 'scroll', 1, 'pharmacy', NULL), ('Maky', 'scroll', 0, NULL, ?), ('مخفي', 'scroll', 2, NULL, ?), ('المطاعم', 'fixed', 0, 'restaurant', NULL)`,
      [shown, hidden],
    );
    const res = await get('/v1/catalog/home').expect(200);
    expect(res.body.tiles.map((t: { label: string; row: string }) => [t.row, t.label])).toEqual([
      ['fixed', 'المطاعم'],
      ['scroll', 'Maky'],
      ['scroll', 'صيدليات'],
    ]);
    expect(res.body.tiles[1]).toMatchObject({ targetStoreId: shown, targetVertical: null });
  });

  it("lists the week's most searched words that found something, most first (L1 #4)", async () => {
    const store = await insertStore({ name: 'شاورما الساقية' });
    const cat = await insertCategory(store);
    await insertProduct(store, cat, 'شاورما فراخ', 85);
    await insertProduct(store, cat, 'كنافة', 40);
    const search = (q: string, scope = '') => get(`/v1/catalog/search?q=${encodeURIComponent(q)}${scope}`).expect(200);
    await search('شاورما');
    await search('  شاورما ');
    await search('كنافة');
    await search('شاورما', '&scope=restaurants'); // a tab switch is not a new search
    await search('بيتزا'); // found nothing
    await sql("INSERT INTO search_logs (term, created_at) VALUES ('قديمة', NOW() - INTERVAL 8 DAY)");
    const res = await get('/v1/catalog/search/trending').expect(200);
    expect(res.body).toEqual(['شاورما', 'كنافة']);
    // Nothing about who searched is kept.
    expect(Object.keys((await sql<Record<string, unknown>[]>('SELECT * FROM search_logs LIMIT 1'))[0]!).sort()).toEqual(['created_at', 'id', 'term']);
  });

  it('gives the coloured store sections in order, each with its visible stores in order; empty ones are left out (L1 #2)', async () => {
    const [x, y, hidden] = [await insertStore({ name: 'شاورما الساقية' }), await insertStore({ name: 'كشري الحادقة' }), await insertStore({ active: false })];
    await sql(
      `INSERT INTO home_sections (id, title, image, background, ink, sort_order) VALUES
       (1, 'الجديد', NULL, '#4E9A82', '#FFFFFF', 1), (2, 'الأكثر طلباً', '/uploads/sections/hot.webp', '#E8A33D', '#3A1E00', 0), (3, 'فاضي', NULL, '#000000', '#FFFFFF', 2)`,
    );
    await sql('INSERT INTO home_section_stores (section_id, store_id, sort_order) VALUES (1, ?, 0), (2, ?, 1), (2, ?, 0), (3, ?, 0)', [x, x, y, hidden]);
    const res = await get('/v1/catalog/home').expect(200);
    expect(res.body.sections.map((s: { title: string; stores: { name: string }[] }) => [s.title, s.stores.map((st) => st.name)])).toEqual([
      ['الأكثر طلباً', ['كشري الحادقة', 'شاورما الساقية']],
      ['الجديد', ['شاورما الساقية']],
    ]);
    expect(res.body.sections[0]).toMatchObject({ image: '/uploads/sections/hot.webp', background: '#E8A33D', ink: '#3A1E00' });
    expect(res.body.sections[0].stores[0]).toHaveProperty('rating');
  });

  it("a section shows only the stores that deliver to the customer's zone; with no zone known, all of them", async () => {
    const fayoum = (await sql<{ insertId: number }>("INSERT INTO zones (name, polygon) VALUES ('الفيوم', '[]')")).insertId;
    const giza = (await sql<{ insertId: number }>("INSERT INTO zones (name, polygon) VALUES ('الجيزة', '[]')")).insertId;
    const [inFayoum, inGiza] = [await insertStore({ name: 'شاورما الساقية' }), await insertStore({ name: 'كشري الحادقة' })];
    await sql('UPDATE stores SET zone_id = ? WHERE id = ?', [fayoum, inFayoum]);
    await sql('UPDATE stores SET zone_id = ? WHERE id = ?', [giza, inGiza]);
    await sql("INSERT INTO home_sections (id, title, background, ink, sort_order) VALUES (1, 'الأكثر طلباً', '#E8A33D', '#262626', 0), (2, 'الجيزة بس', '#4E9A82', '#FFFFFF', 1)");
    await sql('INSERT INTO home_section_stores (section_id, store_id, sort_order) VALUES (1, ?, 0), (1, ?, 1), (2, ?, 0)', [inFayoum, inGiza, inGiza]);
    const sections = async (url: string) =>
      ((await get(url).expect(200)).body.sections as { title: string; stores: { name: string }[] }[]).map((s) => [s.title, s.stores.map((st) => st.name)]);

    // A section left with no store in this zone is left out, and so is its block.
    expect(await sections(`/v1/catalog/home?zoneId=${fayoum}`)).toEqual([['الأكثر طلباً', ['شاورما الساقية']]]);
    expect((await get(`/v1/catalog/home?zoneId=${fayoum}`)).body.layout).not.toContainEqual({ kind: 'section', id: 2 });
    expect(await sections('/v1/catalog/home')).toEqual([
      ['الأكثر طلباً', ['شاورما الساقية', 'كشري الحادقة']],
      ['الجيزة بس', ['كشري الحادقة']],
    ]);
  });

  it('gives the home blocks in the app\'s first order, leaving out empty ones (H2)', async () => {
    const res = await get('/v1/catalog/home').expect(200);
    // No tiles, banners or sections yet.
    expect(res.body.layout).toEqual([
      { kind: 'points', id: null },
      { kind: 'invite', id: null },
      { kind: 'offers', id: null },
    ]);
  });

  it("gives the home blocks in the admin's order, only the shown ones with something in them (H2)", async () => {
    const store = await insertStore({ name: 'توصيلة ماركت' });
    const hidden = await insertStore({ active: false });
    await insertProduct(store, await insertCategory(store));
    await sql("INSERT INTO home_tiles (label, tile_row, sort_order, target_vertical) VALUES ('المطاعم', 'fixed', 0, 'restaurant')");
    await sql(
      "INSERT INTO home_sections (id, title, background, ink, sort_order) VALUES (1, 'الأكثر طلباً', '#E8A33D', '#262626', 0), (2, 'الجديد', '#4E9A82', '#FFFFFF', 1), (3, 'فاضي', '#000000', '#FFFFFF', 2)",
    );
    await sql('INSERT INTO home_section_stores (section_id, store_id, sort_order) VALUES (1, ?, 0), (2, ?, 0), (3, ?, 0)', [store, store, hidden]);
    await sql(
      "INSERT INTO banners (id, image, place, store_id, opens, active) VALUES (5, '/uploads/a.jpg', 'rail', ?, 'products', true), (6, '/uploads/b.jpg', 'rail', ?, 'products', false), (7, '/uploads/c.jpg', 'carousel', ?, 'store', true)",
      [store, store, store],
    );
    await sql(
      `INSERT INTO home_layout (block_key, sort_order, visible) VALUES
       ('section:2', 0, true), ('rail:5', 1, true), ('tiles', 2, true), ('section:1', 3, false), ('carousel', 4, true),
       ('points', 5, false), ('invite', 6, true), ('offers', 7, true), ('rail:6', 8, true), ('section:3', 9, true), ('section:99', 10, true)`,
    );
    const res = await get('/v1/catalog/home').expect(200);
    // Hidden: section 1 and points. Empty: section 3 (its store is hidden), rail 6 (its banner is off). Gone: section 99.
    // Not saved yet, so still off (H5): the stores list and the cart bar.
    expect(res.body.layout).toEqual([
      { kind: 'section', id: 2 },
      { kind: 'rail', id: 5 },
      { kind: 'tiles', id: null },
      { kind: 'carousel', id: null },
      { kind: 'invite', id: null },
      { kind: 'offers', id: null },
    ]);
  });

  it("shows a block limited to some zones only in those zones; with no zone known, only every-zone blocks (H6)", async () => {
    const fayoum = (await sql<{ insertId: number }>("INSERT INTO zones (name, polygon) VALUES ('الفيوم', '[]')")).insertId;
    const giza = (await sql<{ insertId: number }>("INSERT INTO zones (name, polygon) VALUES ('الجيزة', '[]')")).insertId;
    await sql('INSERT INTO home_layout (block_key, sort_order, visible, zone_ids) VALUES (?, 0, true, ?), (?, 1, true, NULL)', ['offers', JSON.stringify([fayoum]), 'invite']);
    const kinds = async (url: string) => ((await get(url).expect(200)).body.layout as { kind: string }[]).map((b) => b.kind);
    expect(await kinds(`/v1/catalog/home?zoneId=${fayoum}`)).toEqual(['offers', 'invite', 'points']);
    expect(await kinds(`/v1/catalog/home?zoneId=${giza}`)).toEqual(['invite', 'points']);
    expect(await kinds('/v1/catalog/home')).toEqual(['invite', 'points']);
  });

  it('gives the stores list and the cart bar once the admin switches them on (H5)', async () => {
    await sql("INSERT INTO home_layout (block_key, sort_order, visible) VALUES ('cartbar', 0, true), ('stores', 1, true)");
    const res = await get('/v1/catalog/home').expect(200);
    expect(res.body.layout.slice(0, 2)).toEqual([
      { kind: 'cartbar', id: null },
      { kind: 'stores', id: null },
    ]);
  });

  it("gives the invite card's rewards with the home screen (§8.2: 300 for you, 25 for your friend)", async () => {
    const res = await get('/v1/catalog/home').expect(200);
    expect(res.body.invite).toMatchObject({ reward: 300, friendReward: 25 });
  });

  it('gives the cuisines in order', async () => {
    await sql("INSERT INTO cuisines (name, sort_order) VALUES ('باستا', 1), ('بروست', 0)");
    const res = await get('/v1/catalog/cuisines').expect(200);
    expect(res.body.map((c: { name: string }) => c.name)).toEqual(['بروست', 'باستا']);
  });
});
