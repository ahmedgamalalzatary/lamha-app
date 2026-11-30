import type { INestApplication } from '@nestjs/common';
import { cairoDay } from '@tawsela/shared';
import request from 'supertest';
import type { App } from 'supertest/types.js';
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
const ADDRESS = {
  type: 'apartment',
  building: 'مبنى 2',
  apartment: 'شقه 2',
  floor: '3',
  street: 'شارع 2',
  landmark: 'temp',
  phone: '01554459196',
  isDefault: false,
  lat: 29.3205,
  lng: 30.8364,
};

type Cancel = { cancel_party: string | null; cancel_reason: string | null; cancel_note: string | null; cancel_stage: string | null; cancelled_at: Date | null; status: string };

describe('cancelled orders: who, why and when (e2e, D1)', () => {
  let app: INestApplication<App>;
  const http = () => request(app.getHttpServer());
  let admin: { Authorization: string };
  let customer: { Authorization: string };
  let other: { Authorization: string };
  let partner: { Authorization: string };
  let customerId: number;
  let shawarma: number;
  let address: number;
  let requests = 0;

  const signIn = async (phone: string) => ({
    Authorization: `Bearer ${(await http().post('/v1/auth/login').send({ phone, password: PASSWORD }).expect(201)).body.accessToken}`,
  });

  /** The customer orders 2 × شاورما فراخ (85) for delivery, paying `wallet` from the wallet. */
  async function order(wallet = 0): Promise<number> {
    const { cart } = (await http().post('/v1/me/cart/lines').set(customer).send({ productId: shawarma, quantity: 2, optionIds: [], removedIngredientIds: [] }).expect(201)).body;
    const where = { cartId: cart.id, addressId: address };
    const bill = (await http().post('/v1/me/checkout/quote').set(customer).send(where).expect(200)).body;
    const requestId = `00000000-0000-4000-8000-${String(++requests).padStart(12, '0')}`;
    const placed = await http()
      .post('/v1/me/orders')
      .set(customer)
      .send({ ...where, slot: null, expectedTotal: bill.total, expectedWalletPaid: wallet, requestId })
      .expect(201);
    return placed.body.order.id;
  }

  const row = async (id: number) => (await sql<Cancel[]>('SELECT status, cancel_party, cancel_reason, cancel_note, cancel_stage, cancelled_at FROM orders WHERE id = ?', [id]))[0]!;
  const lastNotice = async (phone: string) =>
    (await sql<{ kind: string; body: string; path: string }[]>('SELECT n.kind, n.body, n.path FROM notifications n JOIN users u ON u.id = n.user_id WHERE u.phone = ? ORDER BY n.id DESC LIMIT 1', [phone]))[0];

  beforeAll(async () => {
    app = await createTestApp();
  });
  beforeEach(async () => {
    await resetDb();
    await insertUser('admin', '01000000001', PASSWORD);
    customerId = await insertUser('customer', '01554459196', PASSWORD);
    await insertUser('customer', '01554459197', PASSWORD);
    admin = await signIn('01000000001');
    customer = await signIn('01554459196');
    other = await signIn('01554459197');
    const fayoum = (await http().post('/v1/admin/zones').set(admin).send({ name: 'الفيوم', polygon: FAYOUM, active: true }).expect(201)).body.id;
    const store = await insertStore({ name: 'شاورما الساقية' });
    await sql('UPDATE stores SET zone_id = ?, lat = 29.3, lng = 30.82 WHERE id = ?', [fayoum, store]);
    shawarma = await insertProduct(store, await insertCategory(store), 'شاورما فراخ', 85);
    await linkPartner(await insertUser('partner', '01000000002', PASSWORD), store);
    partner = await signIn('01000000002');
    address = (await http().post('/v1/me/addresses').set(customer).send(ADDRESS).expect(201)).body.id;
  });
  afterAll(async () => {
    await app.close();
  });

  describe('the customer cancels while قيد المراجعة', () => {
    it('records the reason and stage, gives the wallet money back and tells the store', async () => {
      await http().post(`/v1/admin/customers/${customerId}/wallet`).set(admin).send({ kind: 'add', amount: 100, note: 'هدية' }).expect(201);
      const id = await order(100);
      expect((await http().get('/v1/me/wallet').set(customer).expect(200)).body.balance).toBe(0);

      const done = (await http().post(`/v1/me/orders/${id}/cancel`).set(customer).send({ reason: 'too_slow' }).expect(200)).body;
      expect(done).toMatchObject({ id, status: 'cancelled' });
      expect(await row(id)).toMatchObject({ status: 'cancelled', cancel_party: 'customer', cancel_reason: 'too_slow', cancel_note: null, cancel_stage: 'pending_review' });
      expect((await row(id)).cancelled_at).not.toBeNull();
      expect((await http().get('/v1/me/wallet').set(customer).expect(200)).body.balance).toBe(100);
      expect(await lastNotice('01000000002')).toMatchObject({ kind: 'order_cancelled_store', body: `اتلغى الطلب #${100000 + id}: الطلب اتأخر`, path: `/partner-order/${id}` });
      const events = await sql<{ status: string }[]>('SELECT status FROM order_events WHERE order_id = ? ORDER BY id', [id]);
      expect(events.map((e) => e.status)).toEqual(['pending_review', 'cancelled']);
      await http().post(`/v1/me/orders/${id}/cancel`).set(customer).send({ reason: 'too_slow' }).expect(409);
    });

    it('takes "غير ذلك" only with what it was, and only reasons from its list', async () => {
      const id = await order();
      for (const body of [{ reason: 'other' }, { reason: 'other', note: '  ' }, { reason: 'no_courier' }, { reason: 'x' }, {}]) {
        await http().post(`/v1/me/orders/${id}/cancel`).set(customer).send(body).expect(422).expect(({ body: b }) => expect(b.code).toBe('CANCEL_REASON'));
      }
      await http().post(`/v1/me/orders/${id}/cancel`).set(customer).send({ reason: 'other', note: 'x'.repeat(201) }).expect(422);
      await http().post(`/v1/me/orders/${id}/cancel`).set(customer).send({ reason: 'other', note: '  هسافر  ' }).expect(200);
      expect(await row(id)).toMatchObject({ cancel_reason: 'other', cancel_note: 'هسافر' });
    });

    it('cannot cancel once the store accepted it, nor someone else\'s order', async () => {
      const id = await order();
      await http().post(`/v1/me/orders/${id}/cancel`).set(other).send({ reason: 'changed_mind' }).expect(404);
      await http().post(`/v1/me/orders/${id}/cancel`).set(partner).send({ reason: 'changed_mind' }).expect(403);
      await http().post(`/v1/partner/orders/${id}/accept`).set(partner).expect(200);
      await http().post(`/v1/me/orders/${id}/cancel`).set(customer).send({ reason: 'changed_mind' }).expect(409).expect(({ body }) => expect(body.code).toBe('ORDER_STATUS'));
    });
  });

  describe('the store rejects', () => {
    it('with a reason from its list, recorded against the supplier', async () => {
      const id = await order();
      await http().post(`/v1/partner/orders/${id}/reject`).set(partner).send({ reason: 'changed_mind' }).expect(422);
      await http().post(`/v1/partner/orders/${id}/reject`).set(partner).send({ reason: 'other' }).expect(422);
      await http().post(`/v1/partner/orders/${id}/accept`).set(partner).send({ reason: 'too_busy' }).expect(400);
      expect((await http().post(`/v1/partner/orders/${id}/reject`).set(partner).send({ reason: 'item_unavailable' }).expect(200)).body.status).toBe('rejected');
      expect(await row(id)).toMatchObject({ status: 'rejected', cancel_party: 'supplier', cancel_reason: 'item_unavailable', cancel_stage: 'pending_review' });
    });

    it('from an app built before D1, with no reason: recorded as uncategorized', async () => {
      const id = await order();
      await http().post(`/v1/partner/orders/${id}/reject`).set(partner).expect(200);
      expect(await row(id)).toMatchObject({ status: 'rejected', cancel_party: 'supplier', cancel_reason: null, cancel_stage: 'pending_review' });
    });
  });

  describe('the admin cancels from الطلبات', () => {
    it('at any stage before it is over: party, reason, note; everyone involved is told', async () => {
      await http().post(`/v1/admin/customers/${customerId}/wallet`).set(admin).send({ kind: 'add', amount: 50, note: 'هدية' }).expect(201);
      const id = await order(50);
      await http().post(`/v1/partner/orders/${id}/accept`).set(partner).expect(200);
      const driverId = await insertUser('driver', '01011111111', PASSWORD);
      await sql('UPDATE orders SET driver_id = ?, taken_at = NOW() WHERE id = ?', [driverId, id]);

      await http().post(`/v1/admin/orders/${id}/cancel`).set(customer).send({ party: 'courier', reason: 'no_courier' }).expect(403);
      await http().post(`/v1/admin/orders/${id}/cancel`).set(admin).send({ party: 'nobody', reason: 'no_courier' }).expect(400);
      await http().post(`/v1/admin/orders/${id}/cancel`).set(admin).send({ party: 'courier', reason: 'too_slow' }).expect(422);
      await http().post(`/v1/admin/orders/${id}/cancel`).set(admin).send({ party: 'courier', reason: 'other' }).expect(422);
      await http().post('/v1/admin/orders/999999/cancel').set(admin).send({ party: 'courier', reason: 'no_courier' }).expect(404);

      const list = (await http().post(`/v1/admin/orders/${id}/cancel`).set(admin).send({ party: 'courier', reason: 'no_courier', note: 'كله مشغول' }).expect(200)).body;
      expect(list).toMatchObject({ id, status: 'cancelled', cancel: { party: 'courier', reason: 'no_courier', note: 'كله مشغول', stage: 'preparing' } });
      expect(await row(id)).toMatchObject({ status: 'cancelled', cancel_party: 'courier', cancel_reason: 'no_courier', cancel_note: 'كله مشغول', cancel_stage: 'preparing' });
      expect((await http().get('/v1/me/wallet').set(customer).expect(200)).body.balance).toBe(50);

      const code = String(100000 + id);
      expect(await lastNotice('01554459196')).toMatchObject({ kind: 'order_cancelled', path: `/order/${id}`, body: `اتلغى طلبك #${code}. أي فلوس دفعتها من المحفظة أو بالنقاط رجعتلك` });
      expect(await lastNotice('01000000002')).toMatchObject({ kind: 'order_cancelled_store', body: `اتلغى الطلب #${code}: مفيش مندوب متاح` });
      expect(await lastNotice('01011111111')).toMatchObject({ kind: 'order_cancelled_driver', body: `الطلب #${code} اتلغى، متكملش فيه` });

      const audit = await sql<{ action: string; target_id: number; details: unknown }[]>("SELECT action, target_id, details FROM audit_log WHERE action = 'order.cancel'");
      expect(audit).toEqual([{ action: 'order.cancel', target_id: id, details: { party: 'courier', reason: 'no_courier', note: 'كله مشغول', stage: 'preparing' } }]);

      const shown = (await http().get('/v1/admin/orders?status=cancelled').set(admin).expect(200)).body;
      expect(shown[0]).toMatchObject({ id, cancel: { party: 'courier', reason: 'no_courier', note: 'كله مشغول', stage: 'preparing' } });
      expect(typeof shown[0].cancel.at).toBe('string');
      await http().post(`/v1/admin/orders/${id}/cancel`).set(admin).send({ party: 'courier', reason: 'no_courier' }).expect(409);
    });

    it('not once it was delivered; an order still going shows no cancel', async () => {
      const id = await order();
      expect((await http().get('/v1/admin/orders').set(admin).expect(200)).body[0]).toMatchObject({ id, cancel: null });
      await sql("UPDATE orders SET status = 'delivered' WHERE id = ?", [id]);
      await http().post(`/v1/admin/orders/${id}/cancel`).set(admin).send({ party: 'operations', reason: 'duplicate' }).expect(409).expect(({ body }) => expect(body.code).toBe('ORDER_STATUS'));
    });
  });

  describe('the days the customer opens the app (D1)', () => {
    it('keeps one row a Cairo day, for customers only', async () => {
      await http().post('/v1/me/app-open').set(customer).expect(204);
      await http().post('/v1/me/app-open').set(customer).expect(204);
      await http().post('/v1/me/app-open').set(partner).expect(403);
      await http().post('/v1/me/app-open').expect(401);
      const rows = await sql<{ user_id: number; day: string }[]>("SELECT user_id, DATE_FORMAT(day, '%Y-%m-%d') AS day FROM app_opens");
      expect(rows).toEqual([{ user_id: customerId, day: cairoDay(new Date()) }]);
    });
  });

  describe('can be notified (🔔, D1)', () => {
    it('is a customer with a phone to push to who has not turned notifications off', async () => {
      const [otherId] = (await sql<{ id: number }[]>("SELECT id FROM users WHERE phone = '01554459197'")).map((r) => r.id);
      const flags = async () =>
        Object.fromEntries(((await http().get('/v1/admin/customers').set(admin).expect(200)).body as { id: number; canNotify: boolean }[]).map((c) => [c.id, c.canNotify]));
      expect(await flags()).toEqual({ [customerId]: false, [otherId!]: false });

      await http().post('/v1/me/push-tokens').set(customer).send({ token: 'ExponentPushToken[abc]' }).expect((r) => expect([200, 201, 204]).toContain(r.status));
      expect(await flags()).toEqual({ [customerId]: true, [otherId!]: false });

      await sql('UPDATE users SET notifications_enabled = 0 WHERE id = ?', [customerId]);
      expect((await flags())[customerId]).toBe(false);
      await sql('UPDATE users SET notifications_enabled = 1, disabled_at = NOW() WHERE id = ?', [customerId]);
      expect((await flags())[customerId]).toBe(false);
    });
  });
});
