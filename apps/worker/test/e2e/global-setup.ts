import { runMigrations } from '@tawsela/db';
import { config } from 'dotenv';
import { createConnection } from 'mysql2/promise';
import { workerTestDbName, workerTestUrl } from '../test-db.js';

/** Rebuilds tawsela_worker_test from the migrations before the worker's e2e suite runs. */
export default async function setup() {
  config({ path: '../../.env.test', override: true, quiet: true });
  const url = workerTestUrl();
  const name = workerTestDbName();
  const server = await createConnection({ uri: url.replace(/\/[^/?]+(\?|$)/, '/$1') });
  try {
    await server.query(`CREATE DATABASE IF NOT EXISTS \`${name}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    await server.query(`USE \`${name}\``);
    const [rows] = await server.query<any[]>('SELECT table_name AS t FROM information_schema.tables WHERE table_schema = DATABASE()');
    await server.query('SET FOREIGN_KEY_CHECKS = 0');
    for (const { t } of rows) await server.query(`DROP TABLE \`${t}\``);
    await server.query('SET FOREIGN_KEY_CHECKS = 1');
  } finally {
    await server.end();
  }
  await runMigrations(url);
}
