// The app version check (L13, owner 2026-11-29: in the first build users install). The app sends its
// store build number (Android's versionCode, iOS's buildNumber) and platform on every call. Each
// platform's lowest working build and latest build are set in the API's code (app-version.policy.ts)
// and change with a deploy [Owner, 2026-11-29: not an admin setting]. Below the lowest the API refuses
// the call (426 UPGRADE_REQUIRED) and the app shows a screen that cannot be closed, telling the user to
// update from their store; below the latest it says so once per new build. No link: the user updates
// from whatever store they installed from. Calls without the build (the dashboard) are never refused.

export const APP_PLATFORMS = ['android', 'ios'] as const;
export type AppPlatform = (typeof APP_PLATFORMS)[number];

/** Request headers, lower-case as Node reads them. */
export const APP_VERSION_HEADERS = { build: 'x-app-build', platform: 'x-app-platform' } as const;

export interface PlatformVersion {
  /** Builds below this are refused. */
  minBuild: number;
  /** Builds below this are told a newer one exists. */
  latestBuild: number;
}

/** GET /v1/app/version-policy */
export type VersionPolicy = Record<AppPlatform, PlatformVersion>;

export const APP_BUILD_MAX = 2_100_000_000;

export function versionStatus(build: number, p: PlatformVersion): 'blocked' | 'update' | 'ok' {
  if (build < p.minBuild) return 'blocked';
  return build < p.latestBuild ? 'update' : 'ok';
}

/** The build header, or null when it is missing or not a whole number from 1. */
export function readAppBuild(raw: string | undefined): number | null {
  if (!raw || !/^\d{1,10}$/.test(raw)) return null;
  const n = Number(raw);
  return n >= 1 && n <= APP_BUILD_MAX ? n : null;
}

/** A policy the code may ship: whole builds from 1, the latest never below the lowest. */
export function policyProblem(policy: VersionPolicy): string | null {
  for (const p of APP_PLATFORMS) {
    const { minBuild, latestBuild } = policy[p];
    if (![minBuild, latestBuild].every((n) => Number.isInteger(n) && n >= 1 && n <= APP_BUILD_MAX)) return `${p}: builds are whole numbers from 1`;
    if (latestBuild < minBuild) return `${p}: the latest build is below the lowest`;
  }
  return null;
}
