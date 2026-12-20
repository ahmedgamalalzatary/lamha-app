import { describe, expect, it } from 'vitest';
import { type PopupInput, popupDue, popupLive, popupProblem } from '../../src/popup.js';

// Cairo is UTC+2 in December.
const cairo = (day: string, hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number) as [number, number];
  return new Date(Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8)), h - 2, m));
};

const base = { active: true, startsOn: null, endsOn: null, dailyFrom: null, dailyTo: null, zoneIds: [] as number[] };

describe('popupLive (when a pop-up shows)', () => {
  it('shows when on, with no dates, hours or zones', () => {
    expect(popupLive(base, cairo('2026-12-20', '10:00'))).toBe(true);
    expect(popupLive({ ...base, active: false }, cairo('2026-12-20', '10:00'))).toBe(false);
  });

  it('shows from its first day to its last day, both included, in Cairo', () => {
    const p = { ...base, startsOn: '2026-12-20', endsOn: '2026-12-22' };
    expect(popupLive(p, cairo('2026-12-19', '23:59'))).toBe(false);
    expect(popupLive(p, cairo('2026-12-20', '00:00'))).toBe(true);
    expect(popupLive(p, cairo('2026-12-22', '23:59'))).toBe(true);
    expect(popupLive(p, cairo('2026-12-23', '00:00'))).toBe(false);
    expect(popupLive({ ...base, startsOn: '2026-12-20' }, cairo('2027-03-01', '12:00'))).toBe(true);
    expect(popupLive({ ...base, endsOn: '2026-12-22' }, cairo('2026-01-01', '12:00'))).toBe(true);
  });

  it('shows only in its daily hours, the end not included', () => {
    const p = { ...base, dailyFrom: '13:00', dailyTo: '17:30' };
    expect(popupLive(p, cairo('2026-12-20', '12:59'))).toBe(false);
    expect(popupLive(p, cairo('2026-12-20', '13:00'))).toBe(true);
    expect(popupLive(p, cairo('2026-12-20', '17:29'))).toBe(true);
    expect(popupLive(p, cairo('2026-12-20', '17:30'))).toBe(false);
  });

  it('runs hours past midnight into the next morning, and counts them to the day they started (5 PM to 3 AM, 20 to 22 December)', () => {
    const p = { ...base, startsOn: '2026-12-20', endsOn: '2026-12-22', dailyFrom: '17:00', dailyTo: '03:00' };
    expect(popupLive(p, cairo('2026-12-20', '16:59'))).toBe(false);
    expect(popupLive(p, cairo('2026-12-20', '17:00'))).toBe(true);
    // 2 AM on the 21st is still the 20th's evening; 2 AM on the 20th was the 19th's, before the first day.
    expect(popupLive(p, cairo('2026-12-21', '02:00'))).toBe(true);
    expect(popupLive(p, cairo('2026-12-20', '02:00'))).toBe(false);
    expect(popupLive(p, cairo('2026-12-21', '03:00'))).toBe(false);
    // 2 AM on the 23rd ends the last day's evening.
    expect(popupLive(p, cairo('2026-12-23', '02:59'))).toBe(true);
    expect(popupLive(p, cairo('2026-12-23', '17:00'))).toBe(false);
  });

  it('shows in its zones only; with none chosen, everywhere', () => {
    const p = { ...base, zoneIds: [2, 5] };
    const now = cairo('2026-12-20', '12:00');
    expect(popupLive(p, now, 5)).toBe(true);
    expect(popupLive(p, now, 3)).toBe(false);
    // A customer with no address or zone picked yet sees only the pop-ups for every zone.
    expect(popupLive(p, now)).toBe(false);
    expect(popupLive(base, now)).toBe(true);
  });
});

describe('popupDue (whether this phone shows it now)', () => {
  it('once: until the customer has seen it', () => {
    expect(popupDue('once', null, '2026-12-20')).toBe(true);
    expect(popupDue('once', '2026-12-01', '2026-12-20')).toBe(false);
  });

  it('daily: once each Cairo day', () => {
    expect(popupDue('daily', null, '2026-12-20')).toBe(true);
    expect(popupDue('daily', '2026-12-20', '2026-12-20')).toBe(false);
    expect(popupDue('daily', '2026-12-19', '2026-12-20')).toBe(true);
  });

  it('every open: each time the app is opened', () => {
    expect(popupDue('every_open', '2026-12-20', '2026-12-20')).toBe(true);
  });
});

describe('popupProblem (the admin form)', () => {
  const good: PopupInput = { title: 'عرض النخيل', image: '/uploads/catalog/a.jpg', target: 'none', storeId: null, productId: null, url: null, frequency: 'daily', ...base };

  it('accepts a whole pop-up', () => {
    expect(popupProblem(good)).toBeNull();
    expect(popupProblem({ ...good, target: 'store', storeId: 3 })).toBeNull();
    expect(popupProblem({ ...good, target: 'product', productId: 9 })).toBeNull();
    expect(popupProblem({ ...good, target: 'link', url: 'https://wassal.team/offer' })).toBeNull();
    expect(popupProblem({ ...good, startsOn: '2026-12-20', endsOn: '2026-12-20', dailyFrom: '17:00', dailyTo: '03:00' })).toBeNull();
  });

  it('needs the store, product or link its tap opens', () => {
    expect(popupProblem({ ...good, target: 'store' })).toBe('target');
    expect(popupProblem({ ...good, target: 'product' })).toBe('target');
    expect(popupProblem({ ...good, target: 'link' })).toBe('target');
    expect(popupProblem({ ...good, target: 'link', url: 'javascript:alert(1)' })).toBe('target');
    expect(popupProblem({ ...good, target: 'link', url: 'http://plain.example' })).toBe('target');
  });

  it('needs real days, the first not after the last', () => {
    expect(popupProblem({ ...good, startsOn: '2026-12-22', endsOn: '2026-12-20' })).toBe('dates');
    expect(popupProblem({ ...good, startsOn: '2026-02-30' })).toBe('dates');
  });

  it('needs both daily times or neither, real and not the same', () => {
    expect(popupProblem({ ...good, dailyFrom: '17:00' })).toBe('hours');
    expect(popupProblem({ ...good, dailyFrom: '17:00', dailyTo: '17:00' })).toBe('hours');
    expect(popupProblem({ ...good, dailyFrom: '25:00', dailyTo: '03:00' })).toBe('hours');
  });
});
