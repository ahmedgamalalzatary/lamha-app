import { TrafficCounter, trafficWho } from '../../../../src/modules/traffic/traffic-counter.js';

/** الزيارات [Owner, 2026-12-20]. 2026-12-20 is in winter: Cairo is UTC+2, so its day starts at 22:00 UTC. */
describe('TrafficCounter', () => {
  const t = (iso: string) => new Date(iso).getTime();

  it('has nothing to write before a request', () => {
    expect(new TrafficCounter().drain()).toBeNull();
  });

  it('adds up requests per second, minute, hour and Cairo day', () => {
    const c = new TrafficCounter();
    c.add(t('2026-12-20T18:00:05.100Z'), 'u1', 'customer');
    c.add(t('2026-12-20T18:00:05.900Z'), 'u1', 'customer');
    c.add(t('2026-12-20T18:01:00.000Z'), 'u2', 'driver');
    c.add(t('2026-12-20T22:00:00.000Z'), 'u1', 'customer');
    const b = c.drain()!;
    const iso = (list: { at: Date; requests: number }[]) => list.map((r) => [r.at.toISOString(), r.requests]);
    expect(iso(b.seconds)).toEqual([
      ['2026-12-20T18:00:05.000Z', 2],
      ['2026-12-20T18:01:00.000Z', 1],
      ['2026-12-20T22:00:00.000Z', 1],
    ]);
    expect(iso(b.spans.filter((s) => s.span === 'minute'))).toEqual([
      ['2026-12-20T18:00:00.000Z', 2],
      ['2026-12-20T18:01:00.000Z', 1],
      ['2026-12-20T22:00:00.000Z', 1],
    ]);
    expect(iso(b.spans.filter((s) => s.span === 'hour'))).toEqual([
      ['2026-12-20T18:00:00.000Z', 3],
      ['2026-12-20T22:00:00.000Z', 1],
    ]);
    // 18:00 UTC is still the 20th in Cairo; 22:00 UTC is the 21st.
    expect(iso(b.spans.filter((s) => s.span === 'day'))).toEqual([
      ['2026-12-19T22:00:00.000Z', 3],
      ['2026-12-20T22:00:00.000Z', 1],
    ]);
  });

  it('keeps each person once per minute, hour and day', () => {
    const c = new TrafficCounter();
    c.add(t('2026-12-20T18:00:01Z'), 'u1', 'customer');
    c.add(t('2026-12-20T18:00:02Z'), 'u1', 'customer');
    c.add(t('2026-12-20T18:01:00Z'), 'u1', 'customer');
    c.add(t('2026-12-20T18:01:00Z'), 'gabc', 'guest');
    const people = c.drain()!.people.map((p) => `${p.span} ${p.at.toISOString()} ${p.who} ${p.kind}`);
    expect(people.sort()).toEqual(
      [
        'minute 2026-12-20T18:00:00.000Z u1 customer',
        'minute 2026-12-20T18:01:00.000Z u1 customer',
        'minute 2026-12-20T18:01:00.000Z gabc guest',
        'hour 2026-12-20T18:00:00.000Z u1 customer',
        'hour 2026-12-20T18:00:00.000Z gabc guest',
        'day 2026-12-19T22:00:00.000Z u1 customer',
        'day 2026-12-19T22:00:00.000Z gabc guest',
      ].sort(),
    );
  });

  it('starts again empty after it is drained', () => {
    const c = new TrafficCounter();
    c.add(t('2026-12-20T18:00:01Z'), 'u1', 'customer');
    c.drain();
    expect(c.drain()).toBeNull();
  });
});

describe('trafficWho', () => {
  const key = 'k'.repeat(32);

  it('names an account by its number and its role', () => {
    expect(trafficWho({ id: 42, role: 'partner' }, '41.1.2.3', key)).toEqual({ who: 'u42', kind: 'partner' });
  });

  it('names a guest by a keyed hash of the address, the same each time, never the address', () => {
    const a = trafficWho(undefined, '41.1.2.3', key);
    expect(a.kind).toBe('guest');
    expect(a.who).toMatch(/^g[0-9a-f]{20}$/);
    expect(a.who).not.toContain('41');
    expect(trafficWho(undefined, '41.1.2.3', key)).toEqual(a);
    expect(trafficWho(undefined, '41.1.2.4', key).who).not.toBe(a.who);
    expect(trafficWho(undefined, '41.1.2.3', 'x'.repeat(32)).who).not.toBe(a.who);
  });

  it('counts a guest with no address once, as one unknown guest', () => {
    expect(trafficWho(undefined, undefined, key)).toEqual(trafficWho(undefined, '', key));
  });
});
