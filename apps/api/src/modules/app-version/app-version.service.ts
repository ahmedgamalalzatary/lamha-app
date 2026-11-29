import { BadRequestException, Injectable } from '@nestjs/common';
import { APP_PLATFORMS, type AppPlatform, appVersionProblem, type PlatformVersion, type VersionPolicy } from '@tawsela/shared';
import { type Db, InjectDb } from '../../core/db/db.module.js';
import { appVersions } from './app-version.schema.js';

/** Every call from the app is checked against the policy, so it is kept in memory for a short while. */
const CACHE_MS = 30_000;
const ASK_NOBODY: PlatformVersion = { minBuild: 1, latestBuild: 1, storeUrl: '' };

/** The app version policy (L13): each platform's minimum and latest build and the update link. */
@Injectable()
export class AppVersionService {
  private cached: { policy: VersionPolicy; at: number } | null = null;

  constructor(@InjectDb() private readonly db: Db) {}

  async policy(): Promise<VersionPolicy> {
    if (this.cached && Date.now() - this.cached.at < CACHE_MS) return this.cached.policy;
    const rows = await this.db.select().from(appVersions);
    const of = (p: AppPlatform): PlatformVersion => {
      const row = rows.find((r) => r.platform === p);
      return row ? { minBuild: row.minBuild, latestBuild: row.latestBuild, storeUrl: row.storeUrl } : ASK_NOBODY;
    };
    const policy = { android: of('android'), ios: of('ios') };
    this.cached = { policy, at: Date.now() };
    return policy;
  }

  async save(input: VersionPolicy): Promise<VersionPolicy> {
    for (const p of APP_PLATFORMS) {
      const problem = appVersionProblem(input[p]);
      if (problem) throw new BadRequestException(problem === 'order' ? `${p}: the latest build is below the minimum` : `${p}: add the update link (https://…)`);
    }
    await this.db.transaction(async (tx) => {
      for (const p of APP_PLATFORMS) {
        const v = { minBuild: input[p].minBuild, latestBuild: input[p].latestBuild, storeUrl: input[p].storeUrl.trim() };
        await tx.insert(appVersions).values({ platform: p, ...v }).onDuplicateKeyUpdate({ set: v });
      }
    });
    this.cached = null;
    return this.policy();
  }
}
