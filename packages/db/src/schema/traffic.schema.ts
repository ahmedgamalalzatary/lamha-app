import { TRAFFIC_KINDS } from '@tawsela/shared';
import { datetime, int, mysqlEnum, mysqlTable, primaryKey, varchar } from 'drizzle-orm/mysql-core';

/** A row's length: a minute, an hour, or a Cairo day (it starts at that day's Cairo midnight). */
export const TRAFFIC_SPANS = ['minute', 'hour', 'day'] as const;
export type TrafficSpan = (typeof TRAFFIC_SPANS)[number];

const count = (name: string) => int(name, { unsigned: true }).notNull().default(0);

/**
 * الزيارات [Owner, 2026-12-20]: the API's requests and the people sending them, per minute, hour and
 * Cairo day, kept for good. Each API process adds its requests once a minute; the people counts and
 * the peaks are counted again from traffic_people and traffic_seconds each time, so several processes
 * add up right.
 */
export const traffic = mysqlTable(
  'traffic',
  {
    span: mysqlEnum('span', TRAFFIC_SPANS).notNull(),
    at: datetime('at').notNull(),
    requests: count('requests'),
    people: count('people'),
    customers: count('customers'),
    partners: count('partners'),
    drivers: count('drivers'),
    admins: count('admins'),
    guests: count('guests'),
    /** The busiest second and minute in it (requests), and when they started. */
    peakSecond: count('peak_second'),
    peakSecondAt: datetime('peak_second_at'),
    peakMinute: count('peak_minute'),
    peakMinuteAt: datetime('peak_minute_at'),
    /** The most people in one of its minutes. */
    peakMinutePeople: count('peak_minute_people'),
  },
  (t) => [primaryKey({ columns: [t.span, t.at] })],
);

/** Requests in each second; kept RETENTION_DAYS.traffic days, for the busiest second. */
export const trafficSeconds = mysqlTable('traffic_seconds', {
  at: datetime('at').primaryKey(),
  requests: count('requests'),
});

/**
 * Who sent requests in each minute, hour and Cairo day: `u<account id>`, or `g<hash>` for a guest (a
 * keyed hash of the address). Kept RETENTION_DAYS.traffic days; traffic keeps the counts.
 */
export const trafficPeople = mysqlTable(
  'traffic_people',
  {
    span: mysqlEnum('span', TRAFFIC_SPANS).notNull(),
    at: datetime('at').notNull(),
    who: varchar('who', { length: 24 }).notNull(),
    kind: mysqlEnum('kind', TRAFFIC_KINDS).notNull(),
  },
  (t) => [primaryKey({ columns: [t.span, t.at, t.who] })],
);
