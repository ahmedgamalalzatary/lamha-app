import { drizzle, type MySql2Database } from 'drizzle-orm/mysql2';
import { createPool, type Pool, type QueryOptions } from 'mysql2/promise';
import * as schema from './schema/index.js';

export type Db = MySql2Database<typeof schema>;

/** A transaction's handle; repository methods that take one run inside it. */
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

/**
 * A pool that reads and writes times as UTC (`timezone: 'Z'`), with every MySQL session in UTC too,
 * so a MySQL running in Cairo time on a dev PC does not shift `created_at`. Cairo time is applied
 * only when showing times (contract §7).
 *
 * Two settings are for speed (measured 2026-12-24): `trace: false` builds no stack trace per query,
 * and `dateStrings` gives times as text by itself, which is all Drizzle's `typeCast` callback does.
 * Without that callback the driver reads whole rows instead of asking it about every field.
 */
export function utcPool(uri: string, size = 10): Pool {
  const pool = createPool({ uri, connectionLimit: size, timezone: 'Z', trace: false, dateStrings: true });
  const query = pool.query.bind(pool) as (options: string | QueryOptions, values?: unknown) => Promise<unknown>;
  pool.query = ((options: string | QueryOptions, values?: unknown) => {
    if (typeof options === 'string' || !options.typeCast) return query(options, values);
    const { typeCast: _, ...rest } = options;
    return query(rest, values);
  }) as Pool['query'];
  pool.on('connection', (conn) => void conn.query("SET time_zone = '+00:00'"));
  return pool;
}

/** The Drizzle database over a pool: `createDb(utcPool(DATABASE_URL, size))`. */
export function createDb(pool: Pool): Db {
  return drizzle({ client: pool, schema, mode: 'default' });
}
