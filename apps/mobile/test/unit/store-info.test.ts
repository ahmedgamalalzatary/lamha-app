import { daysAgo, hoursLine, storeLink } from '@/features/store/store-info';

describe('store info sheet and reviews (L2 #5)', () => {
  it('counts whole days since a review', () => {
    const now = new Date('2026-11-28T12:00:00Z');
    expect(daysAgo('2026-11-28T01:00:00Z', now)).toBe(0);
    expect(daysAgo('2026-11-27T11:00:00Z', now)).toBe(1);
    expect(daysAgo('2026-11-24T12:00:00Z', now)).toBe(4);
    // A clock a little behind the server never reads a negative day.
    expect(daysAgo('2026-11-28T12:05:00Z', now)).toBe(0);
  });

  it('reads the hours: all day, open until, opens at, or closed by the switch', () => {
    const hours = { opensAt: '10:00', closesAt: '02:00' };
    expect(hoursLine({ isOpen: true, opensAt: null, hours: { opensAt: '00:00', closesAt: '00:00' } })).toEqual({ kind: 'allDay' });
    expect(hoursLine({ isOpen: true, opensAt: null, hours })).toEqual({ kind: 'openUntil', time: '02:00' });
    expect(hoursLine({ isOpen: false, opensAt: '10:00', hours })).toEqual({ kind: 'opensAt', time: '10:00' });
    expect(hoursLine({ isOpen: false, opensAt: null, hours })).toEqual({ kind: 'closed' });
  });

  it('links to the store in the app', () => {
    expect(storeLink(12)).toBe('wassal://store/12');
  });
});
