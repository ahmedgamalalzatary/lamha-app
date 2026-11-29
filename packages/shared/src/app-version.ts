// The app version check (L13, owner 2026-11-29: in the first build users install). The app sends its
// store build number (Android's versionCode, iOS's buildNumber) and platform on every call. The admin
// sets each platform's minimum and latest build and the update link. Below the minimum the API refuses
// the call (426 UPGRADE_REQUIRED) and the app shows a screen that cannot be closed; below the latest it
// asks once per new build. Calls without the build (the dashboard, old tools) are never refused.

export const APP_PLATFORMS = ['android', 'ios'] as const;
export type AppPlatform = (typeof APP_PLATFORMS)[number];

/** Request headers, lower-case as Node reads them. */
export const APP_VERSION_HEADERS = { build: 'x-app-build', platform: 'x-app-platform' } as const;

export interface PlatformVersion {
  /** Builds below this are refused. */
  minBuild: number;
  /** Builds below this are asked to update. */
  latestBuild: number;
  /** Where the update is (the store page, or the APK's link); '' while nobody is asked. */
  storeUrl: string;
}

/** GET /v1/app/version-policy; PUT /v1/admin/settings/app-version takes the same. */
export type VersionPolicy = Record<AppPlatform, PlatformVersion>;

export const APP_BUILD_MAX = 2_100_000_000;

export function versionStatus(build: number, p: Pick<PlatformVersion, 'minBuild' | 'latestBuild'>): 'blocked' | 'update' | 'ok' {
  if (build < p.minBuild) return 'blocked';
  return build < p.latestBuild ? 'update' : 'ok';
}

/** The build header, or null when it is missing or not a whole number from 1. */
export function readAppBuild(raw: string | undefined): number | null {
  if (!raw || !/^\d{1,10}$/.test(raw)) return null;
  const n = Number(raw);
  return n >= 1 && n <= APP_BUILD_MAX ? n : null;
}

/** Why a platform's setting cannot be saved: the latest below the minimum, or no web link while builds are asked to update. */
export function appVersionProblem(p: PlatformVersion): 'order' | 'link' | null {
  if (p.latestBuild < p.minBuild) return 'order';
  const asks = p.minBuild > 1 || p.latestBuild > 1;
  return asks && !/^https:\/\/\S+$/.test(p.storeUrl.trim()) ? 'link' : null;
}
