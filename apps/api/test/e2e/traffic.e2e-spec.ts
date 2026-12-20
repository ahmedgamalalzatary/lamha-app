import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { RetentionService } from '../../src/modules/maintenance/retention.service.js';
import { TrafficService } from '../../src/modules/traffic/traffic.service.js';
import { createTestApp } from '../utils/app.js';
import { insertUser, resetDb, setPermissions, sql } from '../utils/db.js';

const PASSWORD = 'secret123';

interface Row {
  span: string;
  at: string;
  requests: number;
  people: number;
  customers: number;
  drivers: number;
  guests: number;
  peak_second: number;
  peak_second_at: string | null;
  peak_minute: number;
  peak_minute_at: string | null;
  peak_minute_people: number;
}

const FMT = "'%Y-%m-%dT%H:%i:%s'";
const rows = (span: string) =>
  sql<Row[]>(
    `SELECT span, DATE_FORMAT(at, ${FMT}) AS at, requests, people, customers, drivers, guests, peak_second, DATE_FORMAT(peak_second_at, ${FMT}) AS peak_second_at,
       peak_minute, DATE_FORMAT(peak_minute_at, ${FMT}) AS peak_minute_at, peak_minute_people FROM traffic WHERE span = ? ORDER BY at`,
    [span],
  );

/** الزيارات [Owner, 2026-12-20]. */
describe('الزيارات (e2e)', () => {
  let app: INestApplication<App>;
  let traffic: TrafficService;
  const http = () => request(app.getHttpServer());
  const signIn = async (phone: string) => ({
    Authorization: `Bearer ${(await http().post('/v1/auth/login').send({ phone, password: PASSWORD }).expect(201)).body.accessToken}`,
  });
  const t = (iso: string) => new Date(iso).getTime();

  beforeAll(async () => {
    app = await createTestApp();
    traffic = app.get(TrafficService);
  });
  beforeEach(async () => {
    await traffic.flush();
    await resetDb();
  });
  afterAll(async () => {
    await app.close();
  });

  it('counts each answered request with who sent it, an account by number and a guest by hashed address, and not /v1/health', async () => {
    const id = await insertUser('customer', '01554459196', PASSWORD);
    // The sign-in itself comes from a guest: no account yet.
    const auth = await signIn('01554459196');
    await http().get('/v1/me').set(auth).expect(200);
    await http().get('/v1/me').set(auth).expect(200);
    await http().get('/v1/me').expect(401);
    await http().get('/v1/health').expect(200);
    await traffic.flush();

    const [day] = await rows('day');
    expect(day).toMatchObject({ requests: 4, people: 2, customers: 1, guests: 1 });
    const minutes = await rows('minute');
    expect(minutes.reduce((a, m) => a + m.requests, 0)).toBe(4);
    const who = await sql<{ who: string; kind: string }[]>("SELECT who, kind FROM traffic_people WHERE span = 'day' ORDER BY kind");
    expect(who).toHaveLength(2);
    expect(who[0]).toEqual({ who: `u${id}`, kind: 'customer' });
    expect(who[1]!.kind).toBe('guest');
    expect(who[1]!.who).toMatch(/^g[0-9a-f]{20}$/);
    const [seconds] = await sql<{ n: number }[]>('SELECT CAST(SUM(requests) AS UNSIGNED) AS n FROM traffic_seconds');
    expect(Number(seconds!.n)).toBe(4);
  });

  it('adds up two writes for the same minute (as two API processes would) and keeps each person and peak right', async () => {
    const customer = { id: 7, role: 'customer' as const };
    const driver = { id: 8, role: 'driver' as const };
    // 20:00 Cairo on 2026-12-19 (18:00 UTC).
    traffic.count(customer, undefined, t('2026-12-19T18:00:05.100Z'));
    traffic.count(customer, undefined, t('2026-12-19T18:00:05.200Z'));
    traffic.count(undefined, '41.1.2.3', t('2026-12-19T18:00:06.000Z'));
    await traffic.flush();
    traffic.count(customer, undefined, t('2026-12-19T18:00:05.300Z'));
    traffic.count(driver, undefined, t('2026-12-19T18:00:30.000Z'));
    traffic.count(driver, undefined, t('2026-12-19T18:01:10.000Z'));
    await traffic.flush();

    expect(await rows('minute')).toEqual([
      expect.objectContaining({ at: '2026-12-19T18:00:00', requests: 5, people: 3, customers: 1, drivers: 1, guests: 1, peak_second: 3, peak_second_at: '2026-12-19T18:00:05', peak_minute: 5, peak_minute_people: 3 }),
      expect.objectContaining({ at: '2026-12-19T18:01:00', requests: 1, people: 1, drivers: 1, peak_second: 1 }),
    ]);
    const [hour] = await rows('hour');
    expect(hour).toMatchObject({ at: '2026-12-19T18:00:00', requests: 6, people: 3, peak_second: 3, peak_second_at: '2026-12-19T18:00:05', peak_minute: 5, peak_minute_at: '2026-12-19T18:00:00', peak_minute_people: 3 });
    // The Cairo day of the 19th starts at 22:00 UTC on the 18th.
    const [day] = await rows('day');
    expect(day).toMatchObject({ at: '2026-12-18T22:00:00', requests: 6, people: 3, peak_second: 3, peak_minute: 5 });
  });

  it('reports the period to an admin with the permission, and to no one else', async () => {
    traffic.count({ id: 7, role: 'customer' }, undefined, t('2026-12-19T18:00:05Z'));
    traffic.count({ id: 7, role: 'customer' }, undefined, t('2026-12-19T18:00:05Z'));
    traffic.count({ id: 8, role: 'customer' }, undefined, t('2026-12-19T19:30:00Z'));
    await traffic.flush();
    await insertUser('admin', '01000000001', PASSWORD);
    const admin = await signIn('01000000001');

    const res = await http().get('/v1/admin/reports/traffic?from=2026-12-19&to=2026-12-19').set(admin).expect(200);
    expect(res.body.kpis).toMatchObject({
      requests: 3,
      peakSecond: { requests: 2, at: '2026-12-19T18:00:05.000Z' },
      peakMinute: { requests: 2, at: '2026-12-19T18:00:00.000Z' },
      peakHour: { requests: 2, at: '2026-12-19T18:00:00.000Z' },
      peakDay: { requests: 3, day: '2026-12-19' },
      peopleDay: { people: 2, day: '2026-12-19' },
      peopleMinute: 1,
    });
    expect(res.body.since).toBe('2026-12-19T18:00:00.000Z');
    expect(res.body.hourly[20]).toMatchObject({ hour: 20, requests: 2 });
    expect(res.body.hourly[21]).toMatchObject({ hour: 21, requests: 1 });

    const other = await insertUser('admin', '01100000001', PASSWORD);
    await setPermissions(other, ['reports.peak_hours']);
    await http().get('/v1/admin/reports/traffic').set(await signIn('01100000001')).expect(403);
    await http().get('/v1/admin/reports/traffic').expect(401);
  });

  it('forgets who sent requests and the per-second counts after 30 days, and keeps the totals', async () => {
    const old = new Date(Date.now() - 31 * 24 * 3600_000);
    const recent = new Date(Date.now() - 29 * 24 * 3600_000);
    traffic.count({ id: 7, role: 'customer' }, undefined, old.getTime());
    traffic.count({ id: 7, role: 'customer' }, undefined, recent.getTime());
    await traffic.flush();
    await app.get(RetentionService).sweep();

    const [people] = await sql<{ n: number }[]>("SELECT COUNT(*) AS n FROM traffic_people WHERE span = 'minute'");
    const [seconds] = await sql<{ n: number }[]>('SELECT COUNT(*) AS n FROM traffic_seconds');
    expect(Number(people!.n)).toBe(1);
    expect(Number(seconds!.n)).toBe(1);
    const minutes = await rows('minute');
    expect(minutes).toHaveLength(2);
    expect(minutes.every((m) => m.requests === 1 && m.people === 1)).toBe(true);
  });
});
