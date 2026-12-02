import { describe, expect, it } from 'vitest';
import { appVersionRows, appVersionTotals } from '../../src/app-versions-report.js';

const policy = { android: { minBuild: 120, latestBuild: 131 }, ios: { minBuild: 1, latestBuild: 5 } };

describe('تقرير إصدارات التطبيق', () => {
  it('one row per platform and build, newest first, the roles in their own columns, and who an older lowest build would lock out', () => {
    const rows = appVersionRows(
      [
        { platform: 'android', build: 129, role: 'customer', users: 7 },
        { platform: 'android', build: 131, role: 'customer', users: 40 },
        { platform: 'android', build: 131, role: 'driver', users: 3 },
        { platform: 'android', build: 118, role: 'partner', users: 1 },
        { platform: 'ios', build: 5, role: 'customer', users: 9 },
      ],
      policy,
    );
    expect(rows).toEqual([
      { platform: 'android', build: 131, status: 'ok', customers: 40, drivers: 3, partners: 0, users: 43, older: 8 },
      { platform: 'android', build: 129, status: 'update', customers: 7, drivers: 0, partners: 0, users: 7, older: 1 },
      { platform: 'android', build: 118, status: 'blocked', customers: 0, drivers: 0, partners: 1, users: 1, older: 0 },
      { platform: 'ios', build: 5, status: 'ok', customers: 9, drivers: 0, partners: 0, users: 9, older: 0 },
    ]);
  });

  it('totals per platform: everyone active, on the latest build, and still on an older one', () => {
    const rows = appVersionRows(
      [
        { platform: 'android', build: 129, role: 'customer', users: 7 },
        { platform: 'android', build: 131, role: 'driver', users: 3 },
      ],
      policy,
    );
    expect(appVersionTotals(rows)).toEqual({
      android: { users: 10, latest: 3, older: 7 },
      ios: { users: 0, latest: 0, older: 0 },
    });
  });
});
