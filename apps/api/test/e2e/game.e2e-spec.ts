import type { INestApplication } from '@nestjs/common';
import { cairoDay, GAME_DEFAULTS, gameMap, gameWeekDays, gameWeekStart } from '@tawsela/shared';
import type { ResultSetHeader } from 'mysql2/promise';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { createTestApp } from '../utils/app.js';
import { insertStore } from '../utils/catalog.js';
import { insertUser, resetDb, setPermissions, sql } from '../utils/db.js';

const PASSWORD = 'secret123';
type Auth = { Authorization: string };

describe('وصّلها: /v1/me/game and /v1/admin/game/settings (e2e)', () => {
  let app: INestApplication<App>;
  let admin: Auth;
  let reader: Auth;
  let nobody: Auth;
  let customer: Auth;
  let customerId: number;
  let other: Auth;
  let otherId: number;
  let store: number;

  const today = () => cairoDay(new Date());
  const http = () => request(app.getHttpServer());
  const login = async (phone: string) => ({
    Authorization: `Bearer ${(await http().post('/v1/auth/login').send({ phone, password: PASSWORD }).expect(201)).body.accessToken}`,
  });
  const game = async (who: Auth = customer) => (await http().get('/v1/me/game').set(who).expect(200)).body;
  const solve = (path: number[], who: Auth = customer, day = today(), seconds = 42) => http().post('/v1/me/game/solve').set(who).send({ day, path, seconds });
  const openBag = (who: Auth = customer) => http().post('/v1/me/game/bag').set(who).send({});
  /** Stamps on other days of this week, as if solved before. */
  const stampDays = async (userId: number, count: number) => {
    const days = gameWeekDays(today()).filter((d) => d !== today()).slice(0, count);
    for (const day of days) await sql('INSERT INTO game_stamps (user_id, day, seconds) VALUES (?, ?, 60)', [userId, day]);
  };
  const turnOn = (change: Record<string, unknown> = {}) =>
    http()
      .patch('/v1/admin/game/settings')
      .set(admin)
      .send({ enabled: true, ...change })
      .expect(200);
  async function deliveredOrder(userId: number, at: Date) {
    const res = await sql<ResultSetHeader>(
      `INSERT INTO orders (customer_id, store_id, request_id, status, mode, items_total, delivery_fee, total, payout_option, app_percent, app_share, store_gets, store_from_driver)
       VALUES (?, ?, UUID(), 'delivered', 'delivery', 100, 20, 120, 'app_share', 10, 10, 0, 0)`,
      [userId, store],
    );
    await sql("INSERT INTO order_events (order_id, status, at) VALUES (?, 'delivered', ?)", [res.insertId, at]);
  }

  beforeAll(async () => {
    await resetDb();
    app = await createTestApp();
    await insertUser('admin', '01000000001', PASSWORD);
    await setPermissions(await insertUser('admin', '01000000002', PASSWORD), ['game.read']);
    await setPermissions(await insertUser('admin', '01000000003', PASSWORD), ['orders.read']);
    customerId = await insertUser('customer', '01554459196', PASSWORD);
    otherId = await insertUser('customer', '01554459197', PASSWORD);
    admin = await login('01000000001');
    reader = await login('01000000002');
    nobody = await login('01000000003');
    customer = await login('01554459196');
    other = await login('01554459197');
    store = await insertStore({ name: 'شاورما الساقية' });
  });
  beforeEach(async () => {
    await sql('DELETE FROM game_stamps');
    await sql('DELETE FROM game_bags');
    await sql('DELETE FROM points_transactions');
    await sql('DELETE FROM wallet_transactions');
    await sql('UPDATE users SET points_balance = 0, wallet_balance = 0');
    await sql('DELETE FROM audit_log');
    await sql('DELETE FROM order_events');
    await sql('DELETE FROM orders');
    await sql('INSERT INTO game_settings (id) VALUES (1) ON DUPLICATE KEY UPDATE enabled = false, stamps_needed = 5, needs_order = false, prizes = NULL');
  });
  afterAll(async () => {
    await app.close();
  });

  it('starts off: the app gets no map, and solving or opening says GAME_OFF', async () => {
    const g = await game();
    expect(g).toMatchObject({ enabled: false, today: today(), map: null });
    expect((await solve(gameMap(today()).solution).expect(503)).body.code).toBe('GAME_OFF');
    expect((await openBag().expect(503)).body.code).toBe('GAME_OFF');
  });

  it("gives today's map and an empty week", async () => {
    await turnOn();
    const g = await game();
    expect(g.map).toEqual(gameMap(today()));
    expect(g.week).toEqual({ start: gameWeekStart(today()), stamps: [], stampsNeeded: 5, needsOrder: false, ordered: false, bag: null });
  });

  it('stamps today for a route that fills the map, once', async () => {
    await turnOn();
    const g = (await solve(gameMap(today()).solution).expect(201)).body;
    expect(g.week.stamps).toEqual([{ day: today(), seconds: 42 }]);
    // Again: still one stamp, with the first time.
    const again = (await solve(gameMap(today()).solution, customer, today(), 10).expect(201)).body;
    expect(again.week.stamps).toEqual([{ day: today(), seconds: 42 }]);
    // Another customer's week is their own.
    expect((await game(other)).week.stamps).toEqual([]);
  });

  it("refuses a wrong route and another day's map", async () => {
    await turnOn();
    const path = gameMap(today()).solution;
    const res = await solve(path.slice(0, -1)).expect(400);
    expect(res.body.code).toBe('GAME_PATH');
    const day = cairoDay(new Date(Date.now() - 86_400_000));
    expect((await solve(gameMap(day).solution, customer, day).expect(409)).body.code).toBe('GAME_DAY_OVER');
    await solve(path, customer, today(), -1).expect(400);
    await solve(path, customer, 'not-a-day').expect(400);
    expect((await game()).week.stamps).toEqual([]);
  });

  it('keeps the bag closed until enough stamps, then gives one prize a week into the points', async () => {
    await turnOn({ prizes: [{ kind: 'points', amount: 40, weight: 1 }] });
    await stampDays(customerId, 3);
    await solve(gameMap(today()).solution).expect(201);
    expect((await openBag().expect(409)).body.code).toBe('GAME_BAG_LOCKED');
    await sql('INSERT INTO game_stamps (user_id, day, seconds) VALUES (?, ?, 60)', [customerId, gameWeekDays(today()).filter((d) => d !== today())[3]]);

    const res = (await openBag().expect(201)).body;
    expect(res.prize).toEqual({ kind: 'points', amount: 40 });
    expect(res.game.week.bag).toEqual({ kind: 'points', amount: 40 });
    const points = (await http().get('/v1/me/points').set(customer).expect(200)).body;
    expect(points.balance).toBe(40);
    expect(points.entries[0]).toMatchObject({ kind: 'add', reason: 'game', points: 40 });
    expect(points.entries[0].note).toContain('وصّلها');

    expect((await openBag().expect(409)).body.code).toBe('GAME_BAG_TAKEN');
    expect((await http().get('/v1/me/points').set(customer).expect(200)).body.balance).toBe(40);
  });

  it('pays a wallet prize as wallet money', async () => {
    await turnOn({ stampsNeeded: 1, prizes: [{ kind: 'wallet', amount: 15, weight: 1 }] });
    await solve(gameMap(today()).solution).expect(201);
    expect((await openBag().expect(201)).body.prize).toEqual({ kind: 'wallet', amount: 15 });
    const wallet = (await http().get('/v1/me/wallet').set(customer).expect(200)).body;
    expect(wallet.balance).toBe(15);
    expect(wallet.entries[0]).toMatchObject({ kind: 'add', reason: 'game', amount: 15 });
  });

  it('two bags opened at the same moment give one prize', async () => {
    await turnOn({ stampsNeeded: 1, prizes: [{ kind: 'points', amount: 25, weight: 1 }] });
    await solve(gameMap(today()).solution).expect(201);
    const codes = (await Promise.all([openBag(), openBag(), openBag()])).map((r) => r.status).sort();
    expect(codes).toEqual([201, 409, 409]);
    expect((await http().get('/v1/me/points').set(customer).expect(200)).body.balance).toBe(25);
  });

  it("with needsOrder, the bag also needs an order delivered this week", async () => {
    await turnOn({ stampsNeeded: 1, needsOrder: true });
    await solve(gameMap(today()).solution).expect(201);
    expect((await game()).week).toMatchObject({ needsOrder: true, ordered: false });
    // Delivered last week: not this week's.
    await deliveredOrder(customerId, new Date(Date.now() - 8 * 86_400_000));
    expect((await openBag().expect(409)).body.code).toBe('GAME_BAG_LOCKED');
    // Another customer's order is not theirs.
    await deliveredOrder(otherId, new Date());
    expect((await openBag().expect(409)).body.code).toBe('GAME_BAG_LOCKED');
    await deliveredOrder(customerId, new Date());
    expect((await game()).week.ordered).toBe(true);
    await openBag().expect(201);
  });

  it('tells anyone, signed in or not, whether the game is on (the guest card)', async () => {
    expect((await http().get('/v1/game').expect(200)).body).toEqual({ enabled: false });
    await turnOn();
    expect((await http().get('/v1/game').expect(200)).body).toEqual({ enabled: true });
  });

  it('is for customers: guests get 401 and admins 403', async () => {
    await http().get('/v1/me/game').expect(401);
    await http().get('/v1/me/game').set(admin).expect(403);
  });

  describe('the dashboard', () => {
    const settings = async (who: Auth = admin) => (await http().get('/v1/admin/game/settings').set(who).expect(200)).body;

    it('shows the defaults and this week so far', async () => {
      expect(await settings()).toEqual({ ...GAME_DEFAULTS, week: { start: gameWeekStart(today()), players: 0, stamps: 0, bags: 0, points: 0, wallet: 0 } });
      await turnOn({ stampsNeeded: 1, prizes: [{ kind: 'wallet', amount: 10, weight: 1 }] });
      await stampDays(otherId, 2);
      await solve(gameMap(today()).solution).expect(201);
      await openBag().expect(201);
      // A stamp of last week is not this week's.
      await sql('INSERT INTO game_stamps (user_id, day, seconds) VALUES (?, ?, 60)', [otherId, cairoDay(new Date(Date.now() - 8 * 86_400_000))]);
      expect((await settings()).week).toMatchObject({ players: 2, stamps: 3, bags: 1, points: 0, wallet: 10 });
    });

    it('needs game.read to see and game.settings to change; customers never', async () => {
      await settings(reader);
      await http().get('/v1/admin/game/settings').set(nobody).expect(403);
      await http().get('/v1/admin/game/settings').set(customer).expect(403);
      await http().patch('/v1/admin/game/settings').set(reader).send({ enabled: true }).expect(403);
      expect((await settings()).enabled).toBe(false);
    });

    it("refuses what can't be saved and keeps the rest", async () => {
      await http().patch('/v1/admin/game/settings').set(admin).send({ stampsNeeded: 8 }).expect(400);
      await http().patch('/v1/admin/game/settings').set(admin).send({ prizes: [] }).expect(400);
      await http()
        .patch('/v1/admin/game/settings')
        .set(admin)
        .send({ prizes: [{ kind: 'coupon', amount: 5, weight: 1 }] })
        .expect(400);
      await http()
        .patch('/v1/admin/game/settings')
        .set(admin)
        .send({ prizes: [{ kind: 'points', amount: 5, weight: 0 }] })
        .expect(400);
      expect(await settings()).toMatchObject(GAME_DEFAULTS);
    });

    it('saves a change, records it in سجل التغييرات, and the app follows', async () => {
      const prizes = [
        { kind: 'points', amount: 100, weight: 1 },
        { kind: 'wallet', amount: 20, weight: 3 },
      ];
      const saved = (await turnOn({ stampsNeeded: 3, needsOrder: true, prizes })).body;
      expect(saved).toMatchObject({ enabled: true, stampsNeeded: 3, needsOrder: true, prizes });
      const [row] = await sql<{ target_type: string; details: { before: { enabled: boolean }; after: { enabled: boolean } } }[]>(
        "SELECT target_type, details FROM audit_log WHERE action = 'settings.game'",
      );
      expect(row?.target_type).toBe('settings');
      expect(row?.details.before.enabled).toBe(false);
      expect(row?.details.after.enabled).toBe(true);
      expect((await game()).week).toMatchObject({ stampsNeeded: 3, needsOrder: true });
    });
  });
});
