import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { createTestApp } from '../utils/app.js';
import { insertUser, resetDb, sql } from '../utils/db.js';

const PASSWORD = 'secret123';
const STORE = 'https://play.google.com/store/apps/details?id=com.wassal.app';

describe('the app version check (e2e, L13)', () => {
  let app: INestApplication<App>;
  const http = () => request(app.getHttpServer());
  let admin: { Authorization: string };

  const policy = { android: { minBuild: 10, latestBuild: 14, storeUrl: STORE }, ios: { minBuild: 1, latestBuild: 1, storeUrl: '' } };
  const save = (body: object) => http().put('/v1/admin/settings/app-version').set(admin).send(body);
  const asBuild = (path: string, build: string, platform = 'android') => http().get(path).set('x-app-build', build).set('x-app-platform', platform);

  beforeAll(async () => {
    app = await createTestApp();
  });
  beforeEach(async () => {
    await resetDb();
    // resetDb empties every table; the migration's two rows are put back as it leaves them.
    await sql("INSERT INTO app_versions (platform, min_build, latest_build, store_url) VALUES ('android', 1, 1, ''), ('ios', 1, 1, '')");
    await insertUser('admin', '01000000001', PASSWORD);
    admin = { Authorization: `Bearer ${(await http().post('/v1/auth/login').send({ phone: '01000000001', password: PASSWORD }).expect(201)).body.accessToken}` };
  });
  afterAll(async () => {
    await app.close();
  });

  it('starts asking nobody; the policy is open to anyone', async () => {
    expect((await http().get('/v1/app/version-policy').expect(200)).body).toEqual({
      android: { minBuild: 1, latestBuild: 1, storeUrl: '' },
      ios: { minBuild: 1, latestBuild: 1, storeUrl: '' },
    });
  });

  it('the admin sets each platform; a latest below the minimum, or no link while asking, is refused', async () => {
    await save({ ...policy, android: { ...policy.android, latestBuild: 9 } }).expect(400);
    await save({ ...policy, android: { ...policy.android, storeUrl: '' } }).expect(400);
    await save(policy).set({ Authorization: 'Bearer nope' }).expect(401);
    expect((await save(policy).expect(200)).body).toEqual(policy);
    expect((await http().get('/v1/app/version-policy').expect(200)).body).toEqual(policy);
    expect((await http().get('/v1/admin/settings/app-version').set(admin).expect(200)).body).toEqual(policy);
    expect(await sql("SELECT action FROM audit_log WHERE action = 'settings.app_version'")).toHaveLength(1);
  });

  it('a build below the minimum gets 426 on any call, before sign-in checks; the policy and health still answer', async () => {
    await save(policy).expect(200);
    await asBuild('/v1/catalog/cuisines', '9')
      .expect(426)
      .expect(({ body }) => expect(body).toMatchObject({ code: 'UPGRADE_REQUIRED' }));
    await asBuild('/v1/me', '9').expect(426);
    await asBuild('/v1/app/version-policy', '9').expect(200);
    await asBuild('/v1/health', '9').expect(200);

    // At the minimum or above, below the latest: served; the app asks on its own.
    await asBuild('/v1/catalog/cuisines', '10').expect(200);
    // Another platform has its own minimum.
    await asBuild('/v1/catalog/cuisines', '9', 'ios').expect(200);
    // No build sent (the dashboard), or one that is not a number: never refused.
    await http().get('/v1/catalog/cuisines').expect(200);
    await asBuild('/v1/catalog/cuisines', 'web').expect(200);
  });
});
