// الزيارات (traffic) [Owner, 2026-12-20]: how many requests reach the API and how many people send them,
// so the real peak and average per second, minute, hour and day are known, not estimated. The API counts
// each request (not /v1/health) and writes the counts once a minute; this file sums them for the report.
// People are accounts; a guest (no account) is counted by a keyed hash of their address, so several
// guests behind one mobile network count once and one guest on two networks twice.
import { cairoDay, cairoDayRange } from './driver-money.js';
import { cairoHour, type ReportPeriod } from './report.js';

export const TRAFFIC_KINDS = ['customer', 'partner', 'driver', 'admin', 'guest'] as const;
export type TrafficKind = (typeof TRAFFIC_KINDS)[number];

export const TRAFFIC_KIND_LABELS: Record<TrafficKind, string> = {
  customer: 'عملاء',
  partner: 'موردين',
  driver: 'مندوبين',
  admin: 'الإدارة',
  guest: 'زوار من غير حساب',
};

/** Each API process writes what it counted this often. */
export const TRAFFIC_FLUSH_MS = 60_000;

/** The second, minute and hour an instant falls in, and the instant its Cairo day starts. */
export function trafficSpans(at: Date): { second: Date; minute: Date; hour: Date; day: Date } {
  const ms = at.getTime();
  const floor = (step: number) => new Date(ms - (((ms % step) + step) % step));
  const day = cairoDay(at);
  return { second: floor(1000), minute: floor(60_000), hour: floor(3_600_000), day: cairoDayRange(day, day).from };
}

/** One minute, hour or day as the API keeps it. `at` is where it starts (ISO). */
export interface TrafficRow {
  at: string;
  requests: number;
  /** Different people in it, and how many of each kind. */
  people: number;
  kinds: Record<TrafficKind, number>;
  /** Its busiest second and busiest minute (requests), and when. */
  peakSecond: number;
  peakSecondAt: string | null;
  peakMinute: number;
  peakMinuteAt: string | null;
  /** The most people in one of its minutes. */
  peakMinutePeople: number;
}

export interface TrafficDay {
  day: string;
  requests: number;
  people: number;
  kinds: Record<TrafficKind, number>;
  peakSecond: number;
  peakSecondAt: string | null;
  peakMinute: number;
  peakMinuteAt: string | null;
}

/** One Cairo hour of the day (0 to 23) over the period. */
export interface TrafficHourOfDay {
  hour: number;
  requests: number;
  /** Requests in this hour per day that had traffic. */
  perDay: number;
  /** Average people in this hour, and the most in one. */
  people: number;
  peakPeople: number;
  peakSecond: number;
  peakMinute: number;
}

/** GET /v1/admin/reports/traffic?from=&to= */
export interface TrafficReport {
  days: ReportPeriod;
  /** When counting began (the first minute ever counted); null before any. */
  since: string | null;
  kpis: {
    requests: number;
    /** Average requests a second and a minute over the time counted in the period. */
    perSecond: number;
    perMinute: number;
    peakSecond: { requests: number; at: string } | null;
    peakMinute: { requests: number; at: string } | null;
    peakHour: { requests: number; at: string } | null;
    peakDay: { requests: number; day: string } | null;
    /** The most people in one minute, one hour and one day; the average a day. */
    peopleMinute: number;
    peopleHour: { people: number; at: string } | null;
    peopleDay: { people: number; day: string } | null;
    peoplePerDay: number;
  };
  daily: TrafficDay[];
  hourly: TrafficHourOfDay[];
  /** The busiest hours of the period, busiest first. */
  busiestHours: TrafficRow[];
}

const BUSIEST_HOURS = 10;
const round = (n: number, places: number) => Math.round(n * 10 ** places) / 10 ** places;

/** The row with the most of `by`, the earlier one on a tie; null for none or all zero. */
function most<T>(list: T[], by: (t: T) => number): T | null {
  let best: T | null = null;
  for (const t of list) if (by(t) > 0 && (best === null || by(t) > by(best))) best = t;
  return best;
}

/**
 * The report from the period's day rows and hour rows. `counted.since` is when counting began and
 * `counted.now` the time now: the averages run over the part of the period between them.
 */
export function trafficReport(period: ReportPeriod, days: TrafficRow[], hours: TrafficRow[], counted: { since: string | null; now: string }): TrafficReport {
  const range = cairoDayRange(period.from, period.to);
  const start = counted.since ? Math.max(range.from.getTime(), new Date(counted.since).getTime()) : null;
  const end = Math.min(range.to.getTime(), new Date(counted.now).getTime());
  const seconds = start !== null && end > start ? (end - start) / 1000 : 0;
  const requests = days.reduce((a, d) => a + d.requests, 0);
  const dayOf = (at: string) => cairoDay(new Date(at));

  const second = most(days, (d) => d.peakSecond);
  const minute = most(days, (d) => d.peakMinute);
  const hour = most(hours, (h) => h.requests);
  const day = most(days, (d) => d.requests);
  const peopleHour = most(hours, (h) => h.people);
  const peopleDay = most(days, (d) => d.people);
  const active = days.filter((d) => d.requests > 0).length;

  const hourly: TrafficHourOfDay[] = Array.from({ length: 24 }, (_, h) => {
    const list = hours.filter((r) => cairoHour(new Date(r.at)) === h);
    const sum = list.reduce((a, r) => a + r.requests, 0);
    return {
      hour: h,
      requests: sum,
      perDay: active ? round(sum / active, 1) : 0,
      people: active ? round(list.reduce((a, r) => a + r.people, 0) / active, 1) : 0,
      peakPeople: Math.max(0, ...list.map((r) => r.people)),
      peakSecond: Math.max(0, ...list.map((r) => r.peakSecond)),
      peakMinute: Math.max(0, ...list.map((r) => r.peakMinute)),
    };
  });

  return {
    days: period,
    since: counted.since,
    kpis: {
      requests,
      perSecond: seconds ? round(requests / seconds, 2) : 0,
      perMinute: seconds ? round((requests / seconds) * 60, 1) : 0,
      peakSecond: second ? { requests: second.peakSecond, at: second.peakSecondAt ?? second.at } : null,
      peakMinute: minute ? { requests: minute.peakMinute, at: minute.peakMinuteAt ?? minute.at } : null,
      peakHour: hour ? { requests: hour.requests, at: hour.at } : null,
      peakDay: day ? { requests: day.requests, day: dayOf(day.at) } : null,
      peopleMinute: Math.max(0, ...days.map((d) => d.peakMinutePeople)),
      peopleHour: peopleHour ? { people: peopleHour.people, at: peopleHour.at } : null,
      peopleDay: peopleDay ? { people: peopleDay.people, day: dayOf(peopleDay.at) } : null,
      peoplePerDay: active ? round(days.reduce((a, d) => a + d.people, 0) / active, 1) : 0,
    },
    daily: days.map((d) => ({
      day: dayOf(d.at),
      requests: d.requests,
      people: d.people,
      kinds: d.kinds,
      peakSecond: d.peakSecond,
      peakSecondAt: d.peakSecondAt,
      peakMinute: d.peakMinute,
      peakMinuteAt: d.peakMinuteAt,
    })),
    hourly,
    busiestHours: [...hours]
      .filter((h) => h.requests > 0)
      .sort((a, b) => b.requests - a.requests || a.at.localeCompare(b.at))
      .slice(0, BUSIEST_HOURS),
  };
}
