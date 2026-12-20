import type { INestApplication } from '@nestjs/common';
import type { ResultSetHeader } from 'mysql2/promise';
import sharp from 'sharp';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { createTestApp } from '../utils/app.js';
import { insertStore, linkPartner } from '../utils/catalog.js';
import { insertUser, resetDb, sql } from '../utils/db.js';

const PASSWORD = 'secret123';
type Auth = { Authorization: string };
const SIGNED = /^\/v1\/files\/requests\/[\w-]+\.jpg\?exp=\d+&sig=[0-9a-f]{64}$/;

/** Every chat takes photos both ways, whoever writes first (owner, 2026-12-20). */
describe('photos in every chat, both ways (e2e)', () => {
  let app: INestApplication<App>;
  const http = () => request(app.getHttpServer());
  let png: Buffer;
  let admin: Auth;
  let customer: Auth;
  let driver: Auth;
  let partner: Auth;
  let customerId: number;
  let driverId: number;
  let partnerId: number;
  let order: number;

  const signIn = async (phone: string) => ({
    Authorization: `Bearer ${(await http().post('/v1/auth/login').send({ phone, password: PASSWORD }).expect(201)).body.accessToken}`,
  });
  const upload = async (as: Auth, path: string): Promise<string> =>
    (await http().post(path).set(as).attach('image', png, { filename: 'p.png', contentType: 'image/png' }).expect(201)).body.url;
  const mine = upload;
  const team = (as: Auth) => upload(as, '/v1/admin/support/chats/photos');
  const photosOf = (message: { photos: string[] }) => message.photos;

  beforeAll(async () => {
    app = await createTestApp();
    png = await sharp({ create: { width: 40, height: 40, channels: 3, background: '#F68B1D' } }).png().toBuffer();
  });
  beforeEach(async () => {
    await resetDb();
    await insertUser('admin', '01000000001', PASSWORD);
    customerId = await insertUser('customer', '01554459196', PASSWORD);
    driverId = await insertUser('driver', '01000000003', PASSWORD);
    partnerId = await insertUser('partner', '01000000002', PASSWORD);
    const store = await insertStore({ name: 'شاورما الساقية' });
    await linkPartner(partnerId, store);
    [admin, customer, driver, partner] = await Promise.all(['01000000001', '01554459196', '01000000003', '01000000002'].map(signIn));
    const res = await sql<ResultSetHeader>(
      `INSERT INTO orders (customer_id, store_id, driver_id, request_id, status, mode, note, items_total, delivery_fee, total, payout_option, app_percent, app_share, store_gets, store_from_driver)
       VALUES (?, ?, ?, UUID(), 'out_for_delivery', 'delivery', '', 170, 30, 200, 'app_share', 10, 17, 153, 153)`,
      [customerId, store, driverId],
    );
    order = res.insertId;
  });
  afterAll(async () => {
    await app.close();
  });

  it('customer, store and driver send the team photos, and the team answers each with one', async () => {
    for (const [who, auth] of [
      ['customer', customer],
      ['partner', partner],
      ['driver', driver],
    ] as const) {
      const sent = (await http().post('/v1/me/support/chat/messages').set(auth).send({ text: '', photos: [await mine(auth, '/v1/me/uploads')] }).expect(201)).body;
      expect(photosOf(sent)).toEqual([expect.stringMatching(SIGNED)]);
      const id = (await sql<{ id: number }[]>('SELECT c.id FROM support_chats c JOIN users u ON u.id = c.customer_id WHERE u.role = ?', [who]))[0]!.id;
      const answer = (await http().post(`/v1/admin/support/chats/${id}/messages`).set(admin).send({ text: '', photos: [await team(admin)] }).expect(201)).body;
      expect(photosOf(answer)).toEqual([expect.stringMatching(SIGNED)]);
      const thread = (await http().get('/v1/me/support/chat').set(auth).expect(200)).body;
      expect(thread.messages.map(photosOf)).toEqual([[expect.stringMatching(SIGNED)], [expect.stringMatching(SIGNED)]]);
    }
  });

  it('the team writes first, about an order, with a photo, to its customer, its driver and its store', async () => {
    for (const [userId, auth] of [
      [customerId, customer],
      [driverId, driver],
      [partnerId, partner],
    ] as const) {
      const sent = (await http().post('/v1/admin/support/chats/about').set(admin).send({ userId, orderId: order, text: '', photos: [await team(admin)] }).expect(201)).body;
      expect(photosOf(sent.message)).toEqual([expect.stringMatching(SIGNED)]);
      expect((await http().get('/v1/me/support/chat').set(auth).expect(200)).body.messages[0].photos).toEqual([expect.stringMatching(SIGNED)]);
    }
  });

  it('the customer and the driver send each other photos on their order', async () => {
    await http().post(`/v1/me/orders/${order}/chat`).set(customer).send({ text: '', photos: [await mine(customer, '/v1/me/uploads')] }).expect(201);
    await http().post(`/v1/driver/orders/${order}/chat`).set(driver).send({ text: '', photos: [await mine(driver, '/v1/me/uploads')] }).expect(201);
    const seenByDriver = (await http().get(`/v1/driver/orders/${order}/chat`).set(driver).expect(200)).body;
    const seenByCustomer = (await http().get(`/v1/me/orders/${order}/chat`).set(customer).expect(200)).body;
    for (const thread of [seenByDriver, seenByCustomer]) {
      expect(thread.messages.map((m: { from: string; photos: string[] }) => [m.from, m.photos])).toEqual([
        ['driver', [expect.stringMatching(SIGNED)]],
        ['customer', [expect.stringMatching(SIGNED)]],
      ]);
    }
  });
});
