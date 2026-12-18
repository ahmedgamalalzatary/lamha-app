import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { changeLive, pollEvery, readLive, rereadLive } from '@/core/api/live-lists';

const KEY = ['things'];
let queries: QueryClient;
let replies: ((v: number[]) => void)[];
let stop: () => void;
const tick = () => new Promise((resolve) => setTimeout(resolve, 10));
const data = () => queries.getQueryData<number[]>(KEY);
const add = (n: number) => (list: number[]) => (list.includes(n) ? list : [...list, n]);

beforeEach(() => {
  queries = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  queries.setQueryData(KEY, [1]);
  replies = [];
  const observer = new QueryObserver(queries, { queryKey: KEY, queryFn: () => readLive(KEY, () => new Promise<number[]>((r) => replies.push(r))), staleTime: Infinity });
  stop = observer.subscribe(() => undefined);
});
afterEach(() => stop());

describe('live changes to a list on screen (load test 11)', () => {
  it('a change shows at once and asks for nothing', () => {
    changeLive(queries, KEY, add(2));
    expect(data()).toEqual([1, 2]);
    expect(replies).toHaveLength(0);
  });

  it('many changes during one slow read: one request, and none is lost to its older answer', async () => {
    void queries.refetchQueries({ queryKey: KEY });
    for (const n of [2, 3, 4]) changeLive(queries, KEY, add(n));
    replies[0]!([1, 9]);
    await tick();
    expect(data()).toEqual([1, 9, 2, 3, 4]);
    expect(replies).toHaveLength(1);
  });

  it('asked to read again during a read: one more read after it, however many times it was asked', async () => {
    void queries.refetchQueries({ queryKey: KEY });
    for (let i = 0; i < 5; i++) rereadLive(queries, KEY);
    expect(replies).toHaveLength(1);
    replies[0]!([1]);
    await tick();
    expect(replies).toHaveLength(2);
    replies[1]!([7]);
    await tick();
    expect(data()).toEqual([7]);
    expect(replies).toHaveLength(2);
  });

  it('a list no screen shows is not changed but marked old, so it is read when opened', () => {
    stop();
    changeLive(queries, KEY, add(2));
    expect(data()).toEqual([1]);
    expect(queries.getQueryState(KEY)!.isInvalidated).toBe(true);
  });

  it('the fallback read counts from the last real read, so live changes do not put it off', () => {
    const query = queries.getQueryCache().find({ queryKey: KEY })!;
    queries.setQueryData(KEY, [1], { updatedAt: Date.now() - 20_000 });
    changeLive(queries, KEY, add(2));
    const wait = pollEvery(30_000)(query);
    expect(wait).toBeGreaterThan(9_000);
    expect(wait).toBeLessThanOrEqual(10_000);
  });
});
