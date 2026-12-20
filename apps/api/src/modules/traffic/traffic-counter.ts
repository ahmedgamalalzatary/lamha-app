import { createHmac } from 'node:crypto';
import { type Role, type TrafficKind, trafficSpans } from '@tawsela/shared';
import type { TrafficSpan } from '@tawsela/db';

/** What one API process counted since its last write. */
export interface TrafficBatch {
  seconds: { at: Date; requests: number }[];
  /** The requests in each minute, hour and Cairo day touched. */
  spans: { span: TrafficSpan; at: Date; requests: number }[];
  /** Each person once per minute, hour and day. */
  people: { span: TrafficSpan; at: Date; who: string; kind: TrafficKind }[];
}

/**
 * الزيارات [Owner, 2026-12-20]: counts this process's requests in memory, by second and person; the
 * service writes and empties it once a minute. Nothing waits on the database while answering.
 */
export class TrafficCounter {
  private seconds = new Map<number, number>();
  /** minute (ms) → who → kind */
  private people = new Map<number, Map<string, TrafficKind>>();

  add(atMs: number, who: string, kind: TrafficKind): void {
    const second = atMs - (atMs % 1000);
    this.seconds.set(second, (this.seconds.get(second) ?? 0) + 1);
    const minute = atMs - (atMs % 60_000);
    let list = this.people.get(minute);
    if (!list) this.people.set(minute, (list = new Map()));
    list.set(who, kind);
  }

  /** Everything counted so far, and starts again empty; null when nothing came. */
  drain(): TrafficBatch | null {
    if (!this.seconds.size) return null;
    const seconds = this.seconds;
    const people = this.people;
    this.seconds = new Map();
    this.people = new Map();

    const spans = new Map<string, { span: TrafficSpan; at: Date; requests: number }>();
    const bump = (span: TrafficSpan, at: Date, n: number) => {
      const key = `${span} ${at.getTime()}`;
      const found = spans.get(key);
      if (found) found.requests += n;
      else spans.set(key, { span, at, requests: n });
    };
    const out: TrafficBatch = { seconds: [], spans: [], people: [] };
    for (const [ms, n] of [...seconds].sort((a, b) => a[0] - b[0])) {
      const s = trafficSpans(new Date(ms));
      out.seconds.push({ at: s.second, requests: n });
      bump('minute', s.minute, n);
      bump('hour', s.hour, n);
      bump('day', s.day, n);
    }
    out.spans = [...spans.values()];

    const seen = new Set<string>();
    for (const [ms, list] of people) {
      const s = trafficSpans(new Date(ms));
      for (const [who, kind] of list) {
        for (const [span, at] of [['minute', s.minute], ['hour', s.hour], ['day', s.day]] as const) {
          const key = `${span} ${at.getTime()} ${who}`;
          if (seen.has(key)) continue;
          seen.add(key);
          out.people.push({ span, at, who, kind });
        }
      }
    }
    return out;
  }
}

/**
 * Who sent a request: `u<id>` and the account's role, or for a guest `g` and a keyed hash of the
 * address (never the address itself), the same in every API process that has the same key.
 */
export function trafficWho(user: { id: number; role: Role } | undefined, ip: string | undefined, key: string): { who: string; kind: TrafficKind } {
  if (user) return { who: `u${user.id}`, kind: user.role };
  return { who: `g${createHmac('sha256', key).update(ip ?? '').digest('hex').slice(0, 20)}`, kind: 'guest' };
}
