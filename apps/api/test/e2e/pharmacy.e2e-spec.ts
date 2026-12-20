import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import sharp from 'sharp';
import { SIGNED_FILE_PATTERN, type WeekSchedule } from '@tawsela/shared';
import { OrdersService } from '../../src/modules/orders/orders.service.js';
import { createTestApp } from '../utils/app.js';
import { insertCategory, insertProduct, insertStore, linkPartner } from '../utils/catalog.js';
import { insertUser, resetDb, sql } from '../utils/db.js';

const PASSWORD = 'secret123';
const FAYOUM = [
  { lat: 29.25, lng: 30.78 },
  { lat: 29.36, lng: 30.78 },
  { lat: 29.36, lng: 30.9 },
  { lat: 29.25, lng: 30.9 },
];
const ADDRESS = { type: 'apartment', building: 'مبنى 2', apartment: 'شقه 2', street: 'شارع 2', landmark: 'temp', phone: '01554459196', isDefault: false, lat: 29.3205, lng: 30.8364 };
const CAIRO = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const clock = (minutes: number) => CAIRO.format(new Date(Date.now() + minutes * 60_000));
/** Every day a 4-hour shift that started 10 minutes ago. */
const everyDay: WeekSchedule = Array.from({ length: 7 }, () => ({ start: clock(-10), end: clock(230) }));

describe('pharmacy requests (e2e, contract §8.11)', () => {
  let app: INestApplication<App>;
  const http = () => request(app.getHttpServer());
  type Auth = { Authorization: string };
  let admin: Auth;
  let customer: Auth;
  let partner: Auth;
  let pharmacy: number;
  let restaurant: number;
  let address: number;
  let requests = 0;
  const signIn = async (phone: string): Promise<Auth> => ({
    Authorization: `Bearer ${(await http().post('/v1/auth/login').send({ phone, password: PASSWORD }).expect(201)).body.accessToken}`,
  });
  const nextRequest = () => `00000000-0000-4000-8000-${String(++requests).padStart(12, '0')}`;
  let png: Buffer;
  const upload = (as: Auth = customer) =>
    http().post('/v1/me/uploads').set(as).attach('image', png, { filename: 'roshetta.png', contentType: 'image/png' });
  // A written product request; a prescription needs its photo (S8 f).
  const ask = (over: object = {}) => ({ storeId: pharmacy, kind: 'product', image: null, text: 'علبة بنادول', ...over });
  const quote = (req: object = ask(), body: object = {}) => http().post('/v1/me/checkout/quote').set(customer).send({ request: req, addressId: address, ...body });
  const place = (bill: { total: number }, req: object = ask(), body: object = {}) =>
    http().post('/v1/me/orders').set(customer).send({ request: req, addressId: address, slot: null, expectedTotal: bill.total, requestId: nextRequest(), ...body });

  beforeAll(async () => {
    app = await createTestApp();
    png = await sharp({ create: { width: 600, height: 800, channels: 3, background: '#FFFFFF' } }).png().toBuffer();
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(async () => {
    await resetDb();
    await insertUser('admin', '01000000001', PASSWORD);
    await insertUser('customer', '01554459196', PASSWORD);
    const p = await insertUser('partner', '01000000002', PASSWORD);
    admin = await signIn('01000000001');
    customer = await signIn('01554459196');
    const zone = (await http().post('/v1/admin/zones').set(admin).send({ name: 'الفيوم', polygon: FAYOUM, active: true }).expect(201)).body.id;
    pharmacy = await insertStore({ name: 'صيدلية علاجي', vertical: 'pharmacy' });
    restaurant = await insertStore({ name: 'شاورما الساقية' });
    // 2.8 km from the address: 20 for the first 2 km and 10 for the started third.
    await sql("UPDATE stores SET zone_id = ?, lat = 29.3, lng = 30.82, payout_option = 'app_share', app_percent = 10 WHERE id IN (?, ?)", [zone, pharmacy, restaurant]);
    await linkPartner(p, pharmacy);
    partner = await signIn('01000000002');
    address = (await http().post('/v1/me/addresses').set(customer).send(ADDRESS).expect(201)).body.id;
  });

  it('a customer uploads a photo for a request; a store may too (its chat photos, owner 2026-12-20); no one signed out', async () => {
    const { body } = await upload().expect(201);
    expect(body.url).toMatch(/^\/uploads\/requests\/[\w-]+\.jpg$/);
    await upload(partner).expect(201);
    await http().post('/v1/me/uploads').attach('image', Buffer.from('x'), { filename: 'x.png', contentType: 'image/png' }).expect(401);
    await http().post('/v1/me/uploads').set(customer).attach('image', Buffer.from('not an image'), { filename: 'x.png', contentType: 'image/png' }).expect(400);
  });

  it('a prescription photo is private: no public link; signed links for the customer and that pharmacy only (store review S8 a)', async () => {
    const stored = (await upload().expect(201)).body.url as string;
    // The stored path does not open: nobody may read /uploads/requests directly.
    await http().get(stored).expect(404);
    // Spelled another way, the folder is still refused.
    await http().get(stored.replace('/requests/', '/%72equests/')).expect(404);
    await http().get(stored.replace('/requests/', '/REQUESTS/')).expect(404);

    const req = ask({ kind: 'prescription', image: stored, text: '' });
    const { order } = (await place((await quote(req).expect(200)).body, req).expect(201)).body;
    const seen = order.request.image as string;
    expect(seen).toMatch(SIGNED_FILE_PATTERN);
    const file = await http().get(seen).expect(200);
    expect(file.headers['content-type']).toBe('image/jpeg');
    expect(file.headers['cache-control']).toMatch(/^private/);
    // The pharmacy gets its own signed link; a changed signature or expiry opens nothing.
    const partnerSees = (await http().get(`/v1/partner/orders/${order.id}`).set(partner).expect(200)).body.request.image as string;
    await http().get(partnerSees).expect(200);
    await http().get(seen.replace(/sig=[0-9a-f]/, (s) => (s.endsWith('0') ? 'sig=1' : 'sig=0'))).expect(404);
    await http().get(seen.replace(/exp=\d+/, (e) => `exp=${Number(e.slice(4)) + 3600}`)).expect(404);
    await http().get(seen.replace(/exp=\d+/, 'exp=1')).expect(404);
    // As long as the real one, but not hex: 404, not a crash.
    await http().get(seen.replace(/sig=[0-9a-f]{64}/, `sig=${encodeURIComponent('é'.repeat(64))}`)).expect(404);
    // In the database it stays the stored path.
    expect(await sql('SELECT request_image FROM orders WHERE id = ?', [order.id])).toEqual([{ request_image: stored }]);

    // "ابعته لصيدلية تانية": the signed link it was shown is taken back as the same photo.
    const again = ask({ kind: 'prescription', image: seen, text: '' });
    const second = (await place((await quote(again).expect(200)).body, again).expect(201)).body.order;
    expect(await sql('SELECT request_image FROM orders WHERE id = ?', [second.id])).toEqual([{ request_image: stored }]);
    // A link with a forged signature is not taken.
    const forged = seen.replace(/sig=[0-9a-f]{64}/, `sig=${'0'.repeat(64)}`);
    await quote(ask({ kind: 'prescription', image: forged, text: '' })).expect(400);
  });

  it('quotes only the delivery fee: no items price, no code, no points; the wallet may pay the fee', async () => {
    const { body: bill } = await quote().expect(200);
    expect(bill).toMatchObject({ cartId: null, mode: 'delivery', count: 0, itemsTotal: 0, deliveryFee: 30, total: 30, coupon: null });

    await quote(ask({ text: '  ', image: null })).expect(400);
    await quote(ask({ image: '/uploads/catalog/x.jpg', text: '' })).expect(400);
    await quote(ask({ kind: 'medicine' })).expect(400);
    await quote(ask({ storeId: restaurant })).expect(404);
    await quote(ask(), { couponCode: 'Black Friday' }).expect(400);
    await http().post('/v1/me/checkout/quote').set(customer).send({ addressId: address }).expect(400);
    await http().post('/v1/me/checkout/quote').set(customer).send({ request: ask() }).expect(400);
    await sql('UPDATE stores SET closed_now = true WHERE id = ?', [pharmacy]);
    await quote().expect(409).expect(({ body }) => expect(body.code).toBe('CART_STORE_CLOSED'));
  });

  it('places the request; the pharmacy prices it, which fixes the bill and asks the customer to approve it (L7 #19)', async () => {
    const image = (await upload().expect(201)).body.url as string;
    // A prescription is its photo: words alone are refused (S8 f).
    await quote(ask({ kind: 'prescription' })).expect(400);
    await place({ total: 30 }, ask({ kind: 'prescription' })).expect(400);
    const req = ask({ kind: 'prescription', image, text: '' });
    const bill = (await quote(req).expect(200)).body;
    await place(bill, req, { expectedPointsSpent: 10 }).expect(400);
    const { order } = (await place(bill, req).expect(201)).body;
    expect(order).toMatchObject({ status: 'pending_review', itemsTotal: 0, deliveryFee: 30, total: 30, count: 0, send: null, request: { kind: 'prescription', image: expect.stringMatching(SIGNED_FILE_PATTERN), text: '', priced: false, approveBy: null } });

    const card = (await http().get(`/v1/partner/orders/${order.id}`).set(partner).expect(200)).body;
    expect(card).toMatchObject({ itemsTotal: 0, lines: [], request: { image: expect.stringMatching(SIGNED_FILE_PATTERN), priced: false } });
    expect(await sql('SELECT request_image FROM orders WHERE id = ?', [order.id])).toEqual([{ request_image: image }]);
    await http().post(`/v1/partner/orders/${order.id}/accept`).set(partner).send({}).expect(422)
      .expect(({ body }) => expect(body.code).toBe('ORDER_PRICE_REQUIRED'));
    await http().post(`/v1/partner/orders/${order.id}/accept`).set(partner).send({ price: -1 }).expect(400);
    // The pharmacy confirms it checked the prescription before pricing it (S8 f).
    await http().post(`/v1/partner/orders/${order.id}/accept`).set(partner).send({ price: 120 }).expect(422)
      .expect(({ body }) => expect(body.code).toBe('PRESCRIPTION_CHECK'));
    await http().post(`/v1/partner/orders/${order.id}/accept`).set(partner).send({ price: 120, prescriptionChecked: 'yes' }).expect(400);
    const before = Date.now();
    const priced = (await http().post(`/v1/partner/orders/${order.id}/accept`).set(partner).send({ price: 120, prescriptionChecked: true }).expect(200)).body;
    const pricedBy = Date.now();
    expect(priced).toMatchObject({ status: 'awaiting_approval', itemsTotal: 120, total: 150, storeFromDriver: 108, request: { priced: true } });
    // Once priced, it is not priced again.
    await http().post(`/v1/partner/orders/${order.id}/accept`).set(partner).send({ price: 90 }).expect(409);

    const mine = (await http().get(`/v1/me/orders/${order.id}`).set(customer).expect(200)).body;
    expect(mine).toMatchObject({ status: 'awaiting_approval', itemsTotal: 120, total: 150, request: { priced: true } });
    // 30 minutes from when it was priced, however long the request took (the database rounds to the second).
    const approveBy = new Date(mine.request.approveBy).getTime();
    expect(approveBy).toBeGreaterThanOrEqual(before - 1000 + 30 * 60_000);
    expect(approveBy).toBeLessThanOrEqual(pricedBy + 1000 + 30 * 60_000);
    const [row] = await sql<Record<string, unknown>[]>('SELECT app_share, store_gets, points_earned FROM orders WHERE id = ?', [order.id]);
    expect(row).toMatchObject({ app_share: '12.00', store_gets: '108.00' });
    const { items } = (await http().get('/v1/me/notifications').set(customer).expect(200)).body;
    expect(items[0]).toMatchObject({ kind: 'order_priced', path: `/order/${order.id}`, body: `طلبك #${order.code} بـ 120.00 ج.م، والإجمالي مع التوصيل 150.00 ج.م. وافق عليه خلال 30 دقيقة` });
  });

  it('the customer approves the price: the pharmacy is told to prepare it and the riders get the offer only then', async () => {
    await http().patch('/v1/admin/settings/drivers').set(admin).send({ schedule: everyDay }).expect(200);
    const made = (await http().post('/v1/admin/drivers').set(admin).send({ firstName: 'كريم', lastName: 'سعيد', phone: '01011111111' }).expect(201)).body;
    const driver = (await http().post('/v1/auth/login').send({ phone: '01011111111', password: made.password }).expect(201)).body.accessToken as string;
    const rider = { Authorization: `Bearer ${driver}` };
    await http().post('/v1/driver/shift/start').set(rider).expect(200);

    const { order } = (await place((await quote().expect(200)).body).expect(201)).body;
    await http().post(`/v1/me/orders/${order.id}/approve`).set(customer).expect(409)
      .expect(({ body }) => expect(body.code).toBe('ORDER_STATUS'));
    await http().post(`/v1/partner/orders/${order.id}/accept`).set(partner).send({ price: 120 }).expect(200);
    expect((await http().get('/v1/driver/offers').set(rider).expect(200)).body).toEqual([]);
    await http().post(`/v1/me/orders/${order.id}/approve`).set(partner).expect(403);

    const approved = (await http().post(`/v1/me/orders/${order.id}/approve`).set(customer).expect(200)).body;
    expect(approved).toMatchObject({ id: order.id, status: 'preparing', total: 150, request: { priced: true, approveBy: null } });
    await http().post(`/v1/me/orders/${order.id}/approve`).set(customer).expect(409);
    expect((await http().get('/v1/driver/offers').set(rider).expect(200)).body).toMatchObject([{ id: order.id }]);
    const { items } = (await http().get('/v1/me/notifications').set(partner).expect(200)).body;
    expect(items[0]).toMatchObject({ kind: 'order_approved', path: `/partner-order/${order.id}`, body: `العميل وافق على سعر الطلب #${order.code}، جهّزه` });
  });

  it('declining cancels it, gives the wallet money back and tells the pharmacy; the pharmacy may still reject a priced one', async () => {
    const customerId = (await sql<{ id: number }[]>("SELECT id FROM users WHERE phone = '01554459196'"))[0]!.id;
    await http().post(`/v1/admin/customers/${customerId}/wallet`).set(admin).send({ kind: 'add', amount: 100, note: 'هدية' }).expect(201);
    const { order } = (await place((await quote().expect(200)).body, ask(), { expectedWalletPaid: 30 }).expect(201)).body;
    await http().post(`/v1/partner/orders/${order.id}/accept`).set(partner).send({ price: 55.5 }).expect(200);
    expect((await http().post(`/v1/me/orders/${order.id}/decline`).set(customer).expect(200)).body).toMatchObject({ status: 'cancelled' });
    expect((await http().get('/v1/me/wallet').set(customer).expect(200)).body.balance).toBe(100);
    // D1: who and why, for the cancelled orders report.
    const [declined] = await sql<Record<string, unknown>[]>('SELECT cancel_party, cancel_reason, cancel_stage, cancelled_at FROM orders WHERE id = ?', [order.id]);
    expect(declined).toMatchObject({ cancel_party: 'customer', cancel_reason: 'price_declined', cancel_stage: 'awaiting_approval' });
    expect(declined!.cancelled_at).not.toBeNull();
    const { items } = (await http().get('/v1/me/notifications').set(partner).expect(200)).body;
    expect(items[0]).toMatchObject({ kind: 'order_declined', body: `اتلغى الطلب #${order.code} من غير موافقة العميل على السعر` });
    await http().post(`/v1/me/orders/${order.id}/decline`).set(customer).expect(409);

    const second = (await place((await quote().expect(200)).body).expect(201)).body.order;
    await http().post(`/v1/partner/orders/${second.id}/accept`).set(partner).send({ price: 40 }).expect(200);
    expect((await http().post(`/v1/partner/orders/${second.id}/reject`).set(partner).expect(200)).body.status).toBe('rejected');
    await http().post(`/v1/me/orders/${second.id}/approve`).set(customer).expect(409);
  });

  it('30 minutes after the price without an OK it is cancelled, and the customer is told they can send it elsewhere', async () => {
    const { order } = (await place((await quote().expect(200)).body).expect(201)).body;
    await http().post(`/v1/partner/orders/${order.id}/accept`).set(partner).send({ price: 120 }).expect(200);
    await app.get(OrdersService).expireApprovals();
    expect((await http().get(`/v1/me/orders/${order.id}`).set(customer).expect(200)).body.status).toBe('awaiting_approval');

    await sql('UPDATE orders SET priced_at = DATE_SUB(priced_at, INTERVAL 31 MINUTE) WHERE id = ?', [order.id]);
    await app.get(OrdersService).expireApprovals();
    expect((await http().get(`/v1/me/orders/${order.id}`).set(customer).expect(200)).body).toMatchObject({ status: 'cancelled', request: { approveBy: null } });
    const [lapsed] = await sql<Record<string, unknown>[]>('SELECT cancel_party, cancel_reason, cancel_stage FROM orders WHERE id = ?', [order.id]);
    expect(lapsed).toEqual({ cancel_party: 'customer', cancel_reason: 'approval_expired', cancel_stage: 'awaiting_approval' });
    const { items } = (await http().get('/v1/me/notifications').set(customer).expect(200)).body;
    expect(items[0]).toMatchObject({ kind: 'order_expired', path: `/order/${order.id}`, body: `عدّت 30 دقيقة من غير موافقة على سعر طلبك #${order.code}. تقدر تبعته لصيدلية تانية` });
    expect((await http().get('/v1/me/notifications').set(partner).expect(200)).body.items[0]).toMatchObject({ kind: 'order_declined' });

    // An OK that comes after the 30 minutes, before the sweep, is too late too.
    const late = (await place((await quote().expect(200)).body).expect(201)).body.order;
    await http().post(`/v1/partner/orders/${late.id}/accept`).set(partner).send({ price: 120 }).expect(200);
    await sql('UPDATE orders SET priced_at = DATE_SUB(priced_at, INTERVAL 31 MINUTE) WHERE id = ?', [late.id]);
    await http().post(`/v1/me/orders/${late.id}/approve`).set(customer).expect(409)
      .expect(({ body }) => expect(body.code).toBe('ORDER_APPROVAL_EXPIRED'));
    expect((await http().get(`/v1/me/orders/${late.id}`).set(customer).expect(200)).body.status).toBe('cancelled');
  });

  it("a pharmacy's products still go through its cart, accepted without a price; a price sent with them is refused", async () => {
    const productId = await insertProduct(pharmacy, await insertCategory(pharmacy, 'مسكنات'), 'بنادول', 60);
    const { cart } = (await http().post('/v1/me/cart/lines').set(customer).send({ productId, quantity: 1, optionIds: [], removedIngredientIds: [] }).expect(201)).body;
    const bill = (await http().post('/v1/me/checkout/quote').set(customer).send({ cartId: cart.id, addressId: address }).expect(200)).body;
    await http().post('/v1/me/checkout/quote').set(customer).send({ cartId: cart.id, request: ask(), addressId: address }).expect(400);
    const { order } = (await http().post('/v1/me/orders').set(customer)
      .send({ cartId: cart.id, addressId: address, slot: null, expectedTotal: bill.total, requestId: nextRequest() }).expect(201)).body;
    expect(order.request).toBeNull();
    await http().post(`/v1/partner/orders/${order.id}/accept`).set(partner).send({ price: 10 }).expect(400);
    expect((await http().post(`/v1/partner/orders/${order.id}/accept`).set(partner).expect(200)).body).toMatchObject({ itemsTotal: 60, status: 'preparing' });
  });
});
