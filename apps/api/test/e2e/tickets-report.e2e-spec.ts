import type { INestApplication } from '@nestjs/common';
import type { ResultSetHeader } from 'mysql2/promise';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { createTestApp } from '../utils/app.js';
import { insertUser, resetDb, setPermissions, sql } from '../utils/db.js';

const PASSWORD = 'secret123';
type Auth = { Authorization: string };

/** B2 (item 13): an admin takes a ticket, then closes it; the tickets report times them against bands. */
describe('taking tickets and the tickets report (e2e, B2)', () => {
  let app: INestApplication<App>;
  const http = () => request(app.getHttpServer());
  let owner: Auth;
  let amany: Auth;
  let mazen: Auth;
  let amanyId: number;
  let mazenId: number;
  let customerId: number;

  const signIn = async (phone: string) => ({
    Authorization: `Bearer ${(await http().post('/v1/auth/login').send({ phone, password: PASSWORD }).expect(201)).body.accessToken}`,
  });
  async function insertTicket(type = 'complaint', text = 'الطلب لم يصل'): Promise<number> {
    return (await sql<ResultSetHeader>('INSERT INTO tickets (customer_id, type, text) VALUES (?, ?, ?)', [customerId, type, text])).insertId;
  }
  const take = (id: number, as: Auth) => http().post(`/v1/admin/tickets/${id}/take`).set(as);
  const close = (id: number, as: Auth) => http().post(`/v1/admin/tickets/${id}/done`).set(as);
  const report = async (query = '?from=2026-12-01&to=2026-12-01', as = owner) => (await http().get(`/v1/admin/reports/tickets${query}`).set(as).expect(200)).body;

  beforeAll(async () => {
    app = await createTestApp();
  });
  beforeEach(async () => {
    await resetDb();
    const ownerId = await insertUser('admin', '01000000001', PASSWORD);
    await sql('UPDATE users SET is_owner = true WHERE id = ?', [ownerId]);
    amanyId = await insertUser('admin', '01000000005', PASSWORD);
    mazenId = await insertUser('admin', '01000000006', PASSWORD);
    await sql("UPDATE users SET first_name = 'أماني', last_name = 'علي' WHERE id = ?", [amanyId]);
    await sql("UPDATE users SET first_name = 'مازن', last_name = 'سعيد' WHERE id = ?", [mazenId]);
    await setPermissions(amanyId, ['tickets.read', 'tickets.take', 'tickets.done']);
    await setPermissions(mazenId, ['tickets.read', 'tickets.take', 'tickets.done']);
    customerId = await insertUser('customer', '01554459196', PASSWORD);
    await sql("UPDATE users SET first_name = 'منى', last_name = 'السيد' WHERE id = ?", [customerId]);
    owner = await signIn('01000000001');
    amany = await signIn('01000000005');
    mazen = await signIn('01000000006');
  });
  afterAll(async () => {
    await app.close();
  });

  it('an admin takes a ticket: it is his; another cannot take it; taking it again is fine', async () => {
    const id = await insertTicket();
    const taken = (await take(id, amany).expect(201)).body;
    expect(taken).toMatchObject({ id, status: 'taken', handler: { id: amanyId, name: 'أماني علي' }, takenAt: expect.any(String), doneAt: null });
    expect((await take(id, mazen).expect(409)).body.code).toBe('TICKET_TAKEN');
    await take(id, amany).expect(201);
    await take(999, amany).expect(404);
    const log = await sql<{ action: string; actor_id: number }[]>("SELECT action, actor_id FROM audit_log WHERE action = 'ticket.take'");
    expect(log).toEqual([{ action: 'ticket.take', actor_id: amanyId }]);
  });

  it('a ticket is closed only once taken, by anyone with the key; a closed one cannot be taken', async () => {
    const id = await insertTicket();
    expect((await close(id, amany).expect(409)).body.code).toBe('TICKET_NOT_TAKEN');
    await take(id, amany).expect(201);
    const done = (await close(id, mazen).expect(201)).body;
    expect(done).toMatchObject({ status: 'done', handler: { id: amanyId }, doneAt: expect.any(String) });
    expect((await take(id, mazen).expect(409)).body.code).toBe('TICKET_TAKEN');
  });

  it('needs its keys: taking with tickets.take, closing with tickets.done', async () => {
    const id = await insertTicket();
    await setPermissions(mazenId, ['tickets.read', 'tickets.done']);
    await take(id, mazen).expect(403);
    await take(id, amany).expect(201);
    await setPermissions(amanyId, ['tickets.read', 'tickets.take']);
    await close(id, amany).expect(403);
  });

  it("the old route still closes and reopens: closing an untaken ticket takes it for that admin first", async () => {
    const id = await insertTicket();
    const done = (await http().patch(`/v1/admin/tickets/${id}`).set(amany).send({ status: 'done' }).expect(200)).body;
    expect(done).toMatchObject({ status: 'done', handler: { id: amanyId }, takenAt: expect.any(String) });
    const again = (await http().patch(`/v1/admin/tickets/${id}`).set(mazen).send({ status: 'open' }).expect(200)).body;
    // Opened again, it stays with whoever took it.
    expect(again).toMatchObject({ status: 'taken', handler: { id: amanyId }, doneAt: null });
    expect((await http().get('/v1/admin/tickets?status=taken').set(amany).expect(200)).body.map((t: { id: number }) => t.id)).toEqual([id]);
  });

  it('the report times each ticket against the bands, leaves out the ones closed before taking existed, and names the handler', async () => {
    // UTC wall times, as the API's sessions write them; created_at is a TIMESTAMP, read in this session's zone.
    const at = (minutes: number) => new Date(Date.UTC(2026, 11, 1, 8, 0) + minutes * 60_000).toISOString().slice(0, 19).replace('T', ' ');
    const put = (created: number, taken: number | null, done: number | null, by: number | null, type = 'complaint') =>
      sql(
        `INSERT INTO tickets (customer_id, type, text, status, created_at, taken_at, taken_by_id, done_at, done_by_id)
         VALUES (?, ?, 'x', ?, CONVERT_TZ(?, '+00:00', @@session.time_zone), ?, ?, ?, ?)`,
        [customerId, type, done !== null ? 'done' : taken !== null ? 'taken' : 'open', at(created), taken === null ? null : at(taken), by, done === null ? null : at(done), done === null ? null : by],
      );
    await put(0, 0.5, 2, amanyId); // below on all three
    await put(10, 13, 23, amanyId); // accept 3, resolve 10, total 13: within
    await put(20, 28, 58, mazenId, 'suggestion'); // above on all three
    await put(30, 32, null, mazenId); // in progress
    await put(40, null, null, null); // new
    await put(50, null, 90, amanyId); // closed before tracking
    await sql("INSERT INTO tickets (customer_id, type, text, created_at) VALUES (?, 'complaint', 'خارج الفترة', CONVERT_TZ('2026-11-01 00:00:00', '+00:00', @@session.time_zone))", [customerId]);

    const r = await report();
    expect(r.days).toEqual({ from: '2026-12-01', to: '2026-12-01' });
    expect(r.bands).toEqual({ accept: { min: 1, max: 5 }, resolve: { min: 3, max: 15 }, total: { min: 5, max: 20 } });
    expect(r.overview).toEqual({ count: 6, open: 1, taken: 1, done: 3 + 1, accept: 3.38, resolve: 13.83, total: 17.67 });
    expect(r.compliance.accept).toEqual({ below: { count: 1, percent: 25 }, within: { count: 2, percent: 50 }, above: { count: 1, percent: 25 } });
    expect(r.rows).toHaveLength(6);
    expect(r.rows[0]).toMatchObject({ tracked: false, accept: null, handler: { id: amanyId, name: 'أماني علي' }, from: { name: 'منى السيد', role: 'customer' } });
    expect(r.rows.find((row: { type: string }) => row.type === 'suggestion')).toMatchObject({ accept: 8, resolve: 30, total: 38, handler: { name: 'مازن سعيد' } });
    await http().get('/v1/admin/reports/tickets?from=2026-12-05&to=2026-12-01').set(owner).expect(400);
  });

  it('the bands are saved with their key, checked, and logged', async () => {
    const bands = { accept: { min: 2, max: 10 }, resolve: { min: 5, max: 30 }, total: { min: 10, max: 40 } };
    await setPermissions(amanyId, ['reports.tickets']);
    expect((await report('', amany)).bands.accept).toEqual({ min: 1, max: 5 });
    await http().put('/v1/admin/reports/tickets/bands').set(amany).send(bands).expect(403);
    await http().put('/v1/admin/reports/tickets/bands').set(owner).send({ ...bands, accept: { min: 10, max: 10 } }).expect(400);
    await http().put('/v1/admin/reports/tickets/bands').set(owner).send({ ...bands, total: { min: 10, max: 181 } }).expect(400);
    expect((await http().put('/v1/admin/reports/tickets/bands').set(owner).send(bands).expect(200)).body).toEqual(bands);
    expect((await report('', amany)).bands).toEqual(bands);
    const [log] = await sql<{ action: string }[]>("SELECT action FROM audit_log WHERE action = 'settings.ticket_bands'");
    expect(log).toBeDefined();
    await http().get('/v1/admin/reports/tickets').set(mazen).expect(403);
  });
});
