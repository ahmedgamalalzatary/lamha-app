/**
 * Answers kept in this process for a short time (load test F2, 2026-12-03): the catalog is the same
 * for every customer in a zone, so it is read once per `ttlMs` instead of on every screen. Callers
 * that come while a load is running wait for that one load, however long it takes; the time starts
 * when it ends. A failed load is not kept. With
 * `ttlMs` 0 (tests) every call loads. Past `max` keys the oldest one is dropped.
 */
export class TtlCache<T> {
  /** `at` is when the load ended; null while it runs. */
  private readonly entries = new Map<string, { at: number | null; value: Promise<T> }>();

  constructor(
    private readonly ttlMs: number,
    private readonly max = 500,
    private readonly now: () => number = Date.now,
  ) {}

  get(key: string, load: () => Promise<T>): Promise<T> {
    if (this.ttlMs <= 0) return load();
    const hit = this.entries.get(key);
    if (hit && (hit.at === null || this.now() - hit.at < this.ttlMs)) return hit.value;
    const value = load();
    const entry: { at: number | null; value: Promise<T> } = { at: null, value };
    this.entries.delete(key);
    this.entries.set(key, entry);
    value.then(
      () => {
        entry.at = this.now();
      },
      () => {
        if (this.entries.get(key) === entry) this.entries.delete(key);
      },
    );
    if (this.entries.size > this.max) this.entries.delete(this.entries.keys().next().value!);
    return value;
  }

  /** What it holds changed: the next call loads, also when a load is running now. */
  clear(): void {
    this.entries.clear();
  }
}

/** A cache key from a query: the same fields in any order give the same key; unset ones are left out. */
export function cacheKey(query: Record<string, unknown>): string {
  return JSON.stringify(
    Object.keys(query)
      .filter((k) => query[k] !== undefined)
      .sort()
      .map((k) => [k, query[k]]),
  );
}
