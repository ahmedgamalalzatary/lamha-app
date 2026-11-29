import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppVersionService } from '../../src/modules/app-version/app-version.service.js';
import { APP_VERSION_POLICY } from '../../src/modules/app-version/app-version.policy.js';
import { createTestApp } from '../utils/app.js';

describe('the app version check (e2e, L13)', () => {
  let app: INestApplication<App>;
  const http = () => request(app.getHttpServer());
  const asBuild = (path: string, build: string, platform = 'android') => http().get(path).set('x-app-build', build).set('x-app-platform', platform);

  beforeAll(async () => {
    app = await createTestApp();
  });
  afterEach(() => vi.restoreAllMocks());
  afterAll(async () => {
    await app.close();
  });

  it("serves the code's policy to anyone; it ships asking nobody", async () => {
    expect((await http().get('/v1/app/version-policy').expect(200)).body).toEqual(APP_VERSION_POLICY);
    expect(APP_VERSION_POLICY).toEqual({ android: { minBuild: 1, latestBuild: 1 }, ios: { minBuild: 1, latestBuild: 1 } });
  });

  it('a build below the lowest gets 426 on any call, before sign-in checks; the policy and health still answer', async () => {
    // The policy a later release would set in app-version.policy.ts.
    vi.spyOn(app.get(AppVersionService), 'policy').mockReturnValue({ android: { minBuild: 10, latestBuild: 14 }, ios: { minBuild: 1, latestBuild: 1 } });
    await asBuild('/v1/catalog/cuisines', '9')
      .expect(426)
      .expect(({ body }) => expect(body).toMatchObject({ code: 'UPGRADE_REQUIRED' }));
    await asBuild('/v1/me', '9').expect(426);
    await asBuild('/v1/app/version-policy', '9').expect(200);
    await asBuild('/v1/health', '9').expect(200);
    // Express matches paths whatever their case, so the exempt ones do too.
    await asBuild('/v1/App/Version-Policy', '9').expect(200);

    // At the lowest or above, below the latest: served; the app tells the user on its own.
    await asBuild('/v1/catalog/cuisines', '10').expect(200);
    // Another platform has its own lowest build.
    await asBuild('/v1/catalog/cuisines', '9', 'ios').expect(200);
    // No build sent (the dashboard), or one that is not a number: never refused.
    await http().get('/v1/catalog/cuisines').expect(200);
    await asBuild('/v1/catalog/cuisines', 'web').expect(200);
  });
});
