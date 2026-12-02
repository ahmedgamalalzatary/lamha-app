// تقرير إصدارات التطبيق [Owner, 2026-12-02: a report page, every account type that uses the app]:
// how many accounts used each app build lately, so an old build is kept working until nobody is on
// it, and minBuild is raised only when the users it would lock out are few or none. The API keeps
// each account's last build, platform and when it last called with it (users.app_*); the app sends
// them on every call (L13). Guests (no account) are not counted.
import { APP_PLATFORMS, type AppPlatform, type VersionPolicy, versionStatus } from './app-version.js';

/** "Active": called the API with that build within this many days. */
export const APP_ACTIVE_DAYS = 30;

/** The API rewrites an account's same build and platform at most this often [Owner, 2026-12-02: 6 hours]. */
export const APP_SEEN_EVERY_MS = 6 * 60 * 60 * 1000;

/** The account types the app serves (admins use the dashboard only). */
export const APP_USER_ROLES = ['customer', 'driver', 'partner'] as const;
export type AppUserRole = (typeof APP_USER_ROLES)[number];

/** Accounts of one role last seen on one build. */
export interface AppBuildCount {
  platform: AppPlatform;
  build: number;
  role: AppUserRole;
  users: number;
}

/** One build of one platform. */
export interface AppVersionRow {
  platform: AppPlatform;
  build: number;
  /** Against the policy now: refused, told to update, or current. */
  status: 'blocked' | 'update' | 'ok';
  customers: number;
  drivers: number;
  partners: number;
  users: number;
  /** Accounts on older builds of the platform: the ones locked out if the lowest build became this one. */
  older: number;
}

/** GET /v1/admin/reports/app-versions */
export interface AppVersionsReport {
  days: number;
  policy: VersionPolicy;
  rows: AppVersionRow[];
}

const ROLE_COLUMN = { customer: 'customers', driver: 'drivers', partner: 'partners' } as const;

/** One row per platform and build, each platform's newest build first. */
export function appVersionRows(counts: AppBuildCount[], policy: VersionPolicy): AppVersionRow[] {
  const rows = new Map<string, AppVersionRow>();
  for (const c of counts) {
    const key = `${c.platform}:${c.build}`;
    let row = rows.get(key);
    if (!row) {
      row = { platform: c.platform, build: c.build, status: versionStatus(c.build, policy[c.platform]), customers: 0, drivers: 0, partners: 0, users: 0, older: 0 };
      rows.set(key, row);
    }
    row[ROLE_COLUMN[c.role]] += c.users;
    row.users += c.users;
  }
  const sorted = [...rows.values()].sort((a, b) => APP_PLATFORMS.indexOf(a.platform) - APP_PLATFORMS.indexOf(b.platform) || b.build - a.build);
  for (const p of APP_PLATFORMS) {
    let below = 0;
    for (const row of sorted.filter((r) => r.platform === p).reverse()) {
      row.older = below;
      below += row.users;
    }
  }
  return sorted;
}

/** Per platform: every active account, those on the latest build (or newer), and those on an older one. */
export function appVersionTotals(rows: AppVersionRow[]): Record<AppPlatform, { users: number; latest: number; older: number }> {
  const totals = Object.fromEntries(APP_PLATFORMS.map((p) => [p, { users: 0, latest: 0, older: 0 }])) as Record<AppPlatform, { users: number; latest: number; older: number }>;
  for (const r of rows) {
    const t = totals[r.platform];
    t.users += r.users;
    if (r.status === 'ok') t.latest += r.users;
    else t.older += r.users;
  }
  return totals;
}
