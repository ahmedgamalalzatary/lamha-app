import type { INestApplication } from '@nestjs/common';
import type { ResultSetHeader } from 'mysql2/promise';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { createTestApp, pushOutbox } from '../utils/app.js';
import { insertStore } from '../utils/catalog.js';
import { insertUser, resetDb, sql } from '../utils/db.js';

const PASSWORD = 'secret123';
/** A TIMESTAMP column takes a UTC time through the session's zone. */
const UTC = "CONVERT_TZ(?, '+00:00', @@session.time_zone)";
type Auth = { Authorization: string };

const CODE = {
  code: 'WELCOME20',
  title: 'خصم الترحيب',
  kind: 'amount',
  value: 20,
  maxDiscount: null,
  minOrder: 0,
  startsAt: null,
  endsAt: null,
  perCustomer: 1,
  totalLimit: null,
  paidBy: 'app',
  active: true,
  audience: 'listed',
  storeId: null,
};

describe('the send window and coupon reminders (e2e, D13)', () => {
  let app: INestApplication<App>;
  const http = () => request(app.getHttpServer());
  let admin: Auth;
  let adminId: number;
  let store: number;

  const signIn = async (phone: string) => ({
    Authorization: `Bearer ${(await http().post('/v1/auth/login').send({ phone, password: PASSWORD }).expect(201)).body.accessToken}`,
  });
  const preview = (body: object, as: Auth = admin) => http().post('/v1/admin/outreach/preview').set(as).send(body);
  const send = (body: object, as: Auth = admin) => http().post('/v1/admin/outreach').set(as).send(body);

  /**
   * A customer by first name; with a phone registered unless `push` is false, and with "العروض
   * والخصومات" on unless `offers` is false (S8 c).
   */
  async function customer(phone: string, first: string, push = true, offers = true): Promise<number> {
    const id = await insertUser('customer', phone, PASSWORD);
    await sql("UPDATE users SET first_name = ?, last_name = '', offers_opt_in = ? WHERE id = ?", [first, offers, id]);
    if (push) await sql('INSERT INTO push_tokens (user_id, token) VALUES (?, ?)', [id, `ExponentPushToken[${phone}]`]);
    return id;
  }

  const coupon = async (over: object = {}) => (await http().post('/v1/admin/coupons').set(admin).send({ ...CODE, ...over }).expect(201)).body.id as number;

  /** An order that used the code, still standing. */
  async function used(couponId: number, userId: number) {
    const res = await sql<ResultSetHeader>(
      `INSERT INTO orders (customer_id, store_id, request_id, status, mode, items_total, delivery_fee, total, payout_option, app_percent, app_share, store_gets, store_from_driver, coupon_id)
       VALUES (?, ?, UUID(), 'pending_review', 'delivery', 100, 20, 100, 'app_share', 10, 10, 0, 0, ?)`,
      [userId, store, couponId],
    );
    await sql('INSERT INTO coupon_uses (coupon_id, user_id, order_id) VALUES (?, ?, ?)', [couponId, userId, res.insertId]);
  }

  beforeAll(async () => {
    app = await createTestApp();
  });
  beforeEach(async () => {
    pushOutbox.length = 0;
    await resetDb();
    adminId = await insertUser('admin', '01000000001', PASSWORD);
    admin = await signIn('01000000001');
    store = await insertStore({ name: 'كشري التحرير' });
  });
  afterAll(async () => {
    await app.close();
  });

  it('before sending, says how many will get it and who is left out and why', async () => {
    const mona = await customer('01000000011', 'منى');
    const noPhone = await customer('01000000012', 'سارة', false);
    const off = await customer('01000000013', 'هالة');
    await sql('UPDATE users SET notifications_enabled = 0 WHERE id = ?', [off]);
    const disabled = await customer('01000000014', 'علا');
    await sql('UPDATE users SET disabled_at = NOW() WHERE id = ?', [disabled]);
    const deleted = await customer('01000000015', 'ريم');
    await sql('UPDATE users SET deleted_at = NOW() WHERE id = ?', [deleted]);
    // Never turned on "العروض والخصومات": no marketing push (S8 c, Apple 4.5.4).
    const noOffers = await customer('01000000016', 'نهى', true, false);

    const body = { userIds: [mona, noPhone, off, disabled, deleted, noOffers, 9999, adminId, mona], title: 'وحشتنا يا {الاسم}', body: 'اطلب النهارده يا {الاسم}' };
    await preview(body, await signIn('01000000011')).expect(403);
    const res = (await preview(body).expect(200)).body;
    expect(res).toMatchObject({
      total: 8,
      reach: 1,
      counts: { deleted: 3, disabled: 1, no_offers: 1, no_push: 2, sent_today: 0 },
      large: false,
      duplicate: false,
      sample: { title: 'وحشتنا يا منى', body: 'اطلب النهارده يا منى' },
    });
    expect(res.skipped).toEqual(
      expect.arrayContaining([
        { id: noPhone, name: 'سارة', phone: '01000000012', reason: 'no_push' },
        { id: off, name: 'هالة', phone: '01000000013', reason: 'no_push' },
        { id: disabled, name: 'علا', phone: '01000000014', reason: 'disabled' },
        { id: deleted, name: 'ريم', phone: '01000000015', reason: 'deleted' },
        { id: noOffers, name: 'نهى', phone: '01000000016', reason: 'no_offers' },
        { id: 9999, name: '', phone: '', reason: 'deleted' },
      ]),
    );
    expect(res.skipped).toHaveLength(7);
    expect(pushOutbox).toEqual([]);
  });

  it('sends each their own notice, keeps it in الإشعارات and the log, and refuses the same send twice', async () => {
    const mona = await customer('01000000011', 'منى');
    const omar = await customer('01000000012', 'عمر');
    const body = { userIds: [mona, omar], title: 'عرض النهارده', body: 'يا {الاسم}، التوصيل مجاني' };
    const sent = (await send(body).expect(201)).body;
    expect(sent).toMatchObject({ sent: 2, skipped: 0, linked: 0, status: 'queued' });
    expect(sent.jobId).toBeGreaterThan(0);

    // Each customer's own notice is frozen into the job; the rows and pushes come from the worker.
    const [job] = await sql<{ id: number; total_items: number; total_chunks: number; payload: Record<string, unknown> }[]>(
      "SELECT id, total_items, total_chunks, payload FROM jobs WHERE ref_type = 'outreach_send' ORDER BY id DESC LIMIT 1",
    );
    expect(job).toMatchObject({ total_items: 2, total_chunks: 1 });
    expect(job!.payload).toMatchObject({ sendId: sent.id, path: null });
    const [chunk] = await sql<{ items: { userId: number; title: string; body: string }[] }[]>('SELECT items FROM job_chunks WHERE job_id = ?', [job!.id]);
    expect(chunk!.items).toEqual([
      { userId: mona, title: 'عرض النهارده', body: 'يا منى، التوصيل مجاني' },
      { userId: omar, title: 'عرض النهارده', body: 'يا عمر، التوصيل مجاني' },
    ]);
    expect(await sql('SELECT COUNT(*) AS n FROM notifications')).toEqual([{ n: 0 }]);
    expect(pushOutbox).toHaveLength(0);
    const log = (await http().get('/v1/admin/audit').set(admin).expect(200)).body.entries;
    expect(log[0]).toMatchObject({ action: 'outreach.send', target: { type: 'campaign', name: 'عرض النهارده' }, details: { recipients: 2, skipped: 0, coupon: null } });

    // The same send, in any order: refused, and the preview says so first.
    expect((await preview({ ...body, userIds: [omar, mona] }).expect(200)).body).toMatchObject({ duplicate: true, reach: 0 });
    expect((await send({ ...body, userIds: [omar, mona] }).expect(409)).body.code).toBe('OUTREACH_DUPLICATE');
    // Another text the same day: both were already sent one, so nobody is left.
    expect((await send({ ...body, body: 'تاني' }).expect(422)).body.code).toBe('OUTREACH_EMPTY');
  });

  it('a send yesterday does not count as today', async () => {
    const mona = await customer('01000000011', 'منى');
    const yesterday = new Date(Date.now() - 26 * 3600_000).toISOString().slice(0, 19).replace('T', ' ');
    const made = await sql<ResultSetHeader>(
      `INSERT INTO outreach_sends (kind, title, body, recipients, skipped, dedupe_key, sent_by_id, created_at) VALUES ('message', 'x', 'y', 1, 0, 'old', ?, ${UTC})`,
      [adminId, yesterday],
    );
    await sql(`INSERT INTO outreach_recipients (send_id, user_id, created_at) VALUES (?, ?, ${UTC})`, [made.insertId, mona, yesterday]);
    expect((await preview({ userIds: [mona], title: 'x', body: 'y' }).expect(200)).body).toMatchObject({ reach: 1, duplicate: false });
  });

  it('a coupon links the customers it is for and puts its code in the notice; one that does not work now is refused', async () => {
    const mona = await customer('01000000011', 'منى');
    const omar = await customer('01000000012', 'عمر', false);
    const listed = await coupon();
    const res = (await send({ userIds: [mona, omar], title: 'هدية', body: 'خصم ليك يا {الاسم}', couponId: listed }).expect(201)).body;
    // Linked: the one who got it; the left-out one is not.
    expect(res).toMatchObject({ sent: 1, skipped: 1, linked: 1 });
    expect(await sql('SELECT user_id FROM coupon_customers WHERE coupon_id = ?', [listed])).toEqual([{ user_id: mona }]);
    const [couponJob] = await sql<{ id: number }[]>("SELECT id FROM jobs WHERE ref_type = 'outreach_send' ORDER BY id DESC LIMIT 1");
    const [couponChunk] = await sql<{ items: { body: string }[] }[]>('SELECT items FROM job_chunks WHERE job_id = ?', [couponJob!.id]);
    expect(couponChunk!.items[0]!.body).toBe('خصم ليك يا منى\nكود الخصم: WELCOME20');

    const everyone = await coupon({ code: 'ALL10', audience: 'all' });
    const sara = await customer('01000000013', 'سارة');
    expect((await send({ userIds: [sara], title: 'هدية', body: 'خصم', couponId: everyone }).expect(201)).body.linked).toBe(0);
    expect(await sql('SELECT COUNT(*) AS n FROM coupon_customers WHERE coupon_id = ?', [everyone])).toEqual([{ n: 0 }]);

    const off = await coupon({ code: 'OFF', active: false });
    const hala = await customer('01000000014', 'هالة');
    expect((await send({ userIds: [hala], title: 'هدية', body: 'خصم', couponId: off }).expect(422)).body.code).toBe('OUTREACH_COUPON');
    expect((await preview({ userIds: [hala], title: 'هدية', body: 'خصم', couponId: 9999 }).expect(404)).body.code).toBe('NOT_FOUND');
  });

  it('over 500 customers needs one more confirmation', async () => {
    const first = (await sql<ResultSetHeader>(
      `INSERT INTO users (role, phone, first_name, last_name, password_hash, offers_opt_in) VALUES ${Array.from({ length: 501 }, (_, i) => `('customer', '0120${String(i).padStart(7, '0')}', 'ع', '', 'x', 1)`).join(',')}`,
    )).insertId;
    const ids = Array.from({ length: 501 }, (_, i) => first + i);
    await sql(`INSERT INTO push_tokens (user_id, token) VALUES ${ids.map((id) => `(${id}, 'ExponentPushToken[bulk-${id}]')`).join(',')}`);
    const body = { userIds: ids, title: 'عرض', body: 'خصم' };
    expect((await preview(body).expect(200)).body).toMatchObject({ reach: 501, large: true });
    expect((await send(body).expect(422)).body.code).toBe('OUTREACH_CONFIRM');
    expect((await send({ ...body, confirmed: true }).expect(201)).body).toMatchObject({ sent: 501, status: 'queued' });
    const [job] = await sql<{ total_items: number; total_chunks: number }[]>("SELECT total_items, total_chunks FROM jobs WHERE ref_type = 'outreach_send' ORDER BY id DESC LIMIT 1");
    expect(job).toMatchObject({ total_items: 501, total_chunks: 1 });
  });

  it('checks the text and the customers', async () => {
    const mona = await customer('01000000011', 'منى');
    await send({ userIds: [mona], title: ' ', body: 'x' }).expect(400);
    await send({ userIds: [mona], title: 'x', body: 'y'.repeat(301) }).expect(400);
    await send({ userIds: [], title: 'x', body: 'y' }).expect(400);
    await send({ userIds: Array.from({ length: 5001 }, (_, i) => i + 1), title: 'x', body: 'y' }).expect(400);
    await send({ title: 'x', body: 'y' }).expect(400);
    await send({ userIds: [mona], reminderOf: 1, title: 'x', body: 'y' }).expect(400);
  });

  it("a coupon's reminder goes to its linked customers who have not used it, once a day, and shows beside it", async () => {
    const mona = await customer('01000000011', 'منى');
    const omar = await customer('01000000012', 'عمر');
    const sara = await customer('01000000013', 'سارة', false);
    const listed = await coupon();
    await http().post(`/v1/admin/coupons/${listed}/customers`).set(admin).send({ text: '01000000011\n01000000012\n01000000013' }).expect(201);
    await used(listed, omar);

    const text = { reminderOf: listed, title: 'متنساش', body: 'يا {الاسم} الكود مستنيك' };
    expect((await preview(text).expect(200)).body).toMatchObject({ total: 2, reach: 1, counts: { no_push: 1 }, sample: { body: 'يا منى الكود مستنيك\nكود الخصم: WELCOME20' } });
    expect((await http().get('/v1/admin/coupons').set(admin).expect(200)).body[0].lastReminder).toBeNull();

    expect((await send(text).expect(201)).body).toMatchObject({ sent: 1, skipped: 1, status: 'queued' });
    const [reminderJob] = await sql<{ id: number }[]>("SELECT id FROM jobs WHERE ref_type = 'outreach_send' ORDER BY id DESC LIMIT 1");
    const [reminderChunk] = await sql<{ items: { userId: number; body: string }[] }[]>('SELECT items FROM job_chunks WHERE job_id = ?', [reminderJob!.id]);
    expect(reminderChunk!.items).toEqual([{ userId: mona, title: 'متنساش', body: 'يا منى الكود مستنيك\nكود الخصم: WELCOME20' }]);
    const [listedRow] = (await http().get('/v1/admin/coupons').set(admin).expect(200)).body;
    expect(listedRow.lastReminder).toMatchObject({ count: 1 });
    expect(Date.now() - Date.parse(listedRow.lastReminder.at)).toBeLessThan(60_000);
    const log = (await http().get('/v1/admin/audit').set(admin).expect(200)).body.entries;
    expect(log[0]).toMatchObject({ action: 'coupon.remind', target: { type: 'coupon', id: listed, name: 'WELCOME20' }, details: { recipients: 1, skipped: 1 } });

    // Another text the same day is still a second reminder.
    expect((await send({ ...text, body: 'آخر فرصة' }).expect(409)).body.code).toBe('REMINDER_TODAY');
    expect((await preview(text).expect(200)).body.duplicate).toBe(true);

    const off = await coupon({ code: 'OFF', active: false });
    expect((await send({ ...text, reminderOf: off }).expect(422)).body.code).toBe('OUTREACH_COUPON');
    expect(sara).toBeGreaterThan(0);
  });
});
