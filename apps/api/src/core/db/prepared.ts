/**
 * A busy query built once: Drizzle's `.prepare()` keeps the SQL text, so each call only fills in its
 * `sql.placeholder(...)` values. Made at the first call. Not for a transaction's queries: a prepared
 * query always runs on the pool. A placeholder's value goes to MySQL as it is: give a time through
 * its column's `mapToDriverValue`.
 */
export function prepared<T>(make: () => T): () => T {
  let made: T | undefined;
  return () => (made ??= make());
}
