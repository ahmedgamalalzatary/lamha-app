import { describe, expect, it } from 'vitest';
import { loopPlays, ringTitle, unseenCount } from '@/features/partner/ring-logic';

describe('the store’s new-order ring (A3, item 7)', () => {
  it('counts the new orders not seen yet: not answered, popup not closed, details not opened', () => {
    const pending = [{ id: 1 }, { id: 2 }, { id: 3 }];
    expect(unseenCount(pending, new Set())).toBe(3);
    expect(unseenCount(pending, new Set([1, 3]))).toBe(1);
    expect(unseenCount(pending, new Set([1, 2, 3, 9]))).toBe(0);
    // An answered order leaves قيد المراجعة, so it no longer counts even if never seen.
    expect(unseenCount([], new Set())).toBe(0);
    expect(unseenCount(undefined, new Set())).toBe(0);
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
