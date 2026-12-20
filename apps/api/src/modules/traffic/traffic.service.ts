import { Injectable, Logger, type BeforeApplicationShutdown, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { type Role, TRAFFIC_FLUSH_MS, type TrafficKind, type TrafficReport, type TrafficRow, trafficReport, trafficSpans } from '@tawsela/shared';
import { traffic, trafficPeople, trafficSeconds, type TrafficSpan } from '@tawsela/db';
import { and, asc, count, eq, gte, inArray, lt, min, sql } from 'drizzle-orm';
import type { Env } from '../../core/config/env.js';
import { type Db, InjectDb } from '../../core/db/db.module.js';
import { inPeriod, reportPeriod } from '../reports/report-period.js';
import { TrafficCounter, type TrafficBatch, trafficWho } from './traffic-counter.js';

/** Rows per INSERT. */
const CHUNK = 500;
const chunks = <T>(list: T[]) => Array.from({ length: Math.ceil(list.length / CHUNK) }, (_, i) => list.slice(i * CHUNK, (i + 1) * CHUNK));
/** Adds to the count already there; MySQL 8.4 still reads VALUES() here. */
const ADD_REQUESTS = { requests: sql.raw('`requests` + VALUES(`requests`)') };

type PeopleCounts = { people: number; customers: number; partners: number; drivers: number; admins: number; guests: number };

/**
 * الزيارات [Owner, 2026-12-20]: every API request (not /v1/health) is counted in memory with who sent
 * it, and written once a minute (TRAFFIC_FLUSH_MS) and when the API stops. Requests are added to what
 * other processes wrote; people and peaks are counted again from the rows, so N processes add up right.
 * A failed write is logged and its minute's counts are lost; answering never waits on it.
 */
@Injectable()
export class TrafficService implements OnModuleInit, BeforeApplicationShutdown {
  private readonly log = new Logger(TrafficService.name);
  private readonly counter = new TrafficCounter();
  private readonly key: string;
  private readonly auto: boolean;
  private timer?: NodeJS.Timeout;
  /** Writes run one after another. */
  private writing: Promise<void> = Promise.resolve();

  constructor(
    @InjectDb() private readonly db: Db,
    config: ConfigService<Env, true>,
  ) {
    this.key = config.get('JWT_ACCESS_SECRET', { infer: true });
    // Tests write by calling flush().
    this.auto = config.get('NODE_ENV', { infer: true }) !== 'test';
  }

  onModuleInit(): void {
    if (!this.auto) return;
    this.timer = setInterval(() => void this.flush(), TRAFFIC_FLUSH_MS);
    this.timer.unref();
  }

  async beforeApplicationShutdown(): Promise<void> {
    clearInterval(this.timer);
    await this.flush();
  }

  /** One request that was answered, by the account that sent it or the guest's address. */
  count(user: { id: number; role: Role } | undefined, ip: string | undefined, at = Date.now()): void {
    const { who, kind } = trafficWho(user, ip, this.key);
    this.counter.add(at, who, kind);
  }

  /** Writes what was counted since the last write. */
  flush(): Promise<void> {
    const batch = this.counter.drain();
    if (!batch) return this.writing;
    this.writing = this.writing.then(() => this.write(batch).catch((e: unknown) => this.log.warn(`traffic not written: ${String(e)}`)));
    return this.writing;
  }

  private async write(batch: TrafficBatch): Promise<void> {
    for (const rows of chunks(batch.seconds)) await this.db.insert(trafficSeconds).values(rows).onDuplicateKeyUpdate({ set: ADD_REQUESTS });
    for (const rows of chunks(batch.spans)) await this.db.insert(traffic).values(rows).onDuplicateKeyUpdate({ set: ADD_REQUESTS });
    for (const rows of chunks(batch.people)) await this.db.insert(trafficPeople).ignore().values(rows);

    for (const m of batch.spans.filter((s) => s.span === 'minute')) await this.closeMinute(m.at);
    for (const s of batch.spans.filter((s) => s.span !== 'minute')) {
      await this.db
        .update(traffic)
        .set(await this.peopleIn(s.span, s.at))
        .where(and(eq(traffic.span, s.span), eq(traffic.at, s.at)));
    }
  }

  /** A minute's people and busiest second, then its hour's and day's peaks. */
  private async closeMinute(minute: Date): Promise<void> {
    const [top] = await this.db
      .select({ at: trafficSeconds.at, requests: trafficSeconds.requests })
      .from(trafficSeconds)
      .where(and(gte(trafficSeconds.at, minute), lt(trafficSeconds.at, new Date(minute.getTime() + 60_000))))
      .orderBy(sql`${trafficSeconds.requests} desc`, asc(trafficSeconds.at))
      .limit(1);
    const people = await this.peopleIn('minute', minute);
    const where = and(eq(traffic.span, 'minute'), eq(traffic.at, minute));
    await this.db
      .update(traffic)
      .set({ ...people, peakSecond: top?.requests ?? 0, peakSecondAt: top?.at ?? null, peakMinute: sql`${traffic.requests}`, peakMinuteAt: minute, peakMinutePeople: people.people })
      .where(where);
    const [row] = await this.db.select({ requests: traffic.requests }).from(traffic).where(where);
    const spans = trafficSpans(minute);
    for (const [span, at] of [['hour', spans.hour], ['day', spans.day]] as const) {
      // Each *_at is set before its count, while the count still holds the old peak.
      await this.db.execute(sql`
        UPDATE ${traffic} SET
          peak_second_at = IF(${top?.requests ?? 0} > peak_second, ${top?.at ?? null}, peak_second_at),
          peak_second = GREATEST(peak_second, ${top?.requests ?? 0}),
          peak_minute_at = IF(${row?.requests ?? 0} > peak_minute, ${minute}, peak_minute_at),
          peak_minute = GREATEST(peak_minute, ${row?.requests ?? 0}),
          peak_minute_people = GREATEST(peak_minute_people, ${people.people})
        WHERE span = ${span} AND at = ${at}`);
    }
  }

  private async peopleIn(span: TrafficSpan, at: Date): Promise<PeopleCounts> {
    const rows = await this.db
      .select({ kind: trafficPeople.kind, n: count() })
      .from(trafficPeople)
      .where(and(eq(trafficPeople.span, span), eq(trafficPeople.at, at)))
      .groupBy(trafficPeople.kind);
    const of = (k: TrafficKind) => rows.find((r) => r.kind === k)?.n ?? 0;
    return { people: rows.reduce((a, r) => a + r.n, 0), customers: of('customer'), partners: of('partner'), drivers: of('driver'), admins: of('admin'), guests: of('guest') };
  }

  async report(query: { from?: unknown; to?: unknown }, now = new Date()): Promise<TrafficReport> {
    const range = reportPeriod(query, now);
    const rows = await this.db
      .select()
      .from(traffic)
      .where(and(inArray(traffic.span, ['hour', 'day']), inPeriod(traffic.at, range)))
      .orderBy(asc(traffic.at));
    const [first] = await this.db.select({ at: min(traffic.at) }).from(traffic).where(eq(traffic.span, 'minute'));
    const iso = (d: Date | null) => (d ? d.toISOString() : null);
    const toRow = (r: (typeof rows)[number]): TrafficRow => ({
      at: r.at.toISOString(),
      requests: r.requests,
      people: r.people,
      kinds: { customer: r.customers, partner: r.partners, driver: r.drivers, admin: r.admins, guest: r.guests },
      peakSecond: r.peakSecond,
      peakSecondAt: iso(r.peakSecondAt),
      peakMinute: r.peakMinute,
      peakMinuteAt: iso(r.peakMinuteAt),
      peakMinutePeople: r.peakMinutePeople,
    });
    return trafficReport(
      range.days,
      rows.filter((r) => r.span === 'day').map(toRow),
      rows.filter((r) => r.span === 'hour').map(toRow),
      { since: iso(first?.at ?? null), now: now.toISOString() },
    );
  }
}
