import type { QueryClient, QueryKey } from '@tanstack/react-query';
import { hashKey } from '@tanstack/react-query';

type Change = (data: never) => unknown;
/** A read on its way, and what was heard since it started. */
interface Reading {
  key: string;
  heard: Change[];
  again: boolean;
}
const readings = new Set<Reading>();
const readingsOf = (key: QueryKey) => [...readings].filter((r) => r.key === hashKey(key));
/** At most this many reads in a row for one, so a list that changes all the time still shows. */
const MAX_READS = 3;

/**
 * The read of a list that live events change (changeLive). An answer on its way may be older than an
 * event, so what is heard meanwhile is applied to it. Reading again for each event instead made a slow
 * app slower: one request per event per phone (load test v7b).
 */
export async function readLive<T>(key: QueryKey, read: () => Promise<T>): Promise<T> {
  for (let n = 1; ; n++) {
    const reading: Reading = { key: hashKey(key), heard: [], again: false };
    readings.add(reading);
    try {
      const data = await read();
      if (!reading.again || n === MAX_READS) return reading.heard.reduce<T>((d, change) => change(d as never) as T, data);
    } finally {
      readings.delete(reading);
    }
  }
}

/**
 * A live event changes a list on screen with no request. The change must be safe to make twice (the
 * answer on its way may have it already). A list no screen shows is only marked old: it is read when opened.
 */
export function changeLive<T>(queries: QueryClient, key: QueryKey, change: (data: T) => T): void {
  for (const reading of readingsOf(key)) reading.heard.push(change as Change);
  const query = queries.getQueryCache().find<T>({ queryKey: key, exact: true });
  if (!query) return;
  if (!query.isActive()) return void queries.invalidateQueries({ queryKey: key, exact: true, refetchType: 'none' });
  // Its age stays that of the last real read, which the fallback counts from (pollEvery).
  if (query.state.data !== undefined) queries.setQueryData<T>(key, change(query.state.data), { updatedAt: query.state.dataUpdatedAt });
}

/** Reads a list on screen again; while it is being read, once after that, however many times it is asked. */
export function rereadLive(queries: QueryClient, key: QueryKey): void {
  const reading = readingsOf(key);
  if (reading.length) for (const r of reading) r.again = true;
  else void queries.invalidateQueries({ queryKey: key, exact: true });
}

/** The fallback read (refetchInterval): this long after the last real one, whatever changed on screen since. */
export const pollEvery =
  (ms: number) =>
  (query: { state: { dataUpdatedAt: number; errorUpdatedAt: number } }): number => {
    const last = Math.max(query.state.dataUpdatedAt, query.state.errorUpdatedAt);
    return last ? Math.max(1_000, ms - (Date.now() - last)) : ms;
  };
