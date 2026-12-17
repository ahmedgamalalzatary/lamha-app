import { drizzle, type MySql2Database } from 'drizzle-orm/mysql2';
import { createPool, type Pool } from 'mysql2/promise';
import * as schema from './schema/index.js';

export type Db = MySql2Database<typeof schema>;

/** A transaction's handle; repository methods that take one run inside it. */
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

/**
 * A pool that reads and writes times as UTC (`timezone: 'Z'`), with every MySQL session in UTC too,
 * so a MySQL running in Cairo time on a dev PC does not shift `created_at`. Cairo time is applied
 * only when showing times (contract §7).
 */
export function utcPool(uri: string, size = 10): Pool {
  const pool = createPool({ uri, connectionLimit: size, timezone: 'Z' });
  pool.on('connection', (conn) => void conn.query("SET time_zone = '+00:00'"));
  return pool;
}

/** The Drizzle database over a pool: `createDb(utcPool(DATABASE_URL, size))`. */
export function createDb(pool: Pool): Db {
  return drizzle({ client: pool, schema, mode: 'default' });
}
