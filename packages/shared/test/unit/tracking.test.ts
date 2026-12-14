import { describe, expect, it } from 'vitest';
import { awayKm, etaMinutes, isTracked, keepSpot, newerSpot, saveDue, sendDue, spotStale, staleMinutes, TRACKING } from '../../src/tracking.js';

const HOME = { lat: 29.3264, lng: 30.8428 };
// About 2 km south of HOME.
const TWO_KM = { lat: 29.3084, lng: 30.8428 };

describe('live tracking: who is tracked (contract §8.8)', () => {
  it('only a delivery that is out for delivery', () => {
    expect(isTracked('out_for_delivery', 'delivery')).toBe(true);
    for (const status of ['pending_review', 'awaiting_approval', 'preparing', 'ready', 'delivered', 'rejected', 'cancelled'] as const) {
      expect(isTracked(status, 'delivery')).toBe(false);
    }
    expect(isTracked('out_for_delivery', 'pickup')).toBe(false);
  });
});

describe('live tracking: the free estimate (straight line, 20 km/h)', () => {
  it('is the straight line from him to the home, to one decimal', () => {
    expect(awayKm(TWO_KM, HOME)).toBe(2);
    expect(awayKm(null, HOME)).toBeNull();
    expect(awayKm(TWO_KM, null)).toBeNull();
  });

  it('is the minutes at 20 km/h, rounded up, at least 1', () => {
    expect(TRACKING.speedKmh).toBe(20);
    expect(etaMinutes(2)).toBe(6);
    expect(etaMinutes(3.4)).toBe(11);
    expect(etaMinutes(0.05)).toBe(1);
    expect(etaMinutes(0)).toBe(1);
  });
});

describe('live tracking: a stale spot', () => {
  const at = '2026-12-14T10:00:00.000Z';
  const later = (ms: number) => new Date(Date.parse(at) + ms);

  it('is stale once older than 60 seconds', () => {
    expect(spotStale(at, later(60_000))).toBe(false);
    expect(spotStale(at, later(60_001))).toBe(true);
  });

  it('says how many whole minutes old it is, at least 1', () => {
    expect(staleMinutes(at, later(61_000))).toBe(1);
    expect(staleMinutes(at, later(3 * 60_000 + 59_000))).toBe(3);
  });
});

describe('live tracking: when the driver app sends (contract §10)', () => {
  const here = { lat: 29.3, lng: 30.84 };
  // About 55 m and 33 m north.
  const far = { lat: 29.3005, lng: 30.84 };
  const near = { lat: 29.3003, lng: 30.84 };

  it('sends the first spot at once, then every 10 seconds even standing still', () => {
    expect(sendDue(undefined, 1_000, here)).toBe(true);
    expect(sendDue({ ...here, at: 0 }, 9_999, here)).toBe(false);
    expect(sendDue({ ...here, at: 0 }, 10_000, here)).toBe(true);
  });

  it('sends sooner after 50 m, but never within 5 seconds (the API would drop it)', () => {
    expect(sendDue({ ...here, at: 0 }, 5_000, far)).toBe(true);
    expect(sendDue({ ...here, at: 0 }, 4_999, far)).toBe(false);
    expect(sendDue({ ...here, at: 0 }, 6_000, near)).toBe(false);
  });
});

describe('live tracking: the server keeps and saves (contract §10)', () => {
  it('keeps at most one spot every 5 seconds per delivery man', () => {
    expect(keepSpot(undefined, 1_000)).toBe(true);
    expect(keepSpot(10_000, 14_999)).toBe(false);
    expect(keepSpot(10_000, 15_000)).toBe(true);
  });

  it('saves his last known spot after 2 minutes quiet, or every 5 minutes while he moves; never twice the same', () => {
    const t0 = 1_000_000;
    // Moving: the last spot just now, last saved (or first seen) 4:59 ago, then 5:00 ago.
    expect(saveDue({ at: t0, dirty: true, lastSave: t0 - 299_999 }, t0)).toBe(false);
    expect(saveDue({ at: t0, dirty: true, lastSave: t0 - 300_000 }, t0)).toBe(true);
    // Quiet: no spot for 1:59, then 2:00.
    expect(saveDue({ at: t0, dirty: true, lastSave: t0 }, t0 + 119_999)).toBe(false);
    expect(saveDue({ at: t0, dirty: true, lastSave: t0 }, t0 + 120_000)).toBe(true);
    // Already saved: nothing new to write.
    expect(saveDue({ at: t0, dirty: false, lastSave: t0 - 600_000 }, t0 + 600_000)).toBe(false);
  });
});

describe('live tracking: two copies of his spot (a late read against a live one)', () => {
  const old = { lat: 1, lng: 1, at: '2026-12-14T10:00:00.000Z' };
  const fresh = { lat: 2, lng: 2, at: '2026-12-14T10:00:10.000Z' };
  it('keeps the newer one, whichever came last', () => {
    expect(newerSpot(fresh, old)).toBe(fresh);
    expect(newerSpot(old, fresh)).toBe(fresh);
  });
  it('keeps the one there is', () => {
    expect(newerSpot(null, fresh)).toBe(fresh);
    expect(newerSpot(fresh, null)).toBe(fresh);
    expect(newerSpot(null, null)).toBeNull();
  });
});
