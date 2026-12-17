import { MIGRATIONS, runMigrations } from '@tawsela/db';
import { config } from 'dotenv';
import { createConnection, type Connection } from 'mysql2/promise';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { jobsTestUrl } from './test-db.js';

const DB_NAME = 'tawsela_jobs_mig_test';

let admin: Connection;
let url: string;
let previousFolder: string;

async function tables(): Promise<string[]> {
  const conn = await createConnection({ uri: url });
  try {
    const [rows] = await conn.query<any[]>('SELECT table_name AS t FROM information_schema.tables WHERE table_schema = DATABASE()');
    return rows.map((r) => r.t as string);
  } finally {
    await conn.end();
  }
}

async function indexes(table: string): Promise<string[]> {
  const conn = await createConnection({ uri: url });
  try {
    const [rows] = await conn.query<any[]>(`SHOW INDEX FROM \`${table}\``);
    return rows.map((r) => r.Key_name as string);
  } finally {
    await conn.end();
  }
}

beforeAll(async () => {
  config({ path: '../../.env.test', override: true, quiet: true });
  url = jobsTestUrl(DB_NAME);
  const parsed = new URL(url);
  admin = await createConnection({
    host: parsed.hostname,
    port: Number(parsed.port || 3306),
    user: decodeURIComponent(parsed.username),
    password: decodeURIComponent(parsed.password),
  });
  await admin.query(`DROP DATABASE IF EXISTS \`${DB_NAME}\``);
  await admin.query(`CREATE DATABASE \`${DB_NAME}\``);

  // The migrations as they were before this phase: everything but 0069_jobs.
  previousFolder = mkdtempSync(join(tmpdir(), 'tawsela-jobs-mig-'));
  cpSync(MIGRATIONS, previousFolder, { recursive: true });
  rmSync(join(previousFolder, '0069_jobs.sql'));
  const journalPath = join(previousFolder, 'meta', '_journal.json');
  const journal = JSON.parse(readFileSync(journalPath, 'utf8')) as { entries: { tag: string }[] };
  journal.entries = journal.entries.filter((e) => e.tag !== '0069_jobs');
  writeFileSync(journalPath, JSON.stringify(journal));
});

afterAll(async () => {
  rmSync(previousFolder, { recursive: true, force: true });
  await admin.query(`DROP DATABASE IF EXISTS \`${DB_NAME}\``);
  await admin.end();
});

describe('0069_jobs migration', () => {
  it('adds jobs and job_chunks on top of the previous schema', { timeout: 60_000 }, async () => {
    await runMigrations(url, previousFolder);
    const before = await tables();
    expect(before).toContain('users');
    expect(before).not.toContain('jobs');
    expect(before).not.toContain('job_chunks');

    await runMigrations(url);
    const after = await tables();
    expect(after).toContain('jobs');
    expect(after).toContain('job_chunks');
    expect(await indexes('jobs')).toEqual(expect.arrayContaining(['jobs_claim_idx', 'jobs_ref_idx']));
    expect(await indexes('job_chunks')).toEqual(expect.arrayContaining(['PRIMARY']));
  });
});
