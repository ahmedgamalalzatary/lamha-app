import { createDb, jobChunks, jobs, utcPool, type Db } from '@tawsela/db';
import { MysqlJobStore } from '@tawsela/jobs';
import { eq } from 'drizzle-orm';
import type { ChildProcess } from 'node:child_process';
import { spawn } from 'node:child_process';
import { existsSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Pool } from 'mysql2/promise';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { workerTestUrl } from '../test-db.js';

const workerDir = fileURLToPath(new URL('../..', import.meta.url));
const mainPath = join(workerDir, 'dist', 'main.js');
const heartbeatFile = join(tmpdir(), 'tawsela-worker-e2e-heartbeat');

let pool: Pool;
let db: Db;
let store: MysqlJobStore;
const children: ChildProcess[] = [];
const workerLogs: string[] = [];

function spawnWorker(env: Record<string, string> = {}): ChildProcess {
  rmSync(heartbeatFile, { force: true });
  const child = spawn(process.execPath, [mainPath], {
    cwd: workerDir,
    env: {
      ...process.env,
      NODE_ENV: 'test',
      DATABASE_URL: workerTestUrl(),
      WORKER_ID: 'w-e2e',
      WORKER_POLL_MS: '30',
      WORKER_CHUNK_PAUSE_MS: '0',
      WORKER_LEASE_SECONDS: '30',
      WORKER_HEARTBEAT_FILE: heartbeatFile,
      ...env,
    },
    stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
  });
  child.stdout?.on('data', (data) => workerLogs.push(String(data)));
  child.stderr?.on('data', (data) => workerLogs.push(String(data)));
  children.push(child);
  return child;
}

function stopWorker(child: ChildProcess): Promise<number | null> {
  return new Promise((resolve) => {
    if (child.exitCode !== null) return resolve(child.exitCode);
    child.once('exit', (code) => resolve(code));
    // Windows cannot deliver SIGTERM to a child process; the IPC message calls the same close path
    // the SIGTERM/SIGINT shutdown hooks do.
    if (child.connected) child.send('shutdown');
    else child.kill('SIGTERM');
  });
}

async function waitFor<T>(read: () => Promise<T | null | undefined | false>, timeout = 15_000): Promise<T> {
  const end = Date.now() + timeout;
  for (;;) {
    const value = await read();
    if (value) return value;
    if (Date.now() > end) throw new Error(`Timed out waiting for the worker:\n${workerLogs.join('')}`);
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function jobRow(id: number) {
  const [row] = await db.select().from(jobs).where(eq(jobs.id, id));
  return row;
}

function enqueueNoop(items: number[], payload: Record<string, unknown> = {}, opts: { chunkSize?: number; maxAttempts?: number } = {}) {
  return db.transaction((tx) =>
    store.enqueue(tx as never, { type: 'noop', ref: { type: 'test', id: 1 }, payload, items, ...opts } as never),
  );
}

beforeAll(() => {
  pool = utcPool(workerTestUrl(), 4);
  db = createDb(pool);
  store = new MysqlJobStore(db);
});

afterAll(async () => {
  await pool.end();
});

beforeEach(async () => {
  await db.delete(jobs);
  rmSync(heartbeatFile, { force: true });
});

afterEach(async () => {
  for (const child of children.splice(0)) {
    if (child.exitCode !== null) continue;
    if (child.connected) child.send('shutdown');
    else child.kill('SIGTERM');
    await Promise.race([new Promise((resolve) => child.once('exit', resolve)), sleep(3000)]);
    if (child.exitCode === null) child.kill('SIGKILL');
  }
});

describe('worker process', () => {
  it('claims a job, runs its chunks, finishes it and keeps beating the heartbeat', async () => {
    const child = spawnWorker();
    const id = await enqueueNoop([1, 2, 3, 4, 5], {}, { chunkSize: 2 });

    const row = await waitFor(async () => {
      const current = await jobRow(id!);
      return current?.status === 'done' ? current : null;
    });
    expect(row).toMatchObject({ doneChunks: 3, doneItems: 5, attempts: 1, lockedBy: null, lockedUntil: null });
    expect(row.finishedAt).not.toBeNull();
    expect(existsSync(heartbeatFile)).toBe(true);
    expect(Date.now() - statSync(heartbeatFile).mtimeMs).toBeLessThan(30_000);
    expect(child.exitCode).toBeNull();
    expect(await stopWorker(child)).toBe(0);
  });

  it('retries a failed job with backoff and fails an unknown job type at once', async () => {
    const unknown = await db.transaction((tx) =>
      store.enqueue(tx as never, { type: 'mystery', ref: { type: 'test', id: 1 }, payload: {}, items: [1] } as never),
    );
    const retryId = await enqueueNoop([1], { fail: true }, { maxAttempts: 2 });
    const child = spawnWorker();

    const failed = await waitFor(async () => {
      const current = await jobRow(unknown!);
      return current?.status === 'failed' ? current : null;
    });
    expect(failed.attempts).toBe(1);
    expect(failed.lastError).toBe('No handler for job type mystery');
    expect(failed.finishedAt).not.toBeNull();

    const retried = await waitFor(async () => {
      const current = await jobRow(retryId!);
      return current?.status === 'queued' && current.lastError ? current : null;
    });
    expect(retried).toMatchObject({ status: 'queued', attempts: 1, lockedBy: null, lockedUntil: null, lastError: 'noop persist failed' });
    expect(retried.runAfter.getTime()).toBeGreaterThan(Date.now() + 10_000);
    expect(await stopWorker(child)).toBe(0);
  });

  it('on shutdown finishes the current chunk, releases the job and exits cleanly', async () => {
    const child = spawnWorker();
    const id = await enqueueNoop([1, 2], { delayMs: 1500 }, { chunkSize: 10 });

    await waitFor(async () => {
      const current = await jobRow(id!);
      return current?.status === 'running' && current.lockedBy === 'w-e2e' ? current : null;
    });
    // Give the worker time to enter the chunk's persist before asking it to stop.
    await sleep(400);
    expect(await stopWorker(child)).toBe(0);

    const row = await jobRow(id!);
    expect(row).toMatchObject({ status: 'queued', lockedBy: null, lockedUntil: null, attempts: 0, doneChunks: 1, doneItems: 2 });
    expect(row.finishedAt).toBeNull();
    const [chunk] = await db.select().from(jobChunks).where(eq(jobChunks.jobId, id!));
    expect(chunk).toMatchObject({ seq: 0, done: true });
    expect(chunk!.doneAt).not.toBeNull();
  });
});
