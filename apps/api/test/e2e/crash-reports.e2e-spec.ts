import type { INestApplication } from '@nestjs/common';
import { CRASH_REPORT_LIMITS, CRASH_REPORTS_PAGE_SIZE, type CrashReportInput, type CrashReportPage } from '@tawsela/shared';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppVersionService } from '../../src/modules/app-version/app-version.service.js';
import { RetentionService } from '../../src/modules/maintenance/retention.service.js';
import { createTestApp } from '../utils/app.js';
import { insertUser, resetDb, sql } from '../utils/db.js';

const PASSWORD = 'secret123';

const report = (over: Partial<CrashReportInput> = {}): CrashReportInput => ({
  name: 'TypeError',
  message: "Cannot read property 'id' of undefined",
  stack: 'TypeError: Cannot read property...\n    at HomeScreen (index.android.bundle:1:2)',
  componentStack: '\n    in HomeScreen\n    in RootLayout',
  screen: '/(customer)/(tabs)/home',
  fatal: true,
  platform: 'android',
  build: 104,
  version: '1.0.0',
  happenedAt: '2026-11-30T00:08:00.000Z',
  device: {
    brand: 'TECNO',
    manufacturer: 'TECNO MOBILE LIMITED',
    model: 'TECNO KJ5',
    modelId: 'KJ5',
    osName: 'Android',
    osVersion: '14',
    apiLevel: 34,
    totalMemory: 4_000_000_000,
    isDevice: true,
    screenWidth: 382,
    screenHeight: 850,
    pixelRatio: 2.75,
    locale: 'ar-EG',
    timeZone: 'Africa/Cairo',
  },
  ...over,
});

/** Crash reports (owner 2026-11-30): the app sends what failed; admins read it; 90 days, then gone. */
describe('/v1/crash-reports (e2e)', () => {
  let app: INestApplication<App>;
  const http = () => request(app.getHttpServer());
  const signIn = async (phone: string) => ({
    Authorization: `Bearer ${(await http().post('/v1/auth/login').send({ phone, password: PASSWORD }).expect(201)).body.accessToken}`,
  });
  const list = async (auth: { Authorization: string }, before?: number) =>
    (await http().get(`/v1/admin/crash-reports${before ? `?before=${before}` : ''}`).set(auth).expect(200)).body as CrashReportPage;

  beforeAll(async () => {
    app = await createTestApp();
  });
  beforeEach(async () => {
    await resetDb();
  });
  afterEach(() => vi.restoreAllMocks());
  afterAll(async () => {
    await app.close();
  });

  it('takes a report from anyone; the account comes from the sign-in, never from the report', async () => {
    await insertUser('admin', '01000000001', PASSWORD);
    const customer = await insertUser('customer', '01554459196', PASSWORD);
    await sql('UPDATE users SET first_name = ?, last_name = ? WHERE id = ?', ['أحمد', 'جمال', customer]);
    const admin = await signIn('01000000001');

    // Signed out (a crash before sign-in).
    await http().post('/v1/crash-reports').send(report({ screen: '/welcome' })).expect(204);
    // Signed in.
    await http().post('/v1/crash-reports').set(await signIn('01554459196')).send(report()).expect(204);
    // A sign-in that is no longer good still delivers the report, with no account on it.
    await http().post('/v1/crash-reports').set({ Authorization: 'Bearer not-a-token' }).send(report({ screen: '/stale' })).expect(204);
    // An account named inside the report itself is refused, not trusted.
    await http().post('/v1/crash-reports').send({ ...report(), userId: customer }).expect(400);

    const page = await list(admin);
    expect(page.next).toBeNull();
    expect(page.reports.map((r) => r.screen)).toEqual(['/stale', '/(customer)/(tabs)/home', '/welcome']);
    expect(page.reports.map((r) => r.user)).toEqual([null, { id: customer, name: 'أحمد جمال', phone: '01554459196' }, null]);
    const [, signedIn] = page.reports;
    expect(signedIn).toMatchObject({ ...report(), user: { id: customer } });
    expect(Date.parse(signedIn!.receivedAt)).toBeGreaterThan(Date.now() - 60_000);
  });

  it('refuses a report that is malformed or too long', async () => {
    const send = (body: unknown) => http().post('/v1/crash-reports').send(body as object);
    await send({ ...report(), message: 'x'.repeat(CRASH_REPORT_LIMITS.message + 1) }).expect(400);
    await send({ ...report(), stack: 'x'.repeat(CRASH_REPORT_LIMITS.stack + 1) }).expect(400);
    await send({ ...report(), platform: 'web' }).expect(400);
    await send({ ...report(), build: 0 }).expect(400);
    await send({ ...report(), happenedAt: 'yesterday' }).expect(400);
    await send({ ...report(), device: [] }).expect(400);
    await send({ ...report(), device: { ...report().device, imei: '356938035643809' } }).expect(400);
    await send({ ...report(), device: { model: 'x'.repeat(CRASH_REPORT_LIMITS.short + 1) } }).expect(400);
    // Only what a fix needs: a report with just the required fields and an empty phone is fine.
    await send({ name: 'Error', message: 'boom', fatal: false, platform: 'ios', build: 3, happenedAt: '2026-11-30T00:00:00Z', device: {} }).expect(204);
    expect(await sql<{ n: number }[]>('SELECT COUNT(*) AS n FROM crash_reports')).toEqual([{ n: 1 }]);
  });

  it('a build the API refuses can still report its crash', async () => {
    vi.spyOn(app.get(AppVersionService), 'policy').mockReturnValue({ android: { minBuild: 200, latestBuild: 200 }, ios: { minBuild: 1, latestBuild: 1 } });
    await http().post('/v1/crash-reports').set('x-app-build', '104').set('x-app-platform', 'android').send(report()).expect(204);
    await http().get('/v1/catalog/cuisines').set('x-app-build', '104').set('x-app-platform', 'android').expect(426);
  });

  it('limits how often one address can send', async () => {
    const send = () => http().post('/v1/crash-reports').set('X-Test-Rate-Limit', '1').send(report());
    let status = 204;
    let sent = 0;
    while (status === 204 && sent < 100) {
      status = (await send()).status;
      if (status === 204) sent++;
    }
    expect(status).toBe(429);
    expect(sent).toBeGreaterThanOrEqual(10);
    expect(sent).toBeLessThan(100);
  });

  it('only admins read them, newest first, a page at a time', async () => {
    await insertUser('admin', '01000000001', PASSWORD);
    await insertUser('customer', '01554459196', PASSWORD);
    await http().get('/v1/admin/crash-reports').expect(401);
    await http().get('/v1/admin/crash-reports').set(await signIn('01554459196')).expect(403);

    for (let i = 0; i < CRASH_REPORTS_PAGE_SIZE + 2; i++) await http().post('/v1/crash-reports').send(report({ message: `crash ${i}` })).expect(204);
    const admin = await signIn('01000000001');
    const first = await list(admin);
    expect(first.reports).toHaveLength(CRASH_REPORTS_PAGE_SIZE);
    expect(first.reports[0]!.message).toBe(`crash ${CRASH_REPORTS_PAGE_SIZE + 1}`);
    const second = await list(admin, first.next!);
    expect(second.reports.map((r) => r.message)).toEqual(['crash 1', 'crash 0']);
    expect(second.next).toBeNull();
  });

  it('the hourly sweep deletes reports older than 90 days', async () => {
    await http().post('/v1/crash-reports').send(report({ message: 'old' })).expect(204);
    await http().post('/v1/crash-reports').send(report({ message: 'recent' })).expect(204);
    await sql("UPDATE crash_reports SET received_at = UTC_TIMESTAMP() - INTERVAL 91 DAY WHERE message = 'old'");
    await sql("UPDATE crash_reports SET received_at = UTC_TIMESTAMP() - INTERVAL 89 DAY WHERE message = 'recent'");

    await app.get(RetentionService).sweep();

    expect(await sql<{ message: string }[]>('SELECT message FROM crash_reports')).toEqual([{ message: 'recent' }]);
  });
});
