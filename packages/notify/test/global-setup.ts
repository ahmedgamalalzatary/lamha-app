import { runMigrations } from '@tawsela/db';
import { config } from 'dotenv';
import { createConnection } from 'mysql2/promise';
import { notifyTestUrl } from './test-db.js';

/**
 * Runs once before the suite: rebuild tawsela_notify_test from the migrations. It has its own name
 * so the package tests can run beside the API's e2e, which owns the tawsela_test database.
 */
export default async function setup() {
  config({ path: '../../.env.test', override: true, quiet: true });
  const url = new URL(notifyTestUrl());
  const name = url.pathname.slice(1);
  const admin = await createConnection({
    host: url.hostname,
    port: Number(url.port || 3306),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
  });
  try {
    await admin.query(`CREATE DATABASE IF NOT EXISTS \`${name}\``);
  } finally {
    await admin.end();
  }
  const conn = await createConnection({ uri: url.toString() });
  try {
    const [rows] = await conn.query<any[]>('SELECT table_name AS t FROM information_schema.tables WHERE table_schema = DATABASE()');
    await conn.query('SET FOREIGN_KEY_CHECKS = 0');
    for (const { t } of rows) await conn.query(`DROP TABLE \`${t}\``);
    await conn.query('SET FOREIGN_KEY_CHECKS = 1');
  } finally {
    await conn.end();
  }
  await runMigrations(url.toString());
}
