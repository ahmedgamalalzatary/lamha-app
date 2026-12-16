import type { INestApplication } from '@nestjs/common';
import { type DeliveryTier, distanceKm } from '@tawsela/shared';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { createTestApp } from '../utils/app.js';
import { insertCategory, insertProduct, insertStore } from '../utils/catalog.js';
import { insertUser, resetDb, setPermissions, sql } from '../utils/db.js';

const PASSWORD = 'secret123';
const FAYOUM = [
  { lat: 29.25, lng: 30.78 },
  { lat: 29.36, lng: 30.78 },
  { lat: 29.36, lng: 30.9 },
  { lat: 29.25, lng: 30.9 },
];
const HOME = { lat: 29.3205, lng: 30.8364 };
const STORE_AT = { lat: 29.3, lng: 30.82 };
const ADDRESS = { type: 'apartment', building: 'مبنى 2', apartment: 'شقه 2', floor: '3', street: 'شارع 2', landmark: 'temp', phone: '01554459196', isDefault: false, ...HOME };
/** The image's first rows; the home is about 2.7 km away, in the second. */
const TABLE: DeliveryTier[] = [
  { fromKm: 1, toKm: 2, driverAmount: 17, clientFee: 12, serviceFee: 6.99, discount: null },
  { fromKm: 2, toKm: 3, driverAmount: 25, clientFee: 15, serviceFee: 9.99, discount: 3 },
  { fromKm: 3, toKm: 4, driverAmount: 33, clientFee: 19.99, serviceFee: 9.99, discount: null },
];

/** C1 (item 12): the distance table prices delivery for the stores that use it. */
describe('the delivery distance table and the service fee (e2e, C1)', () => {
  let app: INestApplication<App>;
  const http = () => request(app.getHttpServer());
  let admin: { Authorization: string };
  let staff: { Authorization: string };
  let staffId: number;
  let customer: { Authorization: string };
  let store: number;
  let other: number;
  let shawarma: number;
  let address: number;
  let requests = 0;

  const signIn = async (phone: string) => ({
    Authorization: `Bearer ${(await http().post('/v1/auth/login').send({ phone, password: PASSWORD }).expect(201)).body.accessToken}`,
  });
  const tiers = '/v1/admin/settings/delivery-tiers';
  async function cart(productId = shawarma): Promise<number> {
    return (await http().post('/v1/me/cart/lines').set(customer).send({ productId, quantity: 2, optionIds: [], removedIngredientIds: [] }).expect(201)).body.cart.id;
  }
  const quote = async (cartId: number) => (await http().post('/v1/me/checkout/quote').set(customer).send({ cartId, addressId: address }).expect(200)).body;
  async function place(cartId: number) {
    const bill = await quote(cartId);
    const requestId = `00000000-0000-4000-8000-${String(++requests).padStart(12, '0')}`;
    return (await http().post('/v1/me/orders').set(customer).send({ cartId, addressId: address, slot: null, expectedTotal: bill.total, requestId }).expect(201)).body.order;
  }

  beforeAll(async () => {
    app = await createTestApp();
  });
  beforeEach(async () => {
    await resetDb();
    await insertUser('admin', '01000000001', PASSWORD);
    staffId = await insertUser('admin', '01000000009', PASSWORD);
    await insertUser('customer', '01554459196', PASSWORD);
    admin = await signIn('01000000001');
    staff = await signIn('01000000009');
    customer = await signIn('01554459196');
    const fayoum = (await http().post('/v1/admin/zones').set(admin).send({ name: 'الفيوم', polygon: FAYOUM, active: true }).expect(201)).body.id;
    store = await insertStore({ name: 'شاورما الساقية' });
    other = await insertStore({ name: 'كشري الحادقة' });
    await sql('UPDATE stores SET zone_id = ?, lat = ?, lng = ? WHERE id IN (?, ?)', [fayoum, STORE_AT.lat, STORE_AT.lng, store, other]);
    shawarma = await insertProduct(store, await insertCategory(store), 'شاورما فراخ', 85);
    address = (await http().post('/v1/me/addresses').set(customer).send(ADDRESS).expect(201)).body.id;
  });
  afterAll(async () => {
    await app.close();
  });

  it('the admin saves the whole table; a gap or an overlap names its row', async () => {
    expect((await http().get(tiers).set(admin).expect(200)).body).toEqual({ tiers: [], storesOn: 0, storesTotal: 2 });
    const overlap = await http().put(tiers).set(admin).send({ tiers: [TABLE[0], { ...TABLE[1], fromKm: 1.5 }] }).expect(400);
    expect(overlap.body).toMatchObject({ code: 'DELIVERY_TIERS', message: expect.stringContaining('row 2') });
    await http().put(tiers).set(admin).send({ tiers: [{ ...TABLE[0], discount: 13 }] }).expect(400);
    expect((await http().put(tiers).set(admin).send({ tiers: TABLE }).expect(200)).body.tiers).toEqual(TABLE);
    expect((await http().get(tiers).set(admin).expect(200)).body.tiers).toEqual(TABLE);
    const log = (await http().get('/v1/admin/audit').set(admin).expect(200)).body.entries;
    expect(log[0]).toMatchObject({ action: 'settings.delivery_tiers' });

    await setPermissions(staffId, ['pricing.tiers.read']);
    await http().get(tiers).set(staff).expect(200);
    await http().put(tiers).set(staff).send({ tiers: TABLE }).expect(403);
    await http().post(`${tiers}/stores`).set(staff).send({ on: true }).expect(403);
    await http().get(tiers).set(customer).expect(403);
  });

  it('switches every store on or off, and one store in its form with pricing.tiers.stores', async () => {
    await http().post(`${tiers}/stores`).set(admin).send({ on: true }).expect(200, { tiers: [], storesOn: 2, storesTotal: 2 });
    expect((await http().post(`${tiers}/stores`).set(admin).send({ on: false }).expect(200)).body.storesOn).toBe(0);

    expect((await http().patch(`/v1/admin/stores/${store}`).set(admin).send({ usesTiers: true }).expect(200)).body.usesTiers).toBe(true);
    await setPermissions(staffId, ['stores.read', 'stores.update']);
    await http().patch(`/v1/admin/stores/${store}`).set(staff).send({ usesTiers: false }).expect(403);
    // Unchanged, it saves with the rest of the form.
    await http().patch(`/v1/admin/stores/${store}`).set(staff).send({ usesTiers: true, name: 'شاورما الساقية 2' }).expect(200);
    expect((await http().get(`/v1/admin/stores/${store}`).set(admin).expect(200)).body).toMatchObject({ usesTiers: true, name: 'شاورما الساقية 2' });
  });

  it('a store on the table: its row\'s fee after the discount, the service fee in the total, on the cards too', async () => {
    expect(distanceKm(STORE_AT, HOME)).toBeGreaterThan(2);
    expect(distanceKm(STORE_AT, HOME)).toBeLessThan(3);
    await http().put(tiers).set(admin).send({ tiers: TABLE }).expect(200);
    const before = await quote(await cart());
    // Not on the table yet: the old rule, no service fee.
    expect(before).toMatchObject({ deliveryFee: 30, usualDeliveryFee: 30, serviceFee: 0, total: 200 });

    await http().patch(`/v1/admin/stores/${store}`).set(admin).send({ usesTiers: true }).expect(200);
    const bill = await quote(before.cartId);
    expect(bill).toMatchObject({ itemsTotal: 170, usualDeliveryFee: 15, deliveryFee: 12, serviceFee: 9.99, total: 191.99 });
    const list = (await http().get(`/v1/catalog/stores?vertical=restaurant&addressId=${address}`).set(customer).expect(200)).body;
    expect(list.find((s: { id: number }) => s.id === store)).toMatchObject({ deliveryFee: 12 });
    expect(list.find((s: { id: number }) => s.id === other)).toMatchObject({ deliveryFee: 30 });

    const order = await place(before.cartId);
    expect(order).toMatchObject({ deliveryFee: 12, serviceFee: 9.99, total: 191.99 });
    const [row] = await sql<{ service_fee: string; delivery_discount: string; tier_snapshot: DeliveryTier }[]>('SELECT service_fee, delivery_discount, tier_snapshot FROM orders WHERE id = ?', [order.id]);
    // The row's own discount is the app's: not a free delivery the store may pay for.
    expect(row).toEqual({ service_fee: '9.99', delivery_discount: '0.00', tier_snapshot: TABLE[1] });

    // Editing the table later never changes the order.
    await http().put(tiers).set(admin).send({ tiers: [{ ...TABLE[0], toKm: 10 }] }).expect(200);
    expect((await http().get(`/v1/me/orders/${order.id}`).set(customer).expect(200)).body).toMatchObject({ deliveryFee: 12, serviceFee: 9.99, total: 191.99 });
  });

  it('a free delivery waives the fee but never the service fee', async () => {
    await http().put(tiers).set(admin).send({ tiers: TABLE }).expect(200);
    await http().patch(`/v1/admin/stores/${store}`).set(admin).send({ usesTiers: true, freeDeliveryFrom: 100, freeDeliveryPaidBy: 'store' }).expect(200);
    const order = await place(await cart());
    expect(order).toMatchObject({ deliveryFee: 0, serviceFee: 9.99, total: 179.99 });
    const [row] = await sql<{ delivery_discount: string; delivery_paid_by: string }[]>('SELECT delivery_discount, delivery_paid_by FROM orders WHERE id = ?', [order.id]);
    expect(row).toEqual({ delivery_discount: '12.00', delivery_paid_by: 'store' });
  });

  it('the captain earns the row\'s amount on a table order, whatever his own rule', async () => {
    await http().put(tiers).set(admin).send({ tiers: TABLE }).expect(200);
    await http().patch(`/v1/admin/stores/${store}`).set(admin).send({ usesTiers: true }).expect(200);
    const driver = await insertUser('driver', '01000000003', PASSWORD);
    await sql('INSERT INTO drivers (user_id, base_fee, base_km, per_km) VALUES (?, 50, 1, 5) ON DUPLICATE KEY UPDATE base_fee = 50, base_km = 1, per_km = 5', [driver]);
    await sql('INSERT INTO shifts (driver_id, starts_at, ends_at, started_at) VALUES (?, UTC_TIMESTAMP(), UTC_TIMESTAMP() + INTERVAL 4 HOUR, UTC_TIMESTAMP())', [driver]);
    const partner = await insertUser('partner', '01000000002', PASSWORD);
    await sql('UPDATE users SET store_id = ? WHERE id = ?', [store, partner]);
    const order = await place(await cart());
    await http().post(`/v1/partner/orders/${order.id}/accept`).set(await signIn('01000000002')).expect(200);
    await http().post(`/v1/admin/orders/${order.id}/driver`).set(admin).send({ driverId: driver }).expect(204);
    const [row] = await sql<{ driver_fee: string }[]>('SELECT driver_fee FROM orders WHERE id = ?', [order.id]);
    expect(row!.driver_fee).toBe('25.00');
  });
});
