import type { INestApplication } from '@nestjs/common';
import type { WeekSchedule } from '@tawsela/shared';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { createTestApp } from '../utils/app.js';
import { insertStore } from '../utils/catalog.js';
import { insertUser, resetDb, sql } from '../utils/db.js';

const PASSWORD = 'secret123';
const square = (lat: number, lng: number) => [
  { lat, lng },
  { lat: lat + 0.05, lng },
  { lat: lat + 0.05, lng: lng + 0.05 },
  { lat, lng: lng + 0.05 },
];

const CAIRO = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const clock = (minutes: number) => CAIRO.format(new Date(Date.now() + minutes * 60_000));
/** Every day a 4-hour shift that started 10 minutes ago. */
const everyDay: WeekSchedule = Array.from({ length: 7 }, () => ({ start: clock(-10), end: clock(230) }));

describe('send anything: the form and the zone-to-zone prices (e2e, L7 #18)', () => {
  let app: INestApplication<App>;
  const http = () => request(app.getHttpServer());
  type Auth = { Authorization: string };
  let admin: Auth;
  let customer: Auth;
  let courier: number;
  let hadaqa: number;
  let masalla: number;
  let off: number;
  let requests = 0;
  const signIn = async (phone: string, password = PASSWORD): Promise<Auth> => ({
    Authorization: `Bearer ${(await http().post('/v1/auth/login').send({ phone, password }).expect(201)).body.accessToken}`,
  });
  const nextRequest = () => `00000000-0000-4000-8000-${String(++requests).padStart(12, '0')}`;
  const setPrice = (zoneA: number, zoneB: number, price: number | null) => http().put('/v1/admin/send-prices').set(admin).send({ zoneA, zoneB, price });
  const form = (over: object = {}) => ({
    requestId: nextRequest(),
    from: { zoneId: masalla, text: 'محل الخياطة، شارع الحرية، اسأل عن أم محمد' },
    to: { zoneId: hadaqa, text: 'شارع الجيش، عمارة 12، الدور 3' },
    what: 'documents',
    size: 'large',
    expectedTotal: 60,
    ...over,
  });

  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(async () => {
    await resetDb();
    await insertUser('admin', '01000000001', PASSWORD);
    await insertUser('customer', '01554459196', PASSWORD);
    admin = await signIn('01000000001');
    customer = await signIn('01554459196');
    const zone = async (name: string, lat: number, active = true) =>
      (await http().post('/v1/admin/zones').set(admin).send({ name, polygon: square(lat, 30.8), active }).expect(201)).body.id as number;
    hadaqa = await zone('الحادقة', 29.3);
    masalla = await zone('المسلة', 29.4);
    off = await zone('المقفولة', 29.5, false);
    courier = await insertStore({ name: 'اطلب دليفري', vertical: 'courier' });
    await sql('UPDATE stores SET zone_id = ?, lat = 29.31, lng = 30.81 WHERE id = ?', [hadaqa, courier]);
  });

  it('the admin keeps one price per pair of zones, the same both ways; each change is logged', async () => {
    await http().get('/v1/admin/send-prices').set(customer).expect(403);
    await setPrice(masalla, hadaqa, 35).expect(200);
    await setPrice(hadaqa, hadaqa, 20).expect(200);
    const table = (await setPrice(hadaqa, masalla, 40).expect(200)).body;
    expect(table.zones.map((z: { name: string; active: boolean }) => [z.name, z.active])).toEqual([['الحادقة', true], ['المسلة', true], ['المقفولة', false]]);
    expect(table.prices).toEqual([
      { zoneA: hadaqa, zoneB: hadaqa, price: 20 },
      { zoneA: hadaqa, zoneB: masalla, price: 40 },
    ]);
    await setPrice(hadaqa, hadaqa, -1).expect(400);
    await setPrice(hadaqa, hadaqa, 10_001).expect(400);
    await setPrice(hadaqa, 9999, 10).expect(404);
    expect((await setPrice(hadaqa, hadaqa, null).expect(200)).body.prices).toEqual([{ zoneA: hadaqa, zoneB: masalla, price: 40 }]);
    expect((await http().get('/v1/admin/send-prices').set(admin).expect(200)).body.prices).toHaveLength(1);

    const log = (await http().get('/v1/admin/audit').set(admin).expect(200)).body.entries;
    expect(log[0]).toMatchObject({ action: 'settings.send_price', target: { type: 'settings', name: 'الحادقة ↔ الحادقة' }, details: { price: null } });
    expect(log[1]).toMatchObject({ action: 'settings.send_price', target: { name: 'الحادقة ↔ المسلة' }, details: { price: 40 } });
  });

  it('the form gets the switched-on zones and the prices, and whether the service is open', async () => {
    await setPrice(hadaqa, masalla, 35).expect(200);
    const options = (await http().get('/v1/send/options').set(customer).expect(200)).body;
    expect(options).toEqual({
      open: true,
      zones: [{ id: hadaqa, name: 'الحادقة' }, { id: masalla, name: 'المسلة' }],
      prices: [{ zoneA: hadaqa, zoneB: masalla, price: 35 }],
    });
    await sql('UPDATE stores SET closed_now = true WHERE id = ?', [courier]);
    expect((await http().get('/v1/send/options').set(customer).expect(200)).body.open).toBe(false);
    await sql('UPDATE stores SET closed_now = false, active = false WHERE id = ?', [courier]);
    expect((await http().get('/v1/send/options').set(customer).expect(200)).body.open).toBe(false);
  });

  it('places it at the pair price plus the size extra, straight to the riders, cash at pickup', async () => {
    await setPrice(masalla, hadaqa, 35).expect(200);
    await http().patch('/v1/admin/settings/drivers').set(admin).send({ schedule: everyDay }).expect(200);
    const made = (await http().post('/v1/admin/drivers').set(admin).send({ firstName: 'كريم', lastName: 'سعيد', phone: '01011111111' }).expect(201)).body;
    const driver = await signIn('01011111111', made.password);
    await http().post('/v1/driver/shift/start').set(driver).expect(200);

    const body = form();
    const { order } = (await http().post('/v1/me/send').set(customer).send(body).expect(201)).body;
    const send = {
      from: { zone: 'المسلة', text: 'محل الخياطة، شارع الحرية، اسأل عن أم محمد' },
      to: { zone: 'الحادقة', text: 'شارع الجيش، عمارة 12، الدور 3' },
      what: 'documents',
      size: 'large',
    };
    expect(order).toMatchObject({ status: 'ready', store: { name: 'اطلب دليفري' }, itemsTotal: 0, deliveryFee: 60, total: 60, count: 0, request: null, send });
    // The same tap twice places one order.
    expect((await http().post('/v1/me/send').set(customer).send(body).expect(201)).body.order.id).toBe(order.id);

    const [offer] = (await http().get('/v1/driver/offers').set(driver).expect(200)).body;
    expect(offer).toMatchObject({ id: order.id, store: { name: 'اطلب دليفري', area: 'المسلة' }, area: 'الحادقة', total: 60, deliveryFee: 60, send });
    const taken = (await http().post(`/v1/driver/offers/${order.id}/accept`).set(driver).expect(200)).body;
    expect(taken).toMatchObject({ id: order.id, total: 60, lines: [], send, customer: { phone: '01554459196', address: 'الحادقة، شارع الجيش، عمارة 12، الدور 3' } });

    expect((await http().get(`/v1/me/orders/${order.id}`).set(customer).expect(200)).body).toMatchObject({ send, addressText: 'الحادقة، شارع الجيش، عمارة 12، الدور 3' });
    expect((await http().get('/v1/me/orders').set(customer).expect(200)).body[0]).toMatchObject({ id: order.id, send, names: [] });
    expect((await http().get('/v1/admin/orders').set(admin).expect(200)).body[0]).toMatchObject({ id: order.id, send });
  });

  it('refuses a changed price, a pair without one, a short place, a switched-off zone and a closed service', async () => {
    await setPrice(masalla, hadaqa, 35).expect(200);
    await http().post('/v1/me/send').set(customer).send(form({ expectedTotal: 35 })).expect(409)
      .expect(({ body }) => expect(body.code).toBe('CHECKOUT_TOTAL_CHANGED'));
    await http().post('/v1/me/send').set(customer).send(form({ to: { zoneId: masalla, text: 'شارع الجيش' } })).expect(422)
      .expect(({ body }) => expect(body.code).toBe('SEND_NO_PRICE'));
    await setPrice(masalla, off, 30).expect(200);
    await http().post('/v1/me/send').set(customer).send(form({ to: { zoneId: off, text: 'شارع الجيش' }, size: 'small', expectedTotal: 30 })).expect(422)
      .expect(({ body }) => expect(body.code).toBe('SEND_NO_PRICE'));
    await http().post('/v1/me/send').set(customer).send(form({ from: { zoneId: masalla, text: ' ab ' } })).expect(400);
    await http().post('/v1/me/send').set(customer).send(form({ what: 'gold' })).expect(400);
    await http().post('/v1/me/send').set(customer).send(form({ size: 'huge' })).expect(400);

    await sql('UPDATE stores SET closed_now = true WHERE id = ?', [courier]);
    await http().post('/v1/me/send').set(customer).send(form()).expect(409)
      .expect(({ body }) => expect(body.code).toBe('CART_STORE_CLOSED'));
    await sql('UPDATE stores SET closed_now = false, active = false WHERE id = ?', [courier]);
    await http().post('/v1/me/send').set(customer).send(form()).expect(409)
      .expect(({ body }) => expect(body.code).toBe('SEND_OFF'));
    expect((await http().get('/v1/me/orders').set(customer).expect(200)).body).toEqual([]);
  });
});
