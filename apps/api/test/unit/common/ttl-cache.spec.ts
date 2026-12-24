import { TtlCache } from '../../../src/common/ttl-cache.js';

describe('TtlCache (load test F2)', () => {
  let now = 0;
  const clock = () => now;
  beforeEach(() => {
    now = 1_000_000;
  });

  it('answers from memory until the time is up, then loads again', async () => {
    const cache = new TtlCache<number>(30_000, 100, clock);
    const load = vi.fn().mockResolvedValueOnce(1).mockResolvedValueOnce(2);
    expect(await cache.get('k', load)).toBe(1);
    now += 29_999;
    expect(await cache.get('k', load)).toBe(1);
    now += 1;
    expect(await cache.get('k', load)).toBe(2);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('loads again after clear, and does not keep a load that was running then', async () => {
    const cache = new TtlCache<string>(30_000, 100, clock);
    let finish!: (s: string) => void;
    const old = cache.get('k', () => new Promise<string>((resolve) => (finish = resolve)));
    cache.clear();
    expect(await cache.get('k', async () => 'new')).toBe('new');
    finish('old');
    expect(await old).toBe('old');
    expect(await cache.get('k', async () => 'other')).toBe('new');
  });

  it('keeps each key apart', async () => {
    const cache = new TtlCache<string>(30_000, 100, clock);
    expect(await cache.get('a', async () => 'A')).toBe('A');
    expect(await cache.get('b', async () => 'B')).toBe('B');
    expect(await cache.get('a', async () => 'other')).toBe('A');
  });

  it('runs one load for callers that come while it is still running', async () => {
    const cache = new TtlCache<number>(30_000, 100, clock);
    let finish!: (n: number) => void;
    const load = vi.fn(() => new Promise<number>((resolve) => (finish = resolve)));
    const first = cache.get('k', load);
    const second = cache.get('k', load);
    finish(7);
    expect(await Promise.all([first, second])).toEqual([7, 7]);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('a load still running past the time is shared, and the time starts when it ends (review fix)', async () => {
    const cache = new TtlCache<number>(1_000, 100, clock);
    let finish!: (n: number) => void;
    const load = vi.fn(() => new Promise<number>((resolve) => (finish = resolve)));
    const first = cache.get('k', load);
    now += 5_000;
    const second = cache.get('k', load);
    expect(load).toHaveBeenCalledTimes(1);
    finish(3);
    expect(await Promise.all([first, second])).toEqual([3, 3]);
    await Promise.resolve();
    now += 999;
    expect(await cache.get('k', async () => 4)).toBe(3);
    now += 1;
    expect(await cache.get('k', async () => 4)).toBe(4);
  });

  it('does not keep a failure: the next call loads again', async () => {
    const cache = new TtlCache<number>(30_000, 100, clock);
    await expect(cache.get('k', () => Promise.reject(new Error('db down')))).rejects.toThrow('db down');
    expect(await cache.get('k', async () => 5)).toBe(5);
  });

  it('with no time set, always loads (tests)', async () => {
    const cache = new TtlCache<number>(0, 100, clock);
    const load = vi.fn().mockResolvedValue(1);
    await cache.get('k', load);
    await cache.get('k', load);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('drops the oldest key past its size', async () => {
    const cache = new TtlCache<string>(30_000, 2, clock);
    await cache.get('a', async () => 'A');
    await cache.get('b', async () => 'B');
    await cache.get('c', async () => 'C');
    expect(await cache.get('a', async () => 'A2')).toBe('A2');
    expect(await cache.get('c', async () => 'C2')).toBe('C');
  });
});
