import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import {
  DRIVER_LOCATION_HEADER,
  DRIVER_SOCKET_EVENTS,
  type DriverAccount,
  driverSpotHeader,
  ORDER_SOCKET_EVENTS,
  type DriverOffer,
  type DriverOfferEvent,
  pickupKm,
  type WeekSchedule,
} from '@tawsela/shared';
import { io, type Socket } from 'socket.io-client';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { createTestApp } from '../utils/app.js';
import { insertCategory, insertProduct, insertStore, linkPartner } from '../utils/catalog.js';
import { createConnection } from 'mysql2/promise';
import { insertUser, resetDb, setPermissions, sql } from '../utils/db.js';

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

const CAIRO = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
/** Cairo's "HH:MM" this many minutes from now. */
const clock = (minutes: number) => CAIRO.format(new Date(Date.now() + minutes * 60_000));
/** Every day the same shift, starting `from` minutes from now and lasting 4 hours. */
const everyDay = (from: number): WeekSchedule => Array.from({ length: 7 }, () => ({ start: clock(from), end: clock(from + 240) }));

describe('delivery men: accounts, shifts, offers and steps (e2e, contract §10, §15.1 #5)', () => {
  let app: INestApplication<App>;
  let url: string;
  const http = () => request(app.getHttpServer());
  let admin: { Authorization: string };
  let customer: { Authorization: string };
  let partner: { Authorization: string };
  let store: number;
  let shawarma: number;
  let address: number;
  let requests = 0;
  const sockets: Socket[] = [];

  const signIn = async (phone: string) => ({
    Authorization: `Bearer ${(await http().post('/v1/auth/login').send({ phone, password: PASSWORD }).expect(201)).body.accessToken}`,
  });

  /** A delivery man made by the admin, signed in. */
  async function newDriver(phone: string, firstName = 'كريم'): Promise<{ id: number; auth: { Authorization: string } }> {
    const res = await http().post('/v1/admin/drivers').set(admin).send({ firstName, lastName: 'سعيد', phone }).expect(201);
    const auth = {
      Authorization: `Bearer ${(await http().post('/v1/auth/login').send({ phone, password: res.body.password }).expect(201)).body.accessToken}`,
    };
    return { id: res.body.account.id, auth };
  }

  const setWeek = (schedule: WeekSchedule) => http().patch('/v1/admin/settings/drivers').set(admin).send({ schedule }).expect(200);

  /** The customer orders 2 × شاورما فراخ (85); the store accepts it, so it is offered. */
  async function acceptedOrder(): Promise<number> {
    const { cart } = (await http().post('/v1/me/cart/lines').set(customer).send({ productId: shawarma, quantity: 2, optionIds: [], removedIngredientIds: [] }).expect(201)).body;
    await http().patch('/v1/me/cart').set(customer).send({ cartId: cart.id, mode: 'delivery', note: '' }).expect(200);
    const bill = (await http().post('/v1/me/checkout/quote').set(customer).send({ cartId: cart.id, addressId: address }).expect(200)).body;
    const requestId = `00000000-0000-4000-8000-${String(++requests).padStart(12, '0')}`;
    const placed = await http()
      .post('/v1/me/orders')
      .set(customer)
      .send({ addressId: address, cartId: bill.cartId, slot: null, expectedTotal: bill.total, requestId })
      .expect(201);
    const id = placed.body.order.id;
    await http().post(`/v1/partner/orders/${id}/accept`).set(partner).expect(200);
    return id;
  }

  async function connect(auth: { Authorization: string } | null): Promise<Socket> {
    const socket = io(url, { transports: ['websocket'], reconnection: false, auth: auth ? { token: auth.Authorization.slice(7) } : {} });
    sockets.push(socket);
    await new Promise<void>((resolve, reject) => {
      socket.once('ready', () => resolve());
      socket.once('disconnect', () => reject(new Error('refused')));
      socket.once('connect_error', reject);
    });
    return socket;
  }

  const startShift = (auth: { Authorization: string }) => http().post('/v1/driver/shift/start').set(auth);
  const offers = async (auth: { Authorization: string }): Promise<DriverOffer[]> => (await http().get('/v1/driver/offers').set(auth).expect(200)).body;

  beforeAll(async () => {
    app = await createTestApp();
    await app.listen(0, '127.0.0.1');
    url = `http://127.0.0.1:${((app.getHttpServer() as unknown as Server).address() as AddressInfo).port}`;
  });
  beforeEach(async () => {
    await resetDb();
    await insertUser('admin', '01000000001', PASSWORD);
    await insertUser('customer', '01554459196', PASSWORD);
    admin = await signIn('01000000001');
    customer = await signIn('01554459196');
    const fayoum = (await http().post('/v1/admin/zones').set(admin).send({ name: 'الفيوم', polygon: FAYOUM, active: true }).expect(201)).body.id;
    store = await insertStore({ name: 'شاورما الساقية' });
    await sql("UPDATE stores SET zone_id = ?, lat = 29.3, lng = 30.82, payout_option = 'app_share', app_percent = 10 WHERE id = ?", [fayoum, store]);
    shawarma = await insertProduct(store, await insertCategory(store), 'شاورما فراخ', 85);
    await linkPartner(await insertUser('partner', '01000000002', PASSWORD), store);
    partner = await signIn('01000000002');
    address = (await http().post('/v1/me/addresses').set(customer).send(ADDRESS).expect(201)).body.id;
  });
  afterEach(() => {
    for (const s of sockets.splice(0)) s.disconnect();
  });
  afterAll(async () => {
    await app.close();
  });

  it('the admin makes, lists, resets and disables delivery men; only admins may', async () => {
    const made = await http().post('/v1/admin/drivers').set(admin).send({ firstName: 'كريم', lastName: 'سعيد', phone: '01011111111' }).expect(201);
    expect(made.body.password).toMatch(/\S{8,}/);
    expect(made.body.account).toMatchObject({ role: 'driver', firstName: 'كريم', onShift: false, blockedUntil: null, schedule: null });
    await http().post('/v1/admin/drivers').set(admin).send({ firstName: 'تاني', phone: '01011111111' }).expect(409);
    await http().post('/v1/auth/login').send({ phone: '01011111111', password: made.body.password }).expect(201);

    const id = made.body.account.id;
    const list: DriverAccount[] = (await http().get('/v1/admin/drivers?q=كريم').set(admin).expect(200)).body;
    expect(list.map((d) => d.id)).toEqual([id]);
    expect((await http().get('/v1/admin/drivers?q=nobody').set(admin).expect(200)).body).toEqual([]);

    const reset = (await http().post(`/v1/admin/drivers/${id}/password`).set(admin).expect(201)).body.password;
    await http().post('/v1/auth/login').send({ phone: '01011111111', password: made.body.password }).expect(401);
    await http().post('/v1/auth/login').send({ phone: '01011111111', password: reset }).expect(201);

    expect((await http().patch(`/v1/admin/drivers/${id}`).set(admin).send({ disabled: true }).expect(200)).body.disabled).toBe(true);
    await http().post('/v1/auth/login').send({ phone: '01011111111', password: reset }).expect(403);
    await http().post(`/v1/admin/drivers/${await insertUser('customer', '01022222222', PASSWORD)}/password`).set(admin).expect(404);

    await http().get('/v1/admin/drivers').set(partner).expect(403);
    await http().get('/v1/driver/shift').set(customer).expect(403);
    const actions = await sql<{ action: string }[]>('SELECT action FROM audit_log ORDER BY id');
    expect(actions.map((a) => a.action)).toEqual(expect.arrayContaining(['driver.create', 'driver.password', 'driver.disable']));
  });

  it('the admin deletes a delivery man: his details go, he is signed out, his old orders stay without his name (S8 b)', async () => {
    const { id, auth } = await newDriver('01011111111');
    await sql("INSERT INTO push_tokens (user_id, token) VALUES (?, 'ExponentPushToken[driver]')", [id]);
    await http().delete(`/v1/admin/drivers/${id}`).set(partner).expect(403);
    await http().delete(`/v1/admin/drivers/${await insertUser('customer', '01022222222', PASSWORD)}`).set(admin).expect(404);
    const log = async () => (await http().get('/v1/admin/audit').set(admin).expect(200)).body.entries[0];
    await http().delete(`/v1/admin/drivers/${id}`).set(admin).expect(204);
    expect(await log()).toMatchObject({ action: 'driver.delete', target: { type: 'account', id, name: 'كريم سعيد' } });
    await http().get('/v1/driver/shift').set(auth).expect(401);
    expect(await sql('SELECT phone, first_name, last_name, email, password_hash, deleted_at IS NOT NULL AS gone FROM users WHERE id = ?', [id])).toEqual([
      { phone: `deleted-${id}`, first_name: '', last_name: '', email: null, password_hash: '', gone: 1 },
    ]);
    expect(await sql('SELECT id FROM push_tokens WHERE user_id = ?', [id])).toEqual([]);
    expect((await http().get('/v1/admin/drivers').set(admin).expect(200)).body).toEqual([]);
    // The number is free for a new account.
    await http().post('/v1/admin/drivers').set(admin).send({ firstName: 'تاني', phone: '01011111111' }).expect(201);
    await http().delete(`/v1/admin/drivers/${id}`).set(admin).expect(404);
  });

  it('a delivery man with an order not yet delivered is not deleted; a disabled one is not assigned (review fix)', async () => {
    await setWeek(everyDay(10));
    const busy = await newDriver('01011111111');
    await startShift(busy.auth).expect(200);
    const order = await acceptedOrder();
    await http().post(`/v1/admin/orders/${order}/driver`).set(admin).send({ driverId: busy.id }).expect(204);
    await http()
      .delete(`/v1/admin/drivers/${busy.id}`)
      .set(admin)
      .expect(409)
      .expect(({ body }) => expect(body.code).toBe('DRIVER_HAS_ORDERS'));
    // Nothing changed: still signed in, still on the order.
    expect((await http().get(`/v1/driver/orders/${order}`).set(busy.auth).expect(200)).body.id).toBe(order);
    await sql("UPDATE orders SET status = 'delivered' WHERE id = ?", [order]);
    await http().delete(`/v1/admin/drivers/${busy.id}`).set(admin).expect(204);

    const off = await newDriver('01033333333');
    await http().patch(`/v1/admin/drivers/${off.id}`).set(admin).send({ disabled: true }).expect(200);
    await http().post(`/v1/admin/orders/${await acceptedOrder()}/driver`).set(admin).send({ driverId: off.id }).expect(404);
  });

  it('starts a shift from 30 minutes before it until 15 after; extends 3 times; ends', async () => {
    const { auth } = await newDriver('01011111111');
    const defaults = (await http().get('/v1/admin/settings/drivers').set(admin).expect(200)).body;
    expect(defaults).toMatchObject({ startEarlyMinutes: 30, startLateMinutes: 15, extendMinutes: 60, extendMax: 3, offerSeconds: 60, skipWarn: 2, skipBlock: 3, blockMinutes: 15 });
    expect(defaults.schedule).toEqual([null, null, null, null, null, null, null]);
    expect((await http().get('/v1/driver/shift').set(auth).expect(200)).body).toMatchObject({ status: 'off', shift: null, canStart: false });
    await startShift(auth).expect(409, /SHIFT_NOT_OPEN/);

    // In an hour: the button is still locked.
    await setWeek(everyDay(60));
    expect((await http().get('/v1/driver/shift').set(auth).expect(200)).body).toMatchObject({ status: 'off', canStart: false });
    await startShift(auth).expect(409);

    // In 20 minutes: it is open.
    const week = everyDay(20);
    await setWeek(week);
    const before = (await http().get('/v1/driver/shift').set(auth).expect(200)).body;
    expect(before).toMatchObject({ status: 'off', canStart: true, week });
    const on = (await startShift(auth).expect(200)).body;
    expect(on).toMatchObject({ status: 'on', extensionsLeft: 3, endsAt: before.shift.endsAt });

    const ends = new Date(on.endsAt).getTime();
    for (const left of [2, 1, 0]) {
      expect((await http().post('/v1/driver/shift/extend').set(auth).expect(200)).body.extensionsLeft).toBe(left);
    }
    const extended = (await http().get('/v1/driver/shift').set(auth).expect(200)).body;
    expect(new Date(extended.endsAt).getTime() - ends).toBe(3 * 60 * 60_000);
    await http().post('/v1/driver/shift/extend').set(auth).expect(409, /EXTEND_LIMIT/);

    // Ended: the shift he worked does not start again; the next is tomorrow's.
    expect((await http().post('/v1/driver/shift/end').set(auth).expect(200)).body).toMatchObject({ status: 'off', canStart: false });
    const next = (await http().get('/v1/driver/shift').set(auth).expect(200)).body;
    expect(new Date(next.shift.startsAt).getTime() - new Date(before.shift.startsAt).getTime()).toBe(24 * 60 * 60_000);
    await http().post('/v1/driver/shift/end').set(auth).expect(409, /NOT_ON_SHIFT/);
  });

  it('late: only the admin starts it; his own week replaces the global one', async () => {
    const late = await newDriver('01011111111');
    const own = await newDriver('01033333333', 'سامح');
    await setWeek(everyDay(-20));
    expect((await http().get('/v1/driver/shift').set(late.auth).expect(200)).body).toMatchObject({ status: 'off', canStart: false });
    await startShift(late.auth).expect(409);
    expect((await http().post(`/v1/admin/drivers/${late.id}/shift`).set(admin).expect(200)).body.onShift).toBe(true);
    expect((await http().get('/v1/driver/shift').set(late.auth).expect(200)).body.status).toBe('on');

    await http()
      .put(`/v1/admin/drivers/${own.id}/schedule`)
      .set(admin)
      .send({ schedule: [{ start: '25:00', end: '02:00' }] })
      .expect(400);
    expect((await http().put(`/v1/admin/drivers/${own.id}/schedule`).set(admin).send({ schedule: everyDay(10) }).expect(200)).body.schedule).toEqual(everyDay(10));
    await startShift(own.auth).expect(200);
    await http().put(`/v1/admin/drivers/${own.id}/schedule`).set(admin).send({ schedule: null }).expect(200);
    await http().put(`/v1/admin/drivers/${own.id}/schedule`).set(admin).send({}).expect(400);
    await http().patch('/v1/admin/settings/drivers').set(admin).send({ schedule: [null] }).expect(400);
  });

  it('every working man sees a new order at once; the first to accept takes it', async () => {
    await setWeek(everyDay(10));
    const a = await newDriver('01011111111');
    const b = await newDriver('01022222222', 'سامح');
    const off = await newDriver('01033333333', 'هاني');
    await startShift(a.auth).expect(200);
    await startShift(b.auth).expect(200);
    // The customer hears their own order's captain arrive (§8.8), never offers.
    const shopper = await connect(customer);
    const shopperHeard: string[] = [];
    shopper.onAny((event: string) => shopperHeard.push(event));
    const [sa, sb] = [await connect(a.auth), await connect(b.auth)];
    const heardA = new Promise((resolve) => sa.once(DRIVER_SOCKET_EVENTS.offer, resolve));
    const heardB = new Promise((resolve) => sb.once(DRIVER_SOCKET_EVENTS.offer, resolve));

    const id = await acceptedOrder();
    // The event carries the offer itself, as the list answers it, so no phone asks for it (load test 11).
    const told = (await heardA) as DriverOfferEvent;
    expect(told).toMatchObject({ id, offer: { id, pickupKm: null } });
    expect([told.offer]).toEqual(await offers(a.auth));
    expect(told).toHaveProperty('pickup');
    expect(JSON.stringify(told)).not.toContain('01554459196');
    await heardB;
    // The customer's tip (L3 #8) is in the cash he collects.
    await sql('UPDATE orders SET tip = 15 WHERE id = ?', [id]);
    const [offer] = await offers(a.auth);
    expect(offer).toMatchObject({ id, code: String(100000 + id), store: { name: 'شاورما الساقية', area: 'الفيوم' }, area: 'الفيوم', count: 2, itemsTotal: 170, storeFromDriver: 153 });
    expect(offer!.total).toBe(170 + offer!.deliveryFee + 15);
    expect(JSON.stringify(offer)).not.toContain('01554459196');
    expect(await offers(off.auth)).toEqual([]);
    await http().post(`/v1/driver/offers/${id}/accept`).set(off.auth).expect(409, /NOT_ON_SHIFT/);

    const gone = new Promise((resolve) => sb.once(DRIVER_SOCKET_EVENTS.offerGone, resolve));
    const results = await Promise.all([a, b].map((d) => http().post(`/v1/driver/offers/${id}/accept`).set(d.auth)));
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    const winner = results[0]!.status === 200 ? a : b;
    expect(results.find((r) => r.status === 409)!.body.code).toBe('OFFER_TAKEN');
    expect(results.find((r) => r.status === 200)!.body).toMatchObject({ tip: 15, total: 170 + offer!.deliveryFee + 15 });
    expect(await gone).toEqual({ id });
    expect(await offers(a.auth)).toEqual([]);
    await expect.poll(() => shopperHeard).toContain(ORDER_SOCKET_EVENTS.status);
    expect(shopperHeard).not.toContain(DRIVER_SOCKET_EVENTS.offer);

    expect((await http().get(`/v1/partner/orders/${id}`).set(partner).expect(200)).body.driver).toEqual(
      winner === a ? { name: 'كريم سعيد', phone: '01011111111' } : { name: 'سامح سعيد', phone: '01022222222' },
    );
    const [row] = (await http().get('/v1/admin/orders?status=preparing').set(admin).expect(200)).body;
    expect(row).toMatchObject({ hasDriver: true, driver: { id: winner.id }, deliveredBy: 'platform' });
  });

  it('a new offer is told only to the men who may take it: not off shift, not blocked (load test 11)', async () => {
    await setWeek(everyDay(10));
    const on = await newDriver('01011111111');
    const blocked = await newDriver('01022222222', 'سامح');
    const off = await newDriver('01033333333', 'هاني');
    await startShift(on.auth).expect(200);
    await startShift(blocked.auth).expect(200);
    await sql('UPDATE drivers SET blocked_until = DATE_ADD(UTC_TIMESTAMP(), INTERVAL 10 MINUTE) WHERE user_id = ?', [blocked.id]);
    const heard: string[] = [];
    for (const [name, who] of Object.entries({ on, blocked, off })) {
      const socket = await connect(who.auth);
      socket.on(DRIVER_SOCKET_EVENTS.offer, () => heard.push(name));
      // Told to every man: once it is here, an offer sent before it would be too.
      socket.on(DRIVER_SOCKET_EVENTS.offerGone, () => heard.push(`${name} gone`));
    }
    const id = await acceptedOrder();
    await http().post(`/v1/driver/offers/${id}/accept`).set(on.auth).expect(200);
    await expect.poll(() => heard.filter((h) => h.endsWith('gone')).sort()).toEqual(['blocked gone', 'off gone', 'on gone']);
    expect(heard.filter((h) => !h.endsWith('gone'))).toEqual(['on']);
  });

  it('an offer cancelled before anyone took it leaves the phones at once (load test 11)', async () => {
    await setWeek(everyDay(10));
    const a = await newDriver('01011111111');
    await startShift(a.auth).expect(200);
    const socket = await connect(a.auth);
    const gone = new Promise((resolve) => socket.once(DRIVER_SOCKET_EVENTS.offerGone, resolve));
    const id = await acceptedOrder();
    await http().post(`/v1/admin/orders/${id}/cancel`).set(admin).send({ party: 'courier', reason: 'no_courier' }).expect(200);
    expect(await gone).toEqual({ id });
  });

  it('an accept waiting for the order does not give it to a man disabled meanwhile (review: accept vs delete)', async () => {
    await setWeek(everyDay(10));
    const a = await newDriver('01011111111');
    await startShift(a.auth).expect(200);
    const id = await acceptedOrder();
    // Another transaction holds the order, so his accept waits for it, past his sign-in check.
    const holder = await createConnection({ uri: process.env.DATABASE_URL! });
    try {
      await holder.beginTransaction();
      await holder.query('SELECT id FROM orders WHERE id = ? FOR UPDATE', [id]);
      const accepting = http().post(`/v1/driver/offers/${id}/accept`).set(a.auth).then((r) => r);
      await new Promise((r) => setTimeout(r, 500));
      // Meanwhile the admin disables him (as deleting does first).
      await sql('UPDATE users SET disabled_at = NOW() WHERE id = ?', [a.id]);
      await holder.rollback();
      const res = await accepting;
      expect(res.status).toBe(409);
      expect((await sql<{ driver_id: number | null }[]>('SELECT driver_id FROM orders WHERE id = ?', [id]))[0]!.driver_id).toBeNull();
    } finally {
      await holder.end();
    }
  });

  it('with his spot, each offer says how far its pickup is and the nearest come first; without it, oldest first (store review R6)', async () => {
    await setWeek(everyDay(10));
    const { auth } = await newDriver('01011111111');
    await startShift(auth).expect(200);
    const [far, near, unknown] = [await acceptedOrder(), await acceptedOrder(), await acceptedOrder()];
    // The same customer's orders, moved to a store next to him and to one with no map point.
    const nearStore = await insertStore({ name: 'كشري التحرير' });
    const pinless = await insertStore({ name: 'فطاطري' });
    await sql('UPDATE stores SET lat = 29.321, lng = 30.837 WHERE id = ?', [nearStore]);
    await sql('UPDATE stores SET lat = NULL, lng = NULL WHERE id = ?', [pinless]);
    await sql('UPDATE orders SET store_id = ? WHERE id = ?', [nearStore, near]);
    await sql('UPDATE orders SET store_id = ? WHERE id = ?', [pinless, unknown]);

    const spot = { lat: 29.3205, lng: 30.8364 };
    const located: DriverOffer[] = (await http().get('/v1/driver/offers').set(auth).set(DRIVER_LOCATION_HEADER, driverSpotHeader(spot)).expect(200)).body;
    expect(located.map((o) => [o.id, o.pickupKm])).toEqual([
      [near, pickupKm(spot, { lat: 29.321, lng: 30.837 })],
      [far, pickupKm(spot, { lat: 29.3, lng: 30.82 })],
      [unknown, null],
    ]);
    expect(located[0]!.pickupKm).toBeLessThan(0.5);
    expect(located[1]!.pickupKm).toBeGreaterThan(2);

    for (const header of [undefined, 'nowhere', '95,30']) {
      const req = http().get('/v1/driver/offers').set(auth);
      const plain: DriverOffer[] = (await (header ? req.set(DRIVER_LOCATION_HEADER, header) : req).expect(200)).body;
      expect(plain.map((o) => [o.id, o.pickupKm])).toEqual([
        [far, null],
        [near, null],
        [unknown, null],
      ]);
    }
  });

  it('with his spot, the nearest offer comes first even behind 50 older ones (review: nearest before the list’s limit)', async () => {
    await setWeek(everyDay(10));
    const { auth } = await newDriver('01011111111');
    await startShift(auth).expect(200);
    const far = await acceptedOrder();
    // 50 more copies of the far order, all older than the near one.
    const cols = (await sql<{ Field: string }[]>('SHOW COLUMNS FROM orders')).map((c) => c.Field).filter((c) => c !== 'id');
    const copy = cols.map((c) => (c === 'request_id' ? 'UUID()' : `\`${c}\``)).join(', ');
    for (let i = 0; i < 50; i++) await sql(`INSERT INTO orders (${cols.map((c) => `\`${c}\``).join(', ')}) SELECT ${copy} FROM orders WHERE id = ?`, [far]);
    const near = await acceptedOrder();
    const nearStore = await insertStore({ name: 'كشري التحرير' });
    await sql('UPDATE stores SET lat = 29.321, lng = 30.837 WHERE id = ?', [nearStore]);
    await sql('UPDATE orders SET store_id = ? WHERE id = ?', [nearStore, near]);

    const spot = driverSpotHeader({ lat: 29.3205, lng: 30.8364 });
    const located: DriverOffer[] = (await http().get('/v1/driver/offers').set(auth).set(DRIVER_LOCATION_HEADER, spot).expect(200)).body;
    expect(located).toHaveLength(50);
    expect(located[0]!.id).toBe(near);
    // Without his spot: the 50 oldest, as before.
    const plain: DriverOffer[] = (await http().get('/v1/driver/offers').set(auth).expect(200)).body;
    expect(plain.map((o) => o.id)).not.toContain(near);
  });

  it('skips in a row: a warning after 2, a 15-minute block after 3; a delivery starts the count again, an accept does not', async () => {
    await setWeek(everyDay(10));
    const { auth } = await newDriver('01011111111');
    await startShift(auth).expect(200);
    const ids = [await acceptedOrder(), await acceptedOrder(), await acceptedOrder(), await acceptedOrder(), await acceptedOrder()];
    const skip = (id: number) => http().post(`/v1/driver/offers/${id}/skip`).set(auth).expect(200);

    expect((await skip(ids[0]!)).body).toMatchObject({ outcome: null, skipsInRow: 1 });
    expect((await skip(ids[0]!)).body).toMatchObject({ outcome: null, skipsInRow: 1 });
    expect((await offers(auth)).map((o) => o.id)).toEqual(ids.slice(1));
    // Accepting alone keeps the count, or accepting and giving back would never bring a pause (owner, 2026-12-31).
    await http().post(`/v1/driver/offers/${ids[1]}/accept`).set(auth).expect(200);
    expect((await http().get('/v1/driver/shift').set(auth).expect(200)).body.skipsInRow).toBe(1);
    for (const step of ['arrived', 'out', 'delivered']) await http().post(`/v1/driver/orders/${ids[1]}/${step}`).set(auth).expect(200);
    expect((await http().get('/v1/driver/shift').set(auth).expect(200)).body.skipsInRow).toBe(0);
    expect((await skip(ids[2]!)).body).toMatchObject({ outcome: null, skipsInRow: 1 });
    expect((await skip(ids[3]!)).body).toMatchObject({ outcome: 'warn', skipsInRow: 2 });
    const blocked = (await skip(ids[4]!)).body;
    expect(blocked).toMatchObject({ outcome: 'block', skipsInRow: 0 });
    expect(new Date(blocked.blockedUntil).getTime() - Date.now()).toBeGreaterThan(14 * 60_000);

    const another = await acceptedOrder();
    expect(await offers(auth)).toEqual([]);
    await http().post(`/v1/driver/offers/${another}/accept`).set(auth).expect(409, /DRIVER_BLOCKED/);
    expect((await http().get('/v1/driver/shift').set(auth).expect(200)).body.blockedUntil).toBe(blocked.blockedUntil);
  });

  describe('refusals and the acceptance rate (owner, 2026-12-31)', () => {
    const state = async (auth: { Authorization: string }) => (await http().get('/v1/driver/shift').set(auth).expect(200)).body;
    const ignore = (auth: { Authorization: string }, id: number) => http().post(`/v1/driver/offers/${id}/ignore`).set(auth);
    const accept = (auth: { Authorization: string }, id: number) => http().post(`/v1/driver/offers/${id}/accept`).set(auth).expect(200);
    const giveBack = (auth: { Authorization: string }, id: number) => http().post(`/v1/driver/orders/${id}/give-back`).set(auth);
    async function working(phone: string, name?: string) {
      const who = await newDriver(phone, name);
      await startShift(who.auth).expect(200);
      return who;
    }

    it('an ignored offer counts once and stays open to him; one someone took never counts', async () => {
      await setWeek(everyDay(10));
      const me = await working('01011111111');
      const other = await working('01022222222', 'سامح');
      const [a, b] = [await acceptedOrder(), await acceptedOrder()];
      expect((await state(me.auth)).acceptance).toEqual({ accepted: 0, refused: 0, rate: null });

      expect((await ignore(me.auth, a).expect(200)).body).toMatchObject({ outcome: null, skipsInRow: 1 });
      expect((await ignore(me.auth, a).expect(200)).body).toMatchObject({ outcome: null, skipsInRow: 1 });
      expect((await offers(me.auth)).map((o) => o.id)).toEqual([a, b]);
      expect((await state(me.auth)).acceptance).toEqual({ accepted: 0, refused: 1, rate: 0 });

      await accept(other.auth, b);
      expect((await ignore(me.auth, b).expect(200)).body).toMatchObject({ outcome: null, skipsInRow: 1 });
      // Skipping what he ignored hides it, and is the same refusal.
      expect((await http().post(`/v1/driver/offers/${a}/skip`).set(me.auth).expect(200)).body).toMatchObject({ skipsInRow: 1 });
      expect(await offers(me.auth)).toEqual([]);
      expect((await state(me.auth)).acceptance).toEqual({ accepted: 0, refused: 1, rate: 0 });
    });

    it('ignoring never counts off shift or while he carries an order; accepting later turns it into an accept', async () => {
      await setWeek(everyDay(10));
      const me = await working('01011111111');
      const off = await newDriver('01022222222', 'سامح');
      const [a, b] = [await acceptedOrder(), await acceptedOrder()];
      expect((await ignore(off.auth, a).expect(200)).body).toMatchObject({ outcome: null, skipsInRow: 0 });
      await ignore(me.auth, a).expect(200);
      await accept(me.auth, a);
      expect((await state(me.auth)).acceptance).toEqual({ accepted: 1, refused: 0, rate: 100 });
      expect((await ignore(me.auth, b).expect(200)).body).toMatchObject({ outcome: null, skipsInRow: 1 });
      expect((await state(me.auth)).acceptance).toEqual({ accepted: 1, refused: 0, rate: 100 });
    });

    it('three refusals of any kind in a row pause him', async () => {
      await setWeek(everyDay(10));
      const me = await working('01011111111');
      const ids = [await acceptedOrder(), await acceptedOrder(), await acceptedOrder()];
      await ignore(me.auth, ids[0]!).expect(200);
      expect((await http().post(`/v1/driver/offers/${ids[1]}/skip`).set(me.auth).expect(200)).body).toMatchObject({ outcome: 'warn', skipsInRow: 2 });
      await accept(me.auth, ids[2]!);
      const back = (await giveBack(me.auth, ids[2]!).expect(200)).body;
      expect(back).toMatchObject({ outcome: 'block', skipsInRow: 0, blockedUntil: expect.any(String) });
      expect(await state(me.auth)).toMatchObject({ blockedUntil: back.blockedUntil, acceptance: { accepted: 0, refused: 3, rate: 0 } });
    });

    it('gives back an order before he leaves with it: the others are offered it again, he is not', async () => {
      await setWeek(everyDay(10));
      const me = await working('01011111111');
      const other = await working('01022222222', 'سامح');
      const id = await acceptedOrder();
      await accept(me.auth, id);
      await http().post(`/v1/driver/orders/${id}/arrived`).set(me.auth).expect(200);
      expect((await http().get(`/v1/driver/orders/${id}`).set(me.auth).expect(200)).body.canGiveBack).toBe(true);
      await giveBack(other.auth, id).expect(404);

      const socket = await connect(other.auth);
      const heard = new Promise((resolve) => socket.once(DRIVER_SOCKET_EVENTS.offer, resolve));
      expect((await giveBack(me.auth, id).expect(200)).body).toMatchObject({ outcome: null, skipsInRow: 1 });
      expect(await heard).toMatchObject({ id });
      expect(await sql('SELECT status, driver_id, taken_at, driver_fee, at_store_at FROM orders WHERE id = ?', [id])).toEqual([
        { status: 'preparing', driver_id: null, taken_at: null, driver_fee: null, at_store_at: null },
      ]);
      expect(await offers(me.auth)).toEqual([]);
      expect((await offers(other.auth)).map((o) => o.id)).toEqual([id]);
      await http().get(`/v1/driver/orders/${id}`).set(me.auth).expect(404);
      await giveBack(me.auth, id).expect(404);

      await accept(other.auth, id);
      for (const step of ['arrived', 'out']) await http().post(`/v1/driver/orders/${id}/${step}`).set(other.auth).expect(200);
      expect((await http().get(`/v1/driver/orders/${id}`).set(other.auth).expect(200)).body.canGiveBack).toBe(false);
      await giveBack(other.auth, id).expect(409, /ORDER_STATUS/);
    });

    it('an order the admin gave him does not count, and only the admin moves it', async () => {
      await setWeek(everyDay(10));
      const me = await working('01011111111');
      const id = await acceptedOrder();
      await http().post(`/v1/admin/orders/${id}/driver`).set(admin).send({ driverId: me.id }).expect(204);
      expect((await http().get(`/v1/driver/orders/${id}`).set(me.auth).expect(200)).body.canGiveBack).toBe(false);
      await giveBack(me.auth, id).expect(409, /ORDER_ASSIGNED/);
      expect((await state(me.auth)).acceptance).toEqual({ accepted: 0, refused: 0, rate: null });
      const [row] = (await http().get('/v1/admin/drivers').set(admin).expect(200)).body as DriverAccount[];
      expect(row!.acceptance).toEqual({ accepted: 0, refused: 0, rate: null });
    });

    it('the admin sees each man\'s rate', async () => {
      await setWeek(everyDay(10));
      const me = await working('01011111111');
      const ids = [await acceptedOrder(), await acceptedOrder(), await acceptedOrder()];
      await http().post(`/v1/driver/offers/${ids[0]}/skip`).set(me.auth).expect(200);
      await accept(me.auth, ids[1]!);
      await accept(me.auth, ids[2]!);
      const [row] = (await http().get('/v1/admin/drivers').set(admin).expect(200)).body as DriverAccount[];
      expect(row!.acceptance).toEqual({ accepted: 2, refused: 1, rate: 67 });
    });
  });

  it('red zones: the last hour of orders by where their stores are, with nothing about them (owner, 2026-12-31)', async () => {
    const { auth } = await newDriver('01011111111');
    const heat = async () => (await http().get('/v1/driver/heat').set(auth).expect(200)).body;
    expect(await heat()).toEqual([]);
    await http().get('/v1/driver/heat').set(customer).expect(403);

    const id = await acceptedOrder();
    const zones = await heat();
    expect(zones).toEqual([{ level: 1, corners: expect.any(Array) }]);
    expect(zones[0].corners).toHaveLength(6);
    await acceptedOrder();
    await acceptedOrder();
    expect((await heat()).map((z: { level: number }) => z.level)).toEqual([2]);

    // Cancelled, picked up by the customer, brought by the store itself, or older than an hour: not work for him.
    for (const change of ["status = 'cancelled'", "mode = 'pickup'", 'created_at = UTC_TIMESTAMP() - INTERVAL 1 DAY']) {
      await sql(`UPDATE orders SET ${change} WHERE id = ?`, [id]);
      expect((await heat()).map((z: { level: number }) => z.level)).toEqual([1]);
      await sql("UPDATE orders SET status = 'preparing', mode = 'delivery', created_at = UTC_TIMESTAMP() WHERE id = ?", [id]);
    }
    await sql("UPDATE stores SET delivered_by = 'store' WHERE id = ?", [store]);
    expect(await heat()).toEqual([]);
  });

  it('his steps: at the store, out once ready, delivered; only his own order', async () => {
    await setWeek(everyDay(10));
    const me = await newDriver('01011111111');
    const other = await newDriver('01022222222', 'سامح');
    await startShift(me.auth).expect(200);
    const id = await acceptedOrder();
    await http().post(`/v1/driver/offers/${id}/accept`).set(me.auth).expect(200);
    const socket = await connect(me.auth);

    const details = (await http().get(`/v1/driver/orders/${id}`).set(me.auth).expect(200)).body;
    expect(details).toMatchObject({
      status: 'preparing',
      atStore: false,
      store: { name: 'شاورما الساقية', area: 'الفيوم', location: { lat: 29.3, lng: 30.82 } },
      customer: { name: 'Test customer', phone: '01554459196', address: expect.stringContaining('شارع 2') },
      count: 2,
      itemsTotal: 170,
      storeFromDriver: 153,
    });
    expect(details.lines).toEqual([expect.objectContaining({ name: 'شاورما فراخ', quantity: 2, unitPrice: 85 })]);
    // His own earning (owner 2026-12-22): the customer's fee without a rule of his, else what was set when he took it.
    expect(details.earning).toBe(details.deliveryFee);
    await sql('UPDATE orders SET driver_fee = 22.5 WHERE id = ?', [id]);
    expect((await http().get(`/v1/driver/orders/${id}`).set(me.auth).expect(200)).body.earning).toBe(22.5);
    await http().get(`/v1/driver/orders/${id}`).set(other.auth).expect(404);
    await http().post(`/v1/driver/orders/${id}/arrived`).set(other.auth).expect(404);
    await http().post(`/v1/driver/orders/${id}/fly`).set(me.auth).expect(404);

    await http().post(`/v1/driver/orders/${id}/out`).set(me.auth).expect(409, /ORDER_STATUS/);
    expect((await http().post(`/v1/driver/orders/${id}/arrived`).set(me.auth).expect(200)).body.atStore).toBe(true);
    const told = new Promise((resolve) => socket.once(DRIVER_SOCKET_EVENTS.order, resolve));
    await http().post(`/v1/partner/orders/${id}/ready`).set(partner).expect(200);
    expect(await told).toEqual({ id });
    expect((await http().post(`/v1/driver/orders/${id}/out`).set(me.auth).expect(200)).body.status).toBe('out_for_delivery');
    expect((await http().get('/v1/driver/orders').set(me.auth).expect(200)).body.map((o: { id: number }) => o.id)).toEqual([id]);
    expect((await http().post(`/v1/driver/orders/${id}/delivered`).set(me.auth).expect(200)).body.status).toBe('delivered');
    expect((await http().get('/v1/driver/orders').set(me.auth).expect(200)).body).toEqual([]);
    const events = await sql<{ status: string; by_user_id: number }[]>('SELECT status, by_user_id FROM order_events WHERE order_id = ? ORDER BY id', [id]);
    expect(events.slice(-2)).toEqual([
      { status: 'out_for_delivery', by_user_id: me.id },
      { status: 'delivered', by_user_id: me.id },
    ]);
  });

  it('he leaves while the store still prepares: the store hears and is told, and its تم التجهيز comes too late (B4)', async () => {
    await setWeek(everyDay(10));
    const me = await newDriver('01011111111');
    await startShift(me.auth).expect(200);
    const id = await acceptedOrder();
    await http().post(`/v1/driver/offers/${id}/accept`).set(me.auth).expect(200);
    await http().post(`/v1/driver/orders/${id}/arrived`).set(me.auth).expect(200);
    const shop = await connect(partner);
    const heard = new Promise((resolve) => shop.once(ORDER_SOCKET_EVENTS.status, resolve));

    expect((await http().post(`/v1/driver/orders/${id}/out`).set(me.auth).expect(200)).body.status).toBe('out_for_delivery');
    expect(await heard).toMatchObject({ id, status: 'out_for_delivery' });
    const storeNotice = () =>
      sql<{ kind: string; body: string; path: string }[]>("SELECT n.kind, n.body, n.path FROM notifications n JOIN users u ON u.id = n.user_id WHERE u.phone = '01000000002' AND n.kind = 'order_out_store'");
    await expect.poll(storeNotice).toEqual([{ kind: 'order_out_store', body: `المندوب خرج بالطلب #${100000 + id} للتوصيل`, path: `/partner-order/${id}` }]);
    await http().post(`/v1/partner/orders/${id}/ready`).set(partner).expect(409, /ORDER_STATUS/);
    const events = await sql<{ status: string; by_user_id: number }[]>('SELECT status, by_user_id FROM order_events WHERE order_id = ? ORDER BY id', [id]);
    expect(events.map((e) => e.status)).not.toContain('ready');
    expect(events.at(-1)).toEqual({ status: 'out_for_delivery', by_user_id: me.id });

    // Once ready the store handed it over itself: no such push.
    const next = await acceptedOrder();
    await http().post(`/v1/driver/offers/${next}/accept`).set(me.auth).expect(200);
    await http().post(`/v1/driver/orders/${next}/arrived`).set(me.auth).expect(200);
    await http().post(`/v1/partner/orders/${next}/ready`).set(partner).expect(200);
    await http().post(`/v1/driver/orders/${next}/out`).set(me.auth).expect(200);
    await new Promise((r) => setTimeout(r, 200));
    expect(await storeNotice()).toHaveLength(1);
  });

  it('the admin assigns an order; a store delivering itself sends it out and closes it', async () => {
    const off = await newDriver('01011111111');
    const id = await acceptedOrder();
    expect((await http().get('/v1/admin/orders?status=preparing').set(admin).expect(200)).body[0]).toMatchObject({ hasDriver: false, driver: null });
    await http().post(`/v1/admin/orders/${id}/driver`).set(admin).send({ driverId: await insertUser('customer', '01099999999', PASSWORD) }).expect(404);
    // C2: only a captain on shift.
    expect((await http().post(`/v1/admin/orders/${id}/driver`).set(admin).send({ driverId: off.id }).expect(409)).body.code).toBe('DRIVER_OFF_SHIFT');
    await setWeek(everyDay(10));
    await startShift(off.auth).expect(200);
    await http().post(`/v1/admin/orders/${id}/driver`).set(admin).send({ driverId: off.id }).expect(204);
    expect((await http().get(`/v1/driver/orders/${id}`).set(off.auth).expect(200)).body.id).toBe(id);
    expect((await http().get('/v1/admin/orders?status=preparing').set(admin).expect(200)).body[0].driver).toEqual({ id: off.id, name: 'كريم سعيد', phone: '01011111111' });
    await http().post(`/v1/admin/orders/${id}/driver`).set(partner).send({ driverId: off.id }).expect(403);

    // Its own delivery: no offer, and the store's own steps.
    await sql("UPDATE stores SET delivered_by = 'store' WHERE id = ?", [store]);
    await setWeek(everyDay(10));
    await startShift(off.auth).expect(200);
    const own = await acceptedOrder();
    expect(await offers(off.auth)).toEqual([]);
    await http().post(`/v1/admin/orders/${own}/driver`).set(admin).send({ driverId: off.id }).expect(409);
    await http().post(`/v1/partner/orders/${own}/out`).set(partner).expect(409);
    await http().post(`/v1/partner/orders/${own}/ready`).set(partner).expect(200);
    expect((await http().get(`/v1/partner/orders/${own}`).set(partner).expect(200)).body.deliveredBy).toBe('store');
    expect((await http().post(`/v1/partner/orders/${own}/out`).set(partner).expect(200)).body.status).toBe('out_for_delivery');
    expect((await http().post(`/v1/partner/orders/${own}/delivered`).set(partner).expect(200)).body.status).toBe('delivered');
  });

  it("the store's written address is on its offers and on the driver's order (عنوان البائع)", async () => {
    await setWeek(everyDay(10));
    const a = await newDriver('01011111111');
    await startShift(a.auth).expect(200);
    await http().patch(`/v1/admin/stores/${store}`).set(admin).send({ addressText: 'المسلة، ميدان المسلة' }).expect(200);
    const id = await acceptedOrder();
    expect((await offers(a.auth))[0]!.store).toEqual({ name: 'شاورما الساقية', area: 'الفيوم', address: 'المسلة، ميدان المسلة' });
    const taken = await http().post(`/v1/driver/offers/${id}/accept`).set(a.auth).expect(200);
    expect(taken.body.store).toEqual({ name: 'شاورما الساقية', area: 'الفيوم', address: 'المسلة، ميدان المسلة', location: { lat: 29.3, lng: 30.82 } });
  });

  it('switching a store to its own delivery takes its waiting orders off the open phones, and back offers them again', async () => {
    await setWeek(everyDay(10));
    const a = await newDriver('01011111111');
    await startShift(a.auth).expect(200);
    const waiting = await acceptedOrder();
    const socket = await connect(a.auth);
    const heard: string[] = [];
    socket.on(DRIVER_SOCKET_EVENTS.offerGone, (e: { id: number }) => heard.push(`gone ${e.id}`));
    socket.on(DRIVER_SOCKET_EVENTS.offer, (e: DriverOfferEvent) => heard.push(`offer ${e.id}`));

    await http().patch(`/v1/admin/stores/${store}`).set(admin).send({ deliveredBy: 'store' }).expect(200);
    await expect.poll(() => heard).toEqual([`gone ${waiting}`]);
    expect(await offers(a.auth)).toEqual([]);
    await http().post(`/v1/driver/offers/${waiting}/accept`).set(a.auth).expect(409, /OFFER_TAKEN/);

    // Saving the store again without a change tells nobody; switching it back offers the order again.
    await http().patch(`/v1/admin/stores/${store}`).set(admin).send({ deliveredBy: 'store' }).expect(200);
    await http().patch(`/v1/admin/stores/${store}`).set(admin).send({ deliveredBy: 'platform' }).expect(200);
    await expect.poll(() => heard).toEqual([`gone ${waiting}`, `offer ${waiting}`]);
  });

  it('the uploaded store file switches the delivery the same way', async () => {
    await setWeek(everyDay(10));
    const a = await newDriver('01011111111');
    await startShift(a.auth).expect(200);
    const waiting = await acceptedOrder();
    const socket = await connect(a.auth);
    const gone = new Promise((resolve) => socket.once(DRIVER_SOCKET_EVENTS.offerGone, resolve));
    const snapshot = (await http().get(`/v1/admin/stores/${store}/snapshot`).set(admin).expect(200)).body;
    snapshot.store.deliveredBy = 'store';
    const { hash } = (await http().post(`/v1/admin/stores/${store}/import/preview`).set(admin).send({ snapshot }).expect(200)).body;
    await http().post(`/v1/admin/stores/${store}/import`).set(admin).send({ snapshot, hash }).expect(202);
    expect(await gone).toEqual({ id: waiting });
  });

  it('an order a captain already took stays his when the store is switched to its own delivery', async () => {
    await setWeek(everyDay(10));
    const a = await newDriver('01011111111');
    const b = await newDriver('01022222222', 'سامح');
    await startShift(a.auth).expect(200);
    await startShift(b.auth).expect(200);
    const id = await acceptedOrder();
    await http().post(`/v1/driver/offers/${id}/accept`).set(a.auth).expect(200);
    await http().patch(`/v1/admin/stores/${store}`).set(admin).send({ deliveredBy: 'store' }).expect(200);

    expect((await http().get('/v1/driver/orders').set(a.auth).expect(200)).body.map((o: { id: number }) => o.id)).toEqual([id]);
    await http().post(`/v1/partner/orders/${id}/ready`).set(partner).expect(200);
    // The store sees it as the captain's, and cannot send it out itself.
    expect((await http().get(`/v1/partner/orders/${id}`).set(partner).expect(200)).body.deliveredBy).toBe('platform');
    await http().post(`/v1/partner/orders/${id}/out`).set(partner).expect(409, /ORDER_STATUS/);
    expect((await http().get('/v1/admin/orders?status=ready').set(admin).expect(200)).body[0]).toMatchObject({ deliveredBy: 'platform', driver: { id: a.id } });
    // The admin may still hand it to another captain, who finishes it.
    await http().post(`/v1/admin/orders/${id}/driver`).set(admin).send({ driverId: b.id }).expect(204);
    await http().post(`/v1/driver/orders/${id}/arrived`).set(b.auth).expect(200);
    await http().post(`/v1/driver/orders/${id}/out`).set(b.auth).expect(200);
    expect((await http().post(`/v1/driver/orders/${id}/delivered`).set(b.auth).expect(200)).body.status).toBe('delivered');
  });

  it('the orders table gets where both sides are, how to reach them, the lateness and the delivery time', async () => {
    await sql("UPDATE stores SET address_text = 'المسلة، ميدان المسلة' WHERE id = ?", [store]);
    const id = await acceptedOrder();
    const row = async () => (await http().get(`/v1/admin/orders?id=${id}`).set(admin).expect(200)).body[0];
    expect(await row()).toMatchObject({
      area: 'الفيوم',
      store: { name: 'شاورما الساقية', area: 'الفيوم', address: 'المسلة، ميدان المسلة', location: { lat: 29.3, lng: 30.82 }, phone: '01000000002', chatId: null },
      customer: { phone: '01554459196', location: { lat: ADDRESS.lat, lng: ADDRESS.lng }, chatId: null },
      deliveredAt: null,
      lateMinutes: 0,
    });
    expect((await row()).customer.address).toContain('شارع 2');

    await sql("INSERT INTO support_chats (customer_id, last_message_at) SELECT id, UTC_TIMESTAMP() FROM users WHERE phone IN ('01554459196', '01000000002')");
    await sql('UPDATE orders SET created_at = created_at - INTERVAL 3 HOUR WHERE id = ?', [id]);
    const late = await row();
    expect(late.late).toBe(true);
    // 3 hours less the 25 minutes promised, plus the ride still to come.
    expect(late.lateMinutes).toBeGreaterThanOrEqual(155);
    expect(late.lateMinutes).toBeLessThan(200);
    const chats = await sql<{ id: number; phone: string }[]>('SELECT c.id, u.phone FROM support_chats c JOIN users u ON u.id = c.customer_id');
    expect(late.customer.chatId).toBe(chats.find((c) => c.phone === '01554459196')!.id);
    expect(late.store.chatId).toBe(chats.find((c) => c.phone === '01000000002')!.id);

    await http().post(`/v1/admin/orders/${id}/status`).set(admin).send({ status: 'delivered' }).expect(200);
    expect(Date.now() - new Date((await row()).deliveredAt).getTime()).toBeLessThan(60_000);
  });

  it('المنطقة follows the address the admin moved the order to, for him and for the captain', async () => {
    await setWeek(everyDay(10));
    const a = await newDriver('01011111111');
    await startShift(a.auth).expect(200);
    const square = [[29.4, 30.9], [29.4, 31.1], [29.6, 31.1], [29.6, 30.9]].map(([lat, lng]) => ({ lat, lng }));
    await sql("INSERT INTO zones (name, polygon) VALUES ('سنورس', ?)", [JSON.stringify(square)]);
    const id = await acceptedOrder();
    const area = async () => (await http().get(`/v1/admin/orders?id=${id}`).set(admin).expect(200)).body[0].area;
    const move = (lat: number, lng: number) =>
      http().patch(`/v1/admin/orders/${id}`).set(admin).send({ address: { text: 'شارع جديد', phone: '01554459196', lat, lng } }).expect(200);

    // Only the words changed: the same place, the same zone.
    await move(ADDRESS.lat, ADDRESS.lng);
    expect(await area()).toBe('الفيوم');
    await move(29.5, 31);
    expect(await area()).toBe('سنورس');
    expect((await http().get('/v1/driver/offers').set(a.auth).expect(200)).body[0]).toMatchObject({ id, area: 'سنورس' });
    await http().post(`/v1/driver/offers/${id}/accept`).set(a.auth).expect(200);
    expect((await http().get('/v1/driver/orders').set(a.auth).expect(200)).body[0].area).toBe('سنورس');
    expect((await http().get(`/v1/driver/orders/${id}`).set(a.auth).expect(200)).body.area).toBe('سنورس');
    // Outside every zone: none, not the old one and not the store's.
    await move(29.9, 31.5);
    expect(await area()).toBeNull();
  });

  it("the receipt reads an order's items and its bill together, with orders.read only", async () => {
    const id = await acceptedOrder();
    await sql("UPDATE order_lines SET options = '[\"سوري\"]' WHERE order_id = ?", [id]);
    const { lines, order } = (await http().get(`/v1/admin/orders/${id}/receipt`).set(admin).expect(200)).body;
    expect(lines).toEqual([expect.objectContaining({ name: 'شاورما فراخ', quantity: 2, unitPrice: 85, options: ['سوري'] })]);
    expect(order).toEqual((await http().get(`/v1/admin/orders?id=${id}`).set(admin).expect(200)).body[0]);
    await http().get('/v1/admin/orders/999999/receipt').set(admin).expect(404);
    await http().get(`/v1/admin/orders/${id}/receipt`).set(partner).expect(403);
    const staff = await insertUser('admin', '01000000009', PASSWORD);
    await setPermissions(staff, ['stores.read']);
    await http().get(`/v1/admin/orders/${id}/receipt`).set(await signIn('01000000009')).expect(403);
    await setPermissions(staff, ['orders.read']);
    await http().get(`/v1/admin/orders/${id}/receipt`).set(await signIn('01000000009')).expect(200);
  });
});
