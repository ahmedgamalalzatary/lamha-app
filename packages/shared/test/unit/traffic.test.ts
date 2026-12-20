import { describe, expect, it } from 'vitest';
import { TRAFFIC_KINDS, type TrafficKind, type TrafficRow, trafficReport, trafficSpans } from '../../src/traffic.js';

const kinds = (over: Partial<Record<TrafficKind, number>> = {}): Record<TrafficKind, number> => ({ customer: 0, partner: 0, driver: 0, admin: 0, guest: 0, ...over });

function row(at: string, over: Partial<TrafficRow> = {}): TrafficRow {
  return { at, requests: 0, people: 0, kinds: kinds(), peakSecond: 0, peakSecondAt: null, peakMinute: 0, peakMinuteAt: null, peakMinutePeople: 0, ...over };
}

describe('trafficSpans', () => {
  it('gives the second, minute and hour an instant falls in, and the Cairo midnight of its day', () => {
    // 2026-12-20 23:30:15.400 UTC is 01:30 on the 21st in Cairo (UTC+2).
    const s = trafficSpans(new Date('2026-12-20T23:30:15.400Z'));
    expect(s.second.toISOString()).toBe('2026-12-20T23:30:15.000Z');
    expect(s.minute.toISOString()).toBe('2026-12-20T23:30:00.000Z');
    expect(s.hour.toISOString()).toBe('2026-12-20T23:00:00.000Z');
    expect(s.day.toISOString()).toBe('2026-12-20T22:00:00.000Z');
  });

  it('keeps an instant just after Cairo midnight on its Cairo day', () => {
    expect(trafficSpans(new Date('2026-12-20T22:00:00.000Z')).day.toISOString()).toBe('2026-12-20T22:00:00.000Z');
    expect(trafficSpans(new Date('2026-12-20T21:59:59.999Z')).day.toISOString()).toBe('2026-12-19T22:00:00.000Z');
  });

  it('lists the kinds of people counted', () => {
    expect(TRAFFIC_KINDS).toEqual(['customer', 'partner', 'driver', 'admin', 'guest']);
  });
});

describe('trafficReport', () => {
  const period = { from: '2026-12-19', to: '2026-12-20' };
  // Cairo days start at 22:00 UTC the day before.
  const day19 = '2026-12-18T22:00:00.000Z';
  const day20 = '2026-12-19T22:00:00.000Z';
  const days = [
    row(day19, {
      requests: 3600,
      people: 40,
      kinds: kinds({ customer: 30, guest: 10 }),
      peakSecond: 9,
      peakSecondAt: '2026-12-19T18:00:05.000Z',
      peakMinute: 200,
      peakMinuteAt: '2026-12-19T18:00:00.000Z',
      peakMinutePeople: 12,
    }),
    row(day20, {
      requests: 7200,
      people: 60,
      kinds: kinds({ customer: 50, driver: 5, partner: 5 }),
      peakSecond: 15,
      peakSecondAt: '2026-12-20T19:00:07.000Z',
      peakMinute: 150,
      peakMinuteAt: '2026-12-20T19:00:00.000Z',
      peakMinutePeople: 20,
    }),
  ];
  // 20:00 and 21:00 Cairo on the 19th; 21:00 Cairo on the 20th.
  const hours = [
    row('2026-12-19T18:00:00.000Z', { requests: 1000, people: 25, peakSecond: 9, peakMinute: 200 }),
    row('2026-12-19T19:00:00.000Z', { requests: 500, people: 10, peakSecond: 4, peakMinute: 50 }),
    row('2026-12-20T19:00:00.000Z', { requests: 3000, people: 35, peakSecond: 15, peakMinute: 150 }),
  ];
  // Counting began before the period; two whole days have passed.
  const counted = { since: '2026-12-01T00:00:00.000Z', now: '2026-12-20T22:00:00.000Z' };

  it('sums the requests and averages them over the seconds counted in the period', () => {
    const r = trafficReport(period, days, hours, counted);
    expect(r.kpis.requests).toBe(10800);
    // 10800 requests over 2 days (172800 s): 0.0625 a second, 3.75 a minute.
    expect(r.kpis.perSecond).toBe(0.06);
    expect(r.kpis.perMinute).toBe(3.8);
  });

  it('counts only the time since counting began, and never past now', () => {
    const r = trafficReport(period, days, hours, { since: '2026-12-19T22:00:00.000Z', now: '2026-12-20T10:00:00.000Z' });
    // 12 hours counted: 10800 / 43200 s = 0.25 a second.
    expect(r.kpis.perSecond).toBe(0.25);
    expect(r.kpis.perMinute).toBe(15);
  });

  it('finds the busiest second, minute, hour and day, and the most people in a minute, an hour and a day', () => {
    const r = trafficReport(period, days, hours, counted);
    expect(r.kpis.peakSecond).toEqual({ requests: 15, at: '2026-12-20T19:00:07.000Z' });
    expect(r.kpis.peakMinute).toEqual({ requests: 200, at: '2026-12-19T18:00:00.000Z' });
    expect(r.kpis.peakHour).toEqual({ requests: 3000, at: '2026-12-20T19:00:00.000Z' });
    expect(r.kpis.peakDay).toEqual({ requests: 7200, day: '2026-12-20' });
    expect(r.kpis.peopleMinute).toBe(20);
    expect(r.kpis.peopleHour).toEqual({ people: 35, at: '2026-12-20T19:00:00.000Z' });
    expect(r.kpis.peopleDay).toEqual({ people: 60, day: '2026-12-20' });
    expect(r.kpis.peoplePerDay).toBe(50);
  });

  it('lists each Cairo day with its people by kind', () => {
    const r = trafficReport(period, days, hours, counted);
    expect(r.daily.map((d) => [d.day, d.requests, d.people, d.kinds.customer, d.peakSecond])).toEqual([
      ['2026-12-19', 3600, 40, 30, 9],
      ['2026-12-20', 7200, 60, 50, 15],
    ]);
  });

  it('groups the hours by Cairo hour of the day, averaged over the days that had traffic', () => {
    const r = trafficReport(period, days, hours, counted);
    expect(r.hourly).toHaveLength(24);
    const h21 = r.hourly[21]!;
    expect(h21).toEqual({ hour: 21, requests: 3500, perDay: 1750, people: 22.5, peakPeople: 35, peakSecond: 15, peakMinute: 150 });
    expect(r.hourly[20]).toEqual({ hour: 20, requests: 1000, perDay: 500, people: 12.5, peakPeople: 25, peakSecond: 9, peakMinute: 200 });
    expect(r.hourly[3]).toEqual({ hour: 3, requests: 0, perDay: 0, people: 0, peakPeople: 0, peakSecond: 0, peakMinute: 0 });
  });

  it('lists the busiest hours, busiest first', () => {
    const r = trafficReport(period, days, hours, counted);
    expect(r.busiestHours.map((h) => [h.at, h.requests])).toEqual([
      ['2026-12-20T19:00:00.000Z', 3000],
      ['2026-12-19T18:00:00.000Z', 1000],
      ['2026-12-19T19:00:00.000Z', 500],
    ]);
  });

  it('gives zeros and no peaks for a period with no traffic', () => {
    const r = trafficReport(period, [], [], counted);
    expect(r.kpis).toEqual({
      requests: 0,
      perSecond: 0,
      perMinute: 0,
      peakSecond: null,
      peakMinute: null,
      peakHour: null,
      peakDay: null,
      peopleMinute: 0,
      peopleHour: null,
      peopleDay: null,
      peoplePerDay: 0,
    });
    expect(r.daily).toEqual([]);
    expect(r.busiestHours).toEqual([]);
  });

  it('gives no average before counting began', () => {
    const r = trafficReport(period, [], [], { since: null, now: counted.now });
    expect(r.kpis.perSecond).toBe(0);
    expect(r.since).toBeNull();
  });
});
