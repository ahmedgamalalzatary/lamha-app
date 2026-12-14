import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import {
  ADMIN_MAP_EVENTS,
  type AdminDriverPin,
  type AdminDriverSpotEvent,
  type CustomerOrderDetails,
  type DriverSpotEvent,
  ORDER_SOCKET_EVENTS,
  TRACKING,
  type WeekSchedule,
} from '@tawsela/shared';
import { io, type Socket } from 'socket.io-client';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { TrackingService } from '../../src/modules/orders/tracking.service.js';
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
const HOME = { lat: 29.3205, lng: 30.8364 };
const ADDRESS = { type: 'apartment', building: 'مبنى 2', apartment: 'شقه 2', floor: '3', street: 'شارع 2', landmark: 'temp', phone: '01554459196', isDefault: false, ...HOME };
const ON_THE_WAY = { lat: 29.31, lng: 30.83 };
const NEARER = { lat: 29.315, lng: 30.833 };

const CAIRO = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const clock = (minutes: number) => CAIRO.format(new Date(Date.now() + minutes * 60_000));
const everyDay = (from: number): WeekSchedule => Array.from({ length: 7 }, () => ({ start: clock(from), end: clock(from + 240) }));

type Auth = { Authorization: string };

describe('live tracking: the delivery man on his customer’s map (e2e, contract §8.8, §10)', () => {
  let app: INestApplication<App>;
  let url: string;
  const http = () => request(app.getHttpServer());
  let admin: Auth;
  let customer: Auth;
  let partner: Auth;
  let shawarma: number;
  let address: number;
  let requests = 0;
  const sockets: Socket[] = [];

  const signIn = async (phone: string): Promise<Auth> => ({
    Authorization: `Bearer ${(await http().post('/v1/auth/login').send({ phone, password: PASSWORD }).expect(201)).body.accessToken}`,
  });

  async function newDriver(phone: string): Promise<{ id: number; auth: Auth }> {
    const res = await http().post('/v1/admin/drivers').set(admin).send({ firstName: 'كريم', lastName: 'سعيد', phone }).expect(201);
    const auth = { Authorization: `Bearer ${(await http().post('/v1/auth/login').send({ phone, password: res.body.password }).expect(201)).body.accessToken}` };
    return { id: res.body.account.id, auth };
  }

  /** An order placed, accepted by the store, taken by him, ready and (unless `out` is false) out for delivery. */
  async function orderOnTheWay(driver: Auth, out = true): Promise<number> {
    const { cart } = (await http().post('/v1/me/cart/lines').set(customer).send({ productId: shawarma, quantity: 1, optionIds: [], removedIngredientIds: [] }).expect(201)).body;
    await http().patch('/v1/me/cart').set(customer).send({ cartId: cart.id, mode: 'delivery', note: '' }).expect(200);
    const bill = (await http().post('/v1/me/checkout/quote').set(customer).send({ cartId: cart.id, addressId: address }).expect(200)).body;
    const requestId = `00000000-0000-4000-8000-${String(++requests).padStart(12, '0')}`;
    const id = (
      await http().post('/v1/me/orders').set(customer).send({ addressId: address, cartId: bill.cartId, slot: null, expectedTotal: bill.total, requestId }).expect(201)
    ).body.order.id;
    await http().post(`/v1/partner/orders/${id}/accept`).set(partner).expect(200);
    await http().post(`/v1/driver/offers/${id}/accept`).set(driver).expect(200);
    await http().post(`/v1/driver/orders/${id}/arrived`).set(driver).expect(200);
    await http().post(`/v1/partner/orders/${id}/ready`).set(partner).expect(200);
    if (out) await http().post(`/v1/driver/orders/${id}/out`).set(driver).expect(200);
    return id;
  }

  async function connect(auth: Auth): Promise<Socket> {
    const socket = io(url, { transports: ['websocket'], reconnection: false, auth: { token: auth.Authorization.slice(7) } });
    sockets.push(socket);
    await new Promise<void>((resolve, reject) => {
      socket.once('ready', () => resolve());
      socket.once('connect_error', reject);
    });
    return socket;
  }

  const send = (auth: Auth, spot: { lat: number; lng: number }) => http().post('/v1/driver/position').set(auth).send(spot);
  const details = async (id: number): Promise<CustomerOrderDetails> => (await http().get(`/v1/me/orders/${id}`).set(customer).expect(200)).body;
  const lastKnown = async (driverId: number) =>
    (await sql<{ last_lat: string | null; last_lng: string | null; last_seen_at: Date | null }[]>('SELECT last_lat, last_lng, last_seen_at FROM drivers WHERE user_id = ?', [driverId]))[0]!;

  beforeAll(async () => {
    app = await createTestApp();
    await app.listen(0, '127.0.0.1');
    url = `http://127.0.0.1:${((app.getHttpServer() as unknown as Server).address() as AddressInfo).port}`;
  });
  beforeEach(async () => {
    await resetDb();
    app.get(TrackingService).forgetAll();
    await insertUser('admin', '01000000001', PASSWORD);
    await insertUser('customer', '01554459196', PASSWORD);
    admin = await signIn('01000000001');
    customer = await signIn('01554459196');
    const fayoum = (await http().post('/v1/admin/zones').set(admin).send({ name: 'الفيوم', polygon: FAYOUM, active: true }).expect(201)).body.id;
    const store = await insertStore({ name: 'شاورما الساقية' });
    await sql("UPDATE stores SET zone_id = ?, lat = 29.3, lng = 30.82, payout_option = 'app_share', app_percent = 10 WHERE id = ?", [fayoum, store]);
    shawarma = await insertProduct(store, await insertCategory(store), 'شاورما فراخ', 85);
    await linkPartner(await insertUser('partner', '01000000002', PASSWORD), store);
    partner = await signIn('01000000002');
    address = (await http().post('/v1/me/addresses').set(customer).send(ADDRESS).expect(201)).body.id;
    await http().patch('/v1/admin/settings/drivers').set(admin).send({ schedule: everyDay(10) }).expect(200);
  });
  afterEach(() => {
    vi.useRealTimers();
    for (const s of sockets.splice(0)) s.disconnect();
  });
  afterAll(async () => {
    await app.close();
  });

  it('out for delivery: his spot reaches his customer live and on the order; delivered ends it and saves his last known spot', async () => {
    const me = await newDriver('01011111111');
    await http().post('/v1/driver/shift/start').set(me.auth).expect(200);
    const id = await orderOnTheWay(me.auth);
    expect((await details(id)).tracking).toEqual({ store: { lat: 29.3, lng: 30.82 }, home: HOME, spot: null });

    const shopper = await connect(customer);
    const heard = new Promise<DriverSpotEvent>((resolve) => shopper.once(ORDER_SOCKET_EVENTS.driverSpot, resolve));
    expect((await send(me.auth, ON_THE_WAY).expect(200)).body).toEqual({ tracking: true });
    const event = await heard;
    expect(event).toEqual({ orderId: id, ...ON_THE_WAY, at: expect.any(String) });
    expect((await details(id)).tracking?.spot).toEqual({ ...ON_THE_WAY, at: event.at });
    // Kept in memory only, until he goes quiet or the delivery ends.
    expect((await lastKnown(me.id)).last_seen_at).toBeNull();

    await http().post(`/v1/driver/orders/${id}/delivered`).set(me.auth).expect(200);
    expect((await details(id)).tracking).toBeNull();
    const saved = await lastKnown(me.id);
    expect({ lat: Number(saved.last_lat), lng: Number(saved.last_lng) }).toEqual(ON_THE_WAY);
    expect(saved.last_seen_at).not.toBeNull();
    // Nothing on the way any more: the app is told to stop.
    expect((await send(me.auth, NEARER).expect(200)).body).toEqual({ tracking: false });
  });

  it('keeps at most one spot every 5 seconds', async () => {
    const me = await newDriver('01011111111');
    await http().post('/v1/driver/shift/start').set(me.auth).expect(200);
    const id = await orderOnTheWay(me.auth);
    await send(me.auth, ON_THE_WAY).expect(200);
    expect((await send(me.auth, NEARER).expect(200)).body).toEqual({ tracking: true });
    expect((await details(id)).tracking?.spot).toMatchObject(ON_THE_WAY);
  });

  it('before out for delivery there is no map, and his spot is not kept', async () => {
    const me = await newDriver('01011111111');
    await http().post('/v1/driver/shift/start').set(me.auth).expect(200);
    const id = await orderOnTheWay(me.auth, false);
    expect((await send(me.auth, ON_THE_WAY).expect(200)).body).toEqual({ tracking: false });
    expect((await details(id)).tracking).toBeNull();
    expect((await lastKnown(me.id)).last_seen_at).toBeNull();
  });

  it('only a delivery man sends; a bad spot is refused; another customer never sees the order', async () => {
    const me = await newDriver('01011111111');
    await http().post('/v1/driver/shift/start').set(me.auth).expect(200);
    const id = await orderOnTheWay(me.auth);
    await http().post('/v1/driver/position').send(ON_THE_WAY).expect(401);
    await send(customer, ON_THE_WAY).expect(403);
    await send(partner, ON_THE_WAY).expect(403);
    for (const bad of [{ lat: 91, lng: 30 }, { lat: 29, lng: 181 }, { lat: '29', lng: 30 }, { lat: 29 }, {}]) {
      await http().post('/v1/driver/position').set(me.auth).send(bad).expect(400);
    }
    await insertUser('customer', '01099999999', PASSWORD);
    await http().get(`/v1/me/orders/${id}`).set(await signIn('01099999999')).expect(404);
  });

  it('a cancelled order ends it and saves his last known spot', async () => {
    const me = await newDriver('01011111111');
    await http().post('/v1/driver/shift/start').set(me.auth).expect(200);
    const id = await orderOnTheWay(me.auth);
    await send(me.auth, ON_THE_WAY).expect(200);
    await http().post(`/v1/admin/orders/${id}/cancel`).set(admin).send({ party: 'courier', reason: 'no_courier', note: 'كله مشغول' }).expect(200);
    expect((await details(id)).tracking).toBeNull();
    expect(Number((await lastKnown(me.id)).last_lat)).toBe(ON_THE_WAY.lat);
    expect((await send(me.auth, NEARER).expect(200)).body).toEqual({ tracking: false });
  });

  it('saves his last known spot after 2 minutes quiet, and every 5 minutes while he moves', async () => {
    const tracking = app.get(TrackingService);
    const me = await newDriver('01011111111');
    await http().post('/v1/driver/shift/start').set(me.auth).expect(200);
    await orderOnTheWay(me.auth);
    await send(me.auth, ON_THE_WAY).expect(200);
    const now = Date.now();

    await tracking.sweep(now + TRACKING.quietMs - 1_000);
    expect((await lastKnown(me.id)).last_seen_at).toBeNull();
    await tracking.sweep(now + TRACKING.quietMs + 1_000);
    expect(Number((await lastKnown(me.id)).last_lat)).toBe(ON_THE_WAY.lat);

    // Moving again: saved again only once 5 minutes passed since that save.
    vi.useFakeTimers({ now: now + TRACKING.quietMs + 10_000, toFake: ['Date'] });
    await send(me.auth, NEARER).expect(200);
    await tracking.sweep(Date.now() + 1_000);
    expect(Number((await lastKnown(me.id)).last_lat)).toBe(ON_THE_WAY.lat);
    await tracking.sweep(now + TRACKING.quietMs + TRACKING.saveEveryMs + 2_000);
    expect(Number((await lastKnown(me.id)).last_lat)).toBe(NEARER.lat);
  });

  it('saves what is not saved yet when the API shuts down', async () => {
    const me = await newDriver('01011111111');
    await http().post('/v1/driver/shift/start').set(me.auth).expect(200);
    await orderOnTheWay(me.auth);
    await send(me.auth, ON_THE_WAY).expect(200);
    await app.get(TrackingService).beforeApplicationShutdown();
    expect(Number((await lastKnown(me.id)).last_lat)).toBe(ON_THE_WAY.lat);
  });

  it('an "ابعت أي حاجة" order has no store on its map: the pickup is the place the customer wrote', async () => {
    const me = await newDriver('01011111111');
    await http().post('/v1/driver/shift/start').set(me.auth).expect(200);
    const id = await orderOnTheWay(me.auth);
    await sql("UPDATE orders SET send_what = 'parcel' WHERE id = ?", [id]);
    expect((await details(id)).tracking).toEqual({ store: null, home: HOME, spot: null });
  });

  type Writes = { write: (...args: unknown[]) => Promise<void> };

  it('a save that fails when the delivery ends still hides his spot from the next trip, and is tried again', async () => {
    const tracking = app.get(TrackingService);
    const me = await newDriver('01011111111');
    await http().post('/v1/driver/shift/start').set(me.auth).expect(200);
    const id = await orderOnTheWay(me.auth);
    await send(me.auth, ON_THE_WAY).expect(200);
    const write = vi.spyOn(tracking as unknown as Writes, 'write').mockRejectedValueOnce(new Error('database away'));

    await http().post(`/v1/driver/orders/${id}/delivered`).set(me.auth).expect(200);
    expect(tracking.spotOf(me.id)).toBeNull();
    expect((await lastKnown(me.id)).last_seen_at).toBeNull();

    write.mockRestore();
    await tracking.sweep(Date.now() + TRACKING.quietMs + 1_000);
    expect(Number((await lastKnown(me.id)).last_lat)).toBe(ON_THE_WAY.lat);
  });

  it('a delivery that ends while his spot is being written waits for it, and a failed write is saved again', async () => {
    const tracking = app.get(TrackingService);
    const me = await newDriver('01011111111');
    await http().post('/v1/driver/shift/start').set(me.auth).expect(200);
    const id = await orderOnTheWay(me.auth);
    await send(me.auth, ON_THE_WAY).expect(200);
    let fail: (err: Error) => void = () => undefined;
    vi.spyOn(tracking as unknown as Writes, 'write').mockImplementationOnce(() => new Promise<void>((_, reject) => (fail = reject)));

    const saving = tracking.save(me.id).catch(() => undefined);
    await sql("UPDATE orders SET status = 'delivered' WHERE id = ?", [id]);
    const ending = tracking.ended(me.id);
    fail(new Error('database away'));
    await saving;
    await ending;
    expect(Number((await lastKnown(me.id)).last_lat)).toBe(ON_THE_WAY.lat);
    expect(tracking.spotOf(me.id)).toBeNull();
  });

  describe('the admins’ live map (T5, contract §11)', () => {
    const map = async (): Promise<AdminDriverPin[]> => (await http().get('/v1/admin/drivers/map').set(admin).expect(200)).body;

    it('every delivery man: live while on a delivery with the orders he carries, else his last known spot, else none', async () => {
      const me = await newDriver('01011111111');
      const idle = await newDriver('01022222222');
      await http().post('/v1/driver/shift/start').set(me.auth).expect(200);
      const id = await orderOnTheWay(me.auth);
      const room = await connect(admin);
      const heard = new Promise<AdminDriverSpotEvent>((resolve) => room.once(ADMIN_MAP_EVENTS.spot, resolve));
      await send(me.auth, ON_THE_WAY).expect(200);
      expect(await heard).toEqual({ driverId: me.id, ...ON_THE_WAY, at: expect.any(String), orders: [{ id, code: String(100000 + id) }] });

      const pins = await map();
      expect(pins.find((p) => p.id === me.id)).toEqual({
        id: me.id,
        name: 'كريم سعيد',
        phone: '01011111111',
        live: { ...ON_THE_WAY, at: expect.any(String), orders: [{ id, code: String(100000 + id) }] },
        last: null,
      });
      expect(pins.find((p) => p.id === idle.id)).toMatchObject({ live: null, last: null });

      await http().post(`/v1/driver/orders/${id}/delivered`).set(me.auth).expect(200);
      expect((await map()).find((p) => p.id === me.id)).toMatchObject({ live: null, last: { ...ON_THE_WAY, at: expect.any(String) } });
    });

    it('only admins', async () => {
      const me = await newDriver('01011111111');
      await http().get('/v1/admin/drivers/map').expect(401);
      await http().get('/v1/admin/drivers/map').set(customer).expect(403);
      await http().get('/v1/admin/drivers/map').set(me.auth).expect(403);
      await http().get('/v1/admin/drivers/map').set(partner).expect(403);
    });
  });
});
