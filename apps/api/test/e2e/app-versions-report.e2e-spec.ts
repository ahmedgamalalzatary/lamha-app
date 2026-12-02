import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppVersionService } from '../../src/modules/app-version/app-version.service.js';
import { createTestApp } from '../utils/app.js';
import { insertUser, resetDb, sql } from '../utils/db.js';

const PASSWORD = 'secret123';

interface Seen {
  app_build: number | null;
  app_platform: string | null;
  /** Seconds since app_seen_at, by MySQL's UTC clock (the API writes UTC). */
  age: number | null;
  updated_at: string;
}

describe('تقرير إصدارات التطبيق (e2e)', () => {
  let app: INestApplication<App>;
  const http = () => request(app.getHttpServer());
  const signIn = async (phone: string) => ({
    Authorization: `Bearer ${(await http().post('/v1/auth/login').send({ phone, password: PASSWORD }).expect(201)).body.accessToken}`,
  });
  const seen = async (id: number) => (await sql<Seen[]>("SELECT app_build, app_platform, TIMESTAMPDIFF(SECOND, app_seen_at, UTC_TIMESTAMP()) AS age, DATE_FORMAT(updated_at, '%Y-%m-%d %H:%i:%s') AS updated_at FROM users WHERE id = ?", [id]))[0]!;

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

  it("keeps a signed-in account's last build and platform, at most once every 6 hours for the same build", async () => {
    const id = await insertUser('customer', '01554459196', PASSWORD);
    const auth = await signIn('01554459196');
    await sql("UPDATE users SET updated_at = '2026-01-01 00:00:00' WHERE id = ?", [id]);

    // The dashboard and a browser send no build: nothing is kept.
    await http().get('/v1/me').set(auth).expect(200);
    expect(await seen(id)).toMatchObject({ app_build: null, app_platform: null, age: null });

    await http().get('/v1/me').set(auth).set('x-app-build', '129').set('x-app-platform', 'android').expect(200);
    const first = await seen(id);
    expect(first).toMatchObject({ app_build: 129, app_platform: 'android' });
    expect(first.age).toBeLessThan(60);
    // Not a change to the account.
    expect(first.updated_at).toBe('2026-01-01 00:00:00');

    // The same build within 6 hours: not written again.
    await sql("UPDATE users SET app_seen_at = UTC_TIMESTAMP() - INTERVAL 5 HOUR WHERE id = ?", [id]);
    await http().get('/v1/me').set(auth).set('x-app-build', '129').set('x-app-platform', 'android').expect(200);
    expect((await seen(id)).age).toBeGreaterThanOrEqual(5 * 3600);

    // 6 hours later it is.
    await sql("UPDATE users SET app_seen_at = UTC_TIMESTAMP() - INTERVAL 7 HOUR WHERE id = ?", [id]);
    await http().get('/v1/me').set(auth).set('x-app-build', '129').set('x-app-platform', 'android').expect(200);
    expect((await seen(id)).age).toBeLessThan(60);

    // A new build (the user updated) is kept at once; a bad header is ignored.
    await http().get('/v1/me').set(auth).set('x-app-build', '131').set('x-app-platform', 'android').expect(200);
    expect(await seen(id)).toMatchObject({ app_build: 131, app_platform: 'android' });
    await http().get('/v1/me').set(auth).set('x-app-build', '140').set('x-app-platform', 'web').expect(200);
    await http().get('/v1/me').set(auth).set('x-app-build', 'x').set('x-app-platform', 'ios').expect(200);
    expect(await seen(id)).toMatchObject({ app_build: 131, app_platform: 'android' });
  });

  it('counts the accounts active in the last 30 days per platform, build and role; admins only', async () => {
    vi.spyOn(app.get(AppVersionService), 'policy').mockReturnValue({ android: { minBuild: 120, latestBuild: 131 }, ios: { minBuild: 1, latestBuild: 1 } });
    await insertUser('admin', '01000000001', PASSWORD);
    const put = async (role: 'customer' | 'driver' | 'partner' | 'admin', phone: string, build: number, platform: string, daysAgo: number) => {
      const id = await insertUser(role, phone, PASSWORD);
      await sql('UPDATE users SET app_build = ?, app_platform = ?, app_seen_at = UTC_TIMESTAMP() - INTERVAL ? DAY WHERE id = ?', [build, platform, daysAgo, id]);
      return id;
    };
    await put('customer', '01100000001', 131, 'android', 0);
    await put('customer', '01100000002', 131, 'android', 29);
    await put('driver', '01100000003', 131, 'android', 1);
    await put('customer', '01100000004', 129, 'android', 3);
    await put('partner', '01100000005', 118, 'android', 2);
    await put('customer', '01100000006', 1, 'ios', 0);
    // Not counted: quiet for over 30 days, deleted, or an admin.
    await put('customer', '01100000007', 125, 'android', 31);
    const gone = await put('customer', '01100000008', 125, 'android', 0);
    await sql('UPDATE users SET deleted_at = UTC_TIMESTAMP() WHERE id = ?', [gone]);
    await put('admin', '01100000009', 125, 'android', 0);

    const res = await http().get('/v1/admin/reports/app-versions').set(await signIn('01000000001')).expect(200);
    expect(res.body).toEqual({
      days: 30,
      policy: { android: { minBuild: 120, latestBuild: 131 }, ios: { minBuild: 1, latestBuild: 1 } },
      rows: [
        { platform: 'android', build: 131, status: 'ok', customers: 2, drivers: 1, partners: 0, users: 3, older: 2 },
        { platform: 'android', build: 129, status: 'update', customers: 1, drivers: 0, partners: 0, users: 1, older: 1 },
        { platform: 'android', build: 118, status: 'blocked', customers: 0, drivers: 0, partners: 1, users: 1, older: 0 },
        { platform: 'ios', build: 1, status: 'ok', customers: 1, drivers: 0, partners: 0, users: 1, older: 0 },
      ],
    });

    await http().get('/v1/admin/reports/app-versions').set(await signIn('01100000001')).expect(403);
    await http().get('/v1/admin/reports/app-versions').expect(401);
  });
});
