import { describe, expect, it } from 'vitest';
import { keepPhotos, partyTabs } from '@/features/chat/chat-logic';

describe('the chats page (B1, items 10 and 11)', () => {
  it('shows a tab per side the account may read, customers first, with the waiting count', () => {
    expect(partyTabs({ driver: 2, customer: 0 })).toEqual([
      { party: 'customer', label: 'العملاء', waiting: 0 },
      { party: 'driver', label: 'المناديب', waiting: 2 },
    ]);
    expect(partyTabs({ driver: 1 })).toEqual([{ party: 'driver', label: 'المناديب', waiting: 1 }]);
    expect(partyTabs({})).toEqual([]);
    expect(partyTabs(undefined)).toEqual([]);
  });

  it('keeps at most 3 photos for an answer, the first picked first', () => {
    expect(keepPhotos(['a'], ['b', 'c'])).toEqual({ photos: ['a', 'b', 'c'], dropped: 0 });
    expect(keepPhotos(['a', 'b'], ['c', 'd', 'e'])).toEqual({ photos: ['a', 'b', 'c'], dropped: 2 });
    expect(keepPhotos(['a', 'b', 'c'], ['d'])).toEqual({ photos: ['a', 'b', 'c'], dropped: 1 });
    expect(keepPhotos([], [])).toEqual({ photos: [], dropped: 0 });
  });
});
