import type { INestApplication } from '@nestjs/common';
import { SIGNED_FILE_PATTERN } from '@tawsela/shared';
import type { ResultSetHeader } from 'mysql2/promise';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { SupportService } from '../../src/modules/support/support.service.js';
import { createTestApp } from '../utils/app.js';
import { insertCategory, insertProduct, insertStore } from '../utils/catalog.js';
import { insertUser, resetDb, sql } from '../utils/db.js';

const PASSWORD = 'secret123';
type Auth = { Authorization: string };

describe('ratings, complaints, suggestions and contact numbers (e2e, contract §8.8, §8.14)', () => {
  let app: INestApplication<App>;
  const http = () => request(app.getHttpServer());
  let admin: Auth;
  let customer: Auth;
  let other: Auth;
  let customerId: number;
  let store: number;
  let product: number;

  const signIn = async (phone: string) => ({
    Authorization: `Bearer ${(await http().post('/v1/auth/login').send({ phone, password: PASSWORD }).expect(201)).body.accessToken}`,
  });

  /** An order straight in the table, at the status the test needs. */
  async function insertOrder(status: string, ownerId = customerId, createdAt = new Date()): Promise<number> {
    const res = await sql<ResultSetHeader>(
      `INSERT INTO orders (customer_id, store_id, request_id, status, mode, note, items_total, delivery_fee, total, payout_option, app_percent, app_share, store_gets, store_from_driver, created_at)
       VALUES (?, ?, UUID(), ?, 'delivery', '', 170, 30, 200, 'app_share', 10, 17, 153, 153, ?)`,
      [ownerId, store, status, createdAt],
    );
    await sql("INSERT INTO order_lines (order_id, product_id, name, options, removed_ingredients, unit_price, quantity) VALUES (?, ?, 'شاورما فراخ', '[]', '[]', 85, 2)", [
      res.insertId,
      product,
    ]);
    return res.insertId;
  }

  const rate = (id: number, body: object, as = customer) => http().post(`/v1/me/orders/${id}/rating`).set(as).send(body);
  const prompt = async (as = customer) => (await http().get('/v1/me/rate-prompt').set(as).expect(200)).body.order;

  beforeAll(async () => {
    app = await createTestApp();
  });
  beforeEach(async () => {
    await resetDb();
    await insertUser('admin', '01000000001', PASSWORD);
    customerId = await insertUser('customer', '01554459196', PASSWORD);
    await insertUser('customer', '01100000001', PASSWORD);
    admin = await signIn('01000000001');
    customer = await signIn('01554459196');
    other = await signIn('01100000001');
    store = await insertStore({ name: 'بطاطس & دوريتوس' });
    product = await insertProduct(store, await insertCategory(store), 'شاورما فراخ', 85);
  });
  afterAll(async () => {
    await app.close();
  });

  it('rates a delivered order once: stars, chips that fit the stars and an optional text', async () => {
    const id = await insertOrder('delivered');
    await rate(id, { stars: 2, tags: [], text: '' }).expect(400);
    await rate(id, { stars: 5, tags: ['wrong_order'], text: '' }).expect(400);
    await rate(id, { stars: 6, tags: [], text: '' }).expect(400);
    await rate(id, { stars: 1, tags: ['missing_item', 'not_hot'], text: 'ناقص البطاطس' }, other).expect(404);
    await rate(id, { stars: 1, tags: ['missing_item', 'not_hot'], text: 'ناقص البطاطس' }).expect(201);
    await rate(id, { stars: 5, tags: [], text: '' })
      .expect(409)
      .expect(({ body }) => expect(body.code).toBe('ALREADY_RATED'));
    expect((await http().get(`/v1/me/orders/${id}`).set(customer).expect(200)).body.rating).toEqual({ stars: 1 });

    const running = await insertOrder('preparing');
    await rate(running, { stars: 5, tags: [], text: '' })
      .expect(409)
      .expect(({ body }) => expect(body.code).toBe('ORDER_STATUS'));
    expect((await http().get(`/v1/me/orders/${running}`).set(customer).expect(200)).body.rating).toBeNull();
  });

  it('the store\'s stars become the average of its ratings, shown in the lists instead of "جديد"', async () => {
    const store1 = async () => (await http().get(`/v1/catalog/stores/${store}`).set(customer).expect(200)).body;
    expect(await store1()).toMatchObject({ rating: null, ratingCount: 0 });
    await rate(await insertOrder('delivered'), { stars: 5, tags: ['great_taste'], text: '' }).expect(201);
    await rate(await insertOrder('delivered'), { stars: 4, tags: [], text: '' }).expect(201);
    await rate(await insertOrder('delivered'), { stars: 2, tags: ['bad_taste'], text: '' }).expect(201);
    expect(await store1()).toMatchObject({ rating: 3.67, ratingCount: 3 });
  });

  it('lists the store\'s reviews with words, newest first: first name, stars, text, date and the store\'s reply (L2 #5)', async () => {
    const reviews = (q = '') => http().get(`/v1/catalog/stores/${store}/reviews${q}`).set(customer);
    expect((await reviews().expect(200)).body).toEqual({ bars: [0, 0, 0, 0, 0], reviews: [], next: null });
    await sql("UPDATE users SET first_name = 'منى', last_name = 'سعيد' WHERE id = ?", [customerId]);
    await rate(await insertOrder('delivered'), { stars: 5, tags: [], text: '  أحلى شاورما ' }).expect(201);
    await rate(await insertOrder('delivered'), { stars: 4, tags: [], text: '' }).expect(201);
    await rate(await insertOrder('delivered'), { stars: 2, tags: ['not_hot'], text: 'وصلت باردة' }).expect(201);
    await sql("UPDATE ratings SET reply = 'آسفين، هنعوضك المرة الجاية' WHERE text = 'وصلت باردة'");
    const { body } = await reviews().expect(200);
    expect(body.bars).toEqual([1, 1, 0, 1, 0]);
    expect(body.reviews).toMatchObject([
      { name: 'منى', stars: 2, text: 'وصلت باردة', reply: 'آسفين، هنعوضك المرة الجاية' },
      { name: 'منى', stars: 5, text: 'أحلى شاورما', reply: null },
    ]);
    expect(body.reviews[0].createdAt).toEqual(expect.any(String));
    expect(body.reviews[0]).not.toHaveProperty('phone');
    expect(body.next).toBeNull();
    await http().get('/v1/catalog/stores/999999/reviews').set(customer).expect(404);
    await sql('UPDATE stores SET active = 0 WHERE id = ?', [store]);
    await reviews().expect(404);
  });

  it('a customer reports a review; the admin sees the reports and hides it from the store page, logged (store review S4, Apple 1.2)', async () => {
    const reviews = async () => (await http().get(`/v1/catalog/stores/${store}/reviews`).set(customer).expect(200)).body;
    await rate(await insertOrder('delivered'), { stars: 1, tags: ['bad_taste'], text: 'كلام مسيء' }).expect(201);
    const [review] = (await reviews()).reviews;
    const report = (body: object, as: Auth | null = other) => {
      const req = http().post(`/v1/catalog/reviews/${review.id}/report`);
      return (as ? req.set(as) : req).send(body);
    };
    await report({ reason: 'nonsense' }).expect(400);
    await report({ reason: 'abusive' }, null).expect(401);
    await report({ reason: 'abusive' }, admin).expect(403);
    await http().post('/v1/catalog/reviews/999999/report').set(other).send({ reason: 'abusive' }).expect(404);
    await report({ reason: 'abusive' }).expect(204);
    // Once per customer: a second report changes the reason, it does not count twice.
    await report({ reason: 'personal' }).expect(204);
    await report({ reason: 'spam' }, customer).expect(204);

    const ratings = async (q = '') => (await http().get(`/v1/admin/ratings${q}`).set(admin).expect(200)).body;
    const [listed] = await ratings();
    expect(listed).toMatchObject({ id: review.id, hidden: false, reports: { count: 2, reasons: ['spam', 'personal'] } });
    await rate(await insertOrder('delivered'), { stars: 5, tags: [], text: 'ممتاز' }).expect(201);
    expect((await ratings('?reported=true')).map((r: { id: number }) => r.id)).toEqual([review.id]);

    const hide = (hidden: unknown, as = admin) => http().patch(`/v1/admin/ratings/${review.id}`).set(as).send({ hidden });
    await hide(true, customer).expect(403);
    await hide('yes').expect(400);
    expect((await hide(true).expect(200)).body).toMatchObject({ id: review.id, hidden: true });
    // Hidden: off the store page; its stars still count, they are not anyone's words.
    const page = await reviews();
    expect(page.reviews.map((r: { id: number }) => r.id)).not.toContain(review.id);
    expect(page.bars).toEqual([1, 0, 0, 0, 1]);
    await report({ reason: 'abusive' }).expect(404);
    const log = (await http().get('/v1/admin/audit').set(admin).expect(200)).body.entries;
    expect(log[0]).toMatchObject({ action: 'rating.hide', target: { type: 'rating', id: review.id } });

    expect((await hide(false).expect(200)).body.hidden).toBe(false);
    expect((await reviews()).reviews.map((r: { id: number }) => r.id)).toContain(review.id);
    expect((await http().get('/v1/admin/audit').set(admin).expect(200)).body.entries[0]).toMatchObject({ action: 'rating.show' });
    await http().patch('/v1/admin/ratings/999999').set(admin).send({ hidden: true }).expect(404);
    // Its words blanked (the author deleted the account): not shown, so not reported either.
    await sql("UPDATE ratings SET text = '' WHERE id = ?", [review.id]);
    await report({ reason: 'abusive' }).expect(404);
  });

  it('the admin replies under a review ("رد وصّل"): everyone sees it on the store page; changed or removed, logged', async () => {
    await rate(await insertOrder('delivered'), { stars: 2, tags: ['not_hot'], text: 'وصلت باردة' }).expect(201);
    const [{ id }] = (await http().get('/v1/admin/ratings').set(admin).expect(200)).body;
    const reply = (body: object, as = admin) => http().put(`/v1/admin/ratings/${id}/reply`).set(as).send(body);
    const shown = async () => (await http().get(`/v1/catalog/stores/${store}/reviews`).expect(200)).body.reviews[0];

    await reply({ reply: 'آسفين' }, customer).expect(403);
    await reply({ reply: 'ش' }).expect(400);
    await reply({ reply: 'يلعن أبوك' })
      .expect(422)
      .expect(({ body }) => expect(body.code).toBe('TEXT_NOT_ALLOWED'));
    await http().put('/v1/admin/ratings/999999/reply').set(admin).send({ reply: 'آسفين' }).expect(404);
    expect((await reply({ reply: '  آسفين، هنعوضك  ' }).expect(200)).body).toMatchObject({ id, reply: 'آسفين، هنعوضك' });
    expect(await shown()).toMatchObject({ id, reply: 'آسفين، هنعوضك' });
    // Changed: the new words replace the old.
    await reply({ reply: 'كلمنا على الدعم' }).expect(200);
    expect(await shown()).toMatchObject({ reply: 'كلمنا على الدعم' });
    const log = (await http().get('/v1/admin/audit').set(admin).expect(200)).body.entries;
    expect(log[0]).toMatchObject({ action: 'rating.reply', target: { type: 'rating', id }, details: { reply: 'كلمنا على الدعم' } });

    await http().delete(`/v1/admin/ratings/${id}/reply`).set(customer).expect(403);
    expect((await http().delete(`/v1/admin/ratings/${id}/reply`).set(admin).expect(200)).body.reply).toBeNull();
    expect(await shown()).toMatchObject({ reply: null });
  });

  it('two admins replying at once: each gets back and logs the words they saved (review fix)', async () => {
    await rate(await insertOrder('delivered'), { stars: 2, tags: ['not_hot'], text: 'وصلت باردة' }).expect(201);
    const [{ id }] = (await http().get('/v1/admin/ratings').set(admin).expect(200)).body;
    // Another admin's reply lands between this save and its read back.
    const support = app.get(SupportService) as unknown as { adminRatings: (...args: unknown[]) => Promise<unknown> };
    const read = support.adminRatings.bind(support);
    const spy = vi.spyOn(support, 'adminRatings').mockImplementationOnce(async (...args: unknown[]) => {
      await sql("UPDATE ratings SET reply = 'رد تاني' WHERE id = ?", [id]);
      return read(...args);
    });
    try {
      expect((await http().put(`/v1/admin/ratings/${id}/reply`).set(admin).send({ reply: 'آسفين' }).expect(200)).body.reply).toBe('آسفين');
      const log = (await http().get('/v1/admin/audit').set(admin).expect(200)).body.entries;
      expect(log[0]).toMatchObject({ action: 'rating.reply', details: { reply: 'آسفين' } });
    } finally {
      spy.mockRestore();
    }
  });

  it('a review with an insult is refused; a customer can block a reviewer, whose reviews then disappear for them only (S8 g)', async () => {
    await rate(await insertOrder('delivered'), { stars: 1, tags: ['bad_taste'], text: 'المحل ده عرص' })
      .expect(422)
      .expect(({ body }) => expect(body.code).toBe('TEXT_NOT_ALLOWED'));
    await rate(await insertOrder('delivered'), { stars: 2, tags: ['bad_taste'], text: 'الزبادي كان بايظ' }).expect(201);
    const reviews = async (as: Auth) => (await http().get(`/v1/catalog/stores/${store}/reviews`).set(as).expect(200)).body.reviews as { id: number }[];
    const [review] = await reviews(other);
    await http().post(`/v1/catalog/reviews/${review!.id}/block`).set(admin).expect(403);
    await http().post('/v1/catalog/reviews/999999/block').set(other).expect(404);
    await http().post(`/v1/catalog/reviews/${review!.id}/block`).set(other).expect(204);
    await http().post(`/v1/catalog/reviews/${review!.id}/block`).set(other).expect(204);
    expect(await reviews(other)).toEqual([]);
    // Everyone else still sees it, the author too.
    expect((await reviews(customer)).map((r) => r.id)).toEqual([review!.id]);
    expect((await http().get(`/v1/catalog/stores/${store}/reviews`).expect(200)).body.reviews).toHaveLength(1);
  });

  it('pages the reviews twenty at a time', async () => {
    for (let i = 0; i < 21; i++) await rate(await insertOrder('delivered'), { stars: 5, tags: [], text: `رقم ${i}` }).expect(201);
    const first = (await http().get(`/v1/catalog/stores/${store}/reviews`).set(customer).expect(200)).body;
    expect(first.reviews).toHaveLength(20);
    expect(first.reviews[0].text).toBe('رقم 20');
    const second = (await http().get(`/v1/catalog/stores/${store}/reviews?before=${first.next}`).set(customer).expect(200)).body;
    expect(second.reviews.map((r: { text: string }) => r.text)).toEqual(['رقم 0']);
    expect(second.next).toBeNull();
    await http().get(`/v1/catalog/stores/${store}/reviews?before=x`).set(customer).expect(400);
  });

  it('asks once, when the app opens, for the latest delivered order not yet rated; ✕ stops it', async () => {
    expect(await prompt()).toBeNull();
    await insertOrder('delivered', customerId, new Date(Date.now() - 4 * 24 * 3600_000));
    await insertOrder('out_for_delivery');
    expect(await prompt()).toBeNull();
    const id = await insertOrder('delivered');
    expect(await prompt()).toEqual({ id, code: String(100000 + id), store: { name: 'بطاطس & دوريتوس', logo: null } });
    expect(await prompt(other)).toBeNull();

    await http().post(`/v1/me/orders/${id}/rating/skip`).set(other).expect(404);
    await http().post(`/v1/me/orders/${id}/rating/skip`).set(customer).expect(204);
    expect(await prompt()).toBeNull();
    // Skipping the popup still leaves "قيّم طلبك" in the order's details.
    await rate(id, { stars: 4, tags: [], text: '' }).expect(201);
  });

  it('a complaint (general or about a past order) and a suggestion reach الشكاوى والاقتراحات; the admin marks one done', async () => {
    const id = await insertOrder('delivered');
    const send = (body: object, as = customer) => http().post('/v1/me/tickets').set(as).send(body);
    await send({ type: 'complaint', text: '   ' }).expect(400);
    await send({ type: 'praise', text: 'x' }).expect(400);
    await send({ type: 'complaint', orderId: id, text: 'وصل بارد' }, other).expect(404);
    await send({ type: 'suggestion', orderId: id, text: 'x' }).expect(400);
    await send({ type: 'complaint', orderId: id, text: 'وصل بارد' }).expect(201);
    await send({ type: 'complaint', text: 'التطبيق بطيء' }).expect(201);
    await send({ type: 'suggestion', text: 'ضيفوا الدفع بالفيزا' }).expect(201);
    await http().get('/v1/admin/tickets').set(customer).expect(403);

    const all = (await http().get('/v1/admin/tickets').set(admin).expect(200)).body;
    expect(all).toHaveLength(3);
    expect(all[2]).toMatchObject({
      type: 'complaint',
      status: 'open',
      text: 'وصل بارد',
      customer: { id: customerId, phone: '01554459196' },
      order: { id, code: String(100000 + id), store: 'بطاطس & دوريتوس' },
      doneAt: null,
    });
    expect((await http().get('/v1/admin/tickets?type=suggestion').set(admin).expect(200)).body).toMatchObject([{ text: 'ضيفوا الدفع بالفيزا', order: null }]);

    const done = await http().patch(`/v1/admin/tickets/${all[2].id}`).set(admin).send({ status: 'done' }).expect(200);
    expect(done.body.status).toBe('done');
    expect(done.body.doneAt).not.toBeNull();
    expect((await http().get('/v1/admin/tickets?status=open').set(admin).expect(200)).body).toHaveLength(2);
    const log = (await http().get('/v1/admin/audit').set(admin).expect(200)).body.entries;
    expect(log[0]).toMatchObject({ action: 'ticket.done', target: { type: 'ticket', id: all[2].id } });
  });

  it('a complaint about an order names its problem items and up to 3 photos (L4 #13); the admin sees both', async () => {
    const id = await insertOrder('delivered');
    await sql("INSERT INTO order_lines (order_id, product_id, name, options, removed_ingredients, unit_price, quantity) VALUES (?, ?, 'بطاطس', '[]', '[]', 25, 1)", [id, product]);
    const lines = (await http().get(`/v1/me/orders/${id}`).set(customer).expect(200)).body.lines as { id: number; name: string }[];
    expect(lines.map((l) => l.name)).toEqual(['شاورما فراخ', 'بطاطس']);
    const fries = lines[1]!.id;
    const otherOrder = await insertOrder('delivered');
    const [foreignLine] = (await http().get(`/v1/me/orders/${otherOrder}`).set(customer).expect(200)).body.lines as { id: number }[];
    const photo = '/uploads/requests/0b6f7f2e-1c1d-4c55-9a31-2b8f0d9c7e11.jpg';
    const send = (body: object) => http().post('/v1/me/tickets').set(customer).send({ type: 'complaint', text: 'البطاطس ناقصة', ...body });

    // Items only with an order, and only that order's own lines; photos only from POST /me/uploads, at most 3.
    await send({ lineIds: [fries] }).expect(400);
    await send({ orderId: id, lineIds: [foreignLine!.id] }).expect(400);
    await send({ orderId: id, photos: ['/uploads/catalog/x.jpg'] }).expect(400);
    await send({ orderId: id, photos: [photo, photo, photo, photo] }).expect(400);
    await send({ orderId: id, lineIds: [fries, fries] }).expect(400);
    await send({ orderId: id, lineIds: [fries], photos: [photo] }).expect(201);
    await send({ text: 'التطبيق بطيء', photos: [photo] }).expect(201);

    const [general, aboutOrder] = (await http().get('/v1/admin/tickets').set(admin).expect(200)).body;
    // S8 a: the admin gets signed links (pharmacy.e2e opens one); the stored paths stay in the database.
    expect(aboutOrder).toMatchObject({ text: 'البطاطس ناقصة', items: ['1 × بطاطس'], photos: [expect.stringMatching(SIGNED_FILE_PATTERN)], order: { id } });
    expect(general).toMatchObject({ order: null, items: [], photos: [expect.stringMatching(SIGNED_FILE_PATTERN)] });
    expect(await sql('SELECT photos FROM tickets ORDER BY id')).toEqual([{ photos: [photo] }, { photos: [photo] }]);
  });

  it('the admin lists ratings, newest first, with the order, store and customer', async () => {
    const id = await insertOrder('delivered');
    await rate(id, { stars: 1, tags: ['wrong_order'], text: 'طلب حد تاني' }).expect(201);
    await http().get('/v1/admin/ratings').set(customer).expect(403);
    expect((await http().get('/v1/admin/ratings').set(admin).expect(200)).body).toMatchObject([
      {
        stars: 1,
        tags: ['wrong_order'],
        text: 'طلب حد تاني',
        customer: { id: customerId, phone: '01554459196' },
        order: { id, code: String(100000 + id) },
        store: { id: store, name: 'بطاطس & دوريتوس' },
      },
    ]);
  });

  it('"تواصل معنا" shows the numbers the admin keeps', async () => {
    expect((await http().get('/v1/support/phones').set(customer).expect(200)).body).toEqual([]);
    const put = (phones: object[], as = admin) => http().put('/v1/admin/settings/support-phones').set(as).send({ phones });
    await put([{ label: 'هاتف 1', phone: '01021846434' }], customer).expect(403);
    await put([{ label: '', phone: '01021846434' }]).expect(400);
    await put([{ label: 'هاتف 1', phone: 'abc' }]).expect(400);
    await put([
      { label: 'هاتف 1', phone: '01021846434' },
      { label: 'واتساب', phone: '01100000009' },
    ]).expect(200);
    expect((await http().get('/v1/support/phones').set(customer).expect(200)).body).toEqual([
      { label: 'هاتف 1', phone: '01021846434' },
      { label: 'واتساب', phone: '01100000009' },
    ]);
    // Open to anyone: the public support page on the website shows them too (store review S2).
    expect((await http().get('/v1/support/phones').expect(200)).body).toHaveLength(2);
    await put([{ label: 'هاتف 1', phone: '01021846435' }]).expect(200);
    expect((await http().get('/v1/admin/settings/support-phones').set(admin).expect(200)).body).toEqual([{ label: 'هاتف 1', phone: '01021846435' }]);
    const log = (await http().get('/v1/admin/audit').set(admin).expect(200)).body.entries;
    expect(log[0]).toMatchObject({ action: 'settings.support', target: { type: 'settings' } });
  });
});
