import type { INestApplication } from '@nestjs/common';
import { cairoDay } from '@tawsela/shared';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { createTestApp } from '../utils/app.js';
import { insertCategory, insertProduct, insertStore } from '../utils/catalog.js';
import { insertUser, resetDb, setPermissions, sql } from '../utils/db.js';

const PASSWORD = 'secret123';
const IMAGE = '/uploads/catalog/popup.jpg';
const day = (offset: number) => cairoDay(new Date(Date.now() + offset * 86_400_000));

/** الإعلانات المنبثقة [Owner, 2026-12-20]. */
describe('الإعلانات المنبثقة (e2e)', () => {
  let app: INestApplication<App>;
  let admin: { Authorization: string };
  let store: number;
  let product: number;
  const http = () => request(app.getHttpServer());
  const signIn = async (phone: string) => ({
    Authorization: `Bearer ${(await http().post('/v1/auth/login').send({ phone, password: PASSWORD }).expect(201)).body.accessToken}`,
  });
  const base = { title: 'عرض', image: IMAGE, target: 'none', frequency: 'daily', active: true, zoneIds: [] as number[] };
  const create = async (body: object) => (await http().post('/v1/admin/popups').set(admin).send({ ...base, ...body }).expect(201)).body as { id: number };

  beforeAll(async () => {
    app = await createTestApp();
  });
  beforeEach(async () => {
    await resetDb();
    await insertUser('admin', '01000000001', PASSWORD);
    admin = await signIn('01000000001');
    store = await insertStore({ name: 'النخيل' });
    product = await insertProduct(store, await insertCategory(store), 'بليلة مكسرات');
  });
  afterAll(async () => {
    await app.close();
  });

  it('the admin adds, lists, changes and deletes pop-ups, each written to the audit log', async () => {
    const made = (
      await http()
        .post('/v1/admin/popups')
        .set(admin)
        .send({ ...base, title: 'النخيل × وصّل', target: 'store', storeId: store, productId: product, url: 'https://x.y', startsOn: '2026-12-20', endsOn: '2026-12-22', dailyFrom: '17:00', dailyTo: '03:00' })
        .expect(201)
    ).body;
    // A store pop-up keeps no product or link.
    expect(made).toMatchObject({ title: 'النخيل × وصّل', target: 'store', storeId: store, storeName: 'النخيل', productId: null, url: null, dailyFrom: '17:00', dailyTo: '03:00', startsOn: '2026-12-20' });

    const changed = (await http().patch(`/v1/admin/popups/${made.id}`).set(admin).send({ target: 'product', productId: product, frequency: 'once' }).expect(200)).body;
    expect(changed).toMatchObject({ target: 'product', productId: product, productName: 'بليلة مكسرات', storeId: null, frequency: 'once', title: 'النخيل × وصّل', dailyFrom: '17:00' });

    const list = (await http().get('/v1/admin/popups').set(admin).expect(200)).body;
    expect(list.map((p: { id: number }) => p.id)).toEqual([made.id]);

    await http().delete(`/v1/admin/popups/${made.id}`).set(admin).expect(204);
    expect((await http().get('/v1/admin/popups').set(admin).expect(200)).body).toEqual([]);
    const audit = await sql<{ action: string }[]>("SELECT action FROM audit_log WHERE target_type = 'popup' ORDER BY id");
    expect(audit.map((a) => a.action)).toEqual(['popup.create', 'popup.update', 'popup.delete']);
  });

  it('refuses a pop-up whose parts do not fit, or whose store is not there', async () => {
    const bad = async (body: object, code: string) => expect((await http().post('/v1/admin/popups').set(admin).send({ ...base, ...body }).expect(400)).body.code).toBe(code);
    await bad({ target: 'store' }, 'POPUP_INVALID');
    await bad({ target: 'link', url: 'http://plain.example' }, 'POPUP_INVALID');
    await bad({ startsOn: '2026-12-22', endsOn: '2026-12-20' }, 'POPUP_INVALID');
    await bad({ dailyFrom: '17:00' }, 'POPUP_INVALID');
    await bad({ target: 'store', storeId: 99999 }, 'POPUP_TARGET');
    await bad({ target: 'product', productId: 99999 }, 'POPUP_TARGET');
    await http().post('/v1/admin/popups').set(admin).send({ ...base, image: 'https://evil.example/x.jpg' }).expect(400);
  });

  it('lets only admins with the home screen permissions see or change them', async () => {
    const other = await insertUser('admin', '01100000001', PASSWORD);
    await setPermissions(other, ['home.read']);
    const reader = await signIn('01100000001');
    await http().get('/v1/admin/popups').set(reader).expect(200);
    await http().post('/v1/admin/popups').set(reader).send(base).expect(403);
    await setPermissions(other, []);
    await http().get('/v1/admin/popups').set(reader).expect(403);
  });

  it("gives the app the pop-ups running now for the customer's zone, newest first, with a product's store", async () => {
    const giza = (await sql<{ insertId: number }>("INSERT INTO zones (name, polygon) VALUES ('الجيزة', '[]')")).insertId;
    const fayoum = (await sql<{ insertId: number }>("INSERT INTO zones (name, polygon) VALUES ('الفيوم', '[]')")).insertId;
    const everywhere = await create({ title: 'everywhere', target: 'link', url: 'https://wassal.team/offer', frequency: 'every_open' });
    await create({ title: 'off', active: false });
    await create({ title: 'ended', endsOn: day(-1) });
    await create({ title: 'later', startsOn: day(1) });
    const gizaOnly = await create({ title: 'giza', target: 'product', productId: product, startsOn: day(0), endsOn: day(0), zoneIds: [giza] });
    const hidden = await insertStore({ name: 'مقفول', active: false });
    await create({ title: 'hidden store', target: 'store', storeId: hidden });

    const forZone = async (q: string) => (await http().get(`/v1/catalog/popups${q}`).expect(200)).body as { id: number }[];
    expect(await forZone(`?zoneId=${giza}`)).toEqual([
      { id: gizaOnly.id, image: IMAGE, target: 'product', storeId: store, productId: product, url: null, frequency: 'daily' },
      { id: everywhere.id, image: IMAGE, target: 'link', storeId: null, productId: null, url: 'https://wassal.team/offer', frequency: 'every_open' },
    ]);
    expect((await forZone(`?zoneId=${fayoum}`)).map((p) => p.id)).toEqual([everywhere.id]);
    // No address or zone picked yet: only the pop-ups for every zone.
    expect((await forZone('')).map((p) => p.id)).toEqual([everywhere.id]);
  });
});
