import { describe, expect, it } from 'vitest';
import { loopPlays, ringTitle, waitingCount } from '@/features/partner/ring-logic';

describe('the store’s new-order ring (A3, item 7; owner 2026-12-23: until answered)', () => {
  it('counts every order still in قيد المراجعة: closing its popup or opening it does not stop the ring', () => {
    expect(waitingCount([{ id: 1 }, { id: 2 }, { id: 3 }])).toBe(3);
    // An answered order leaves قيد المراجعة, so it no longer counts.
    expect(waitingCount([])).toBe(0);
    expect(waitingCount(undefined)).toBe(0);
  });

  it('blinks "(N) طلب جديد" in the tab title, plural from two', () => {
    expect(ringTitle(1)).toBe('(1) طلب جديد');
    expect(ringTitle(2)).toBe('(2) طلبات جديدة');
    expect(ringTitle(12)).toBe('(12) طلبات جديدة');
  });

  it('plays the loop only while wanted, the page unlocked and not muted', () => {
    expect(loopPlays({ wanted: true, unlocked: true, muted: false })).toBe(true);
    expect(loopPlays({ wanted: false, unlocked: true, muted: false })).toBe(false);
    expect(loopPlays({ wanted: true, unlocked: false, muted: false })).toBe(false);
    expect(loopPlays({ wanted: true, unlocked: true, muted: true })).toBe(false);
  });
});
