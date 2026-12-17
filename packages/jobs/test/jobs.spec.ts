import { createDb, jobChunks, jobs, utcPool, type Db } from '@tawsela/db';
import { sql } from 'drizzle-orm';
import type { Pool } from 'mysql2/promise';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MysqlJobStore } from '../src/index.js';
import { jobsTestUrl } from './test-db.js';

let pool: Pool;
let otherPool: Pool;
let db: Db;
let store: MysqlJobStore;
let otherStore: MysqlJobStore;

const payload = { campaignId: 7, title: 'عنوان', body: 'نص', path: null };
let refId = 1;
const nextRef = () => ++refId;

async function enqueueJob(storeToUse: MysqlJobStore, dbToUse: Db, items: number[], opts: { chunkSize?: number; maxAttempts?: number } = {}) {
  const ref = nextRef();
  const id = await dbToUse.transaction((tx) =>
    storeToUse.enqueue(tx, { type: 'campaign', ref: { type: 'campaign', id: ref }, payload: { ...payload, campaignId: ref }, items, ...opts }),
  );
  return { id, refId: ref };
}

beforeAll(() => {
  pool = utcPool(jobsTestUrl(), 4);
  otherPool = utcPool(jobsTestUrl(), 2);
  db = createDb(pool);
  store = new MysqlJobStore(db);
  otherStore = new MysqlJobStore(createDb(otherPool));
});

afterAll(async () => {
  await pool.end();
  await otherPool.end();
});

beforeEach(async () => {
  await db.execute(sql`DELETE FROM jobs`);
});

describe('MysqlJobStore.enqueue', () => {
  it('is atomic with the caller: a rolled-back transaction leaves no job', async () => {
    await expect(
      db.transaction(async (tx) => {
        await store.enqueue(tx, { type: 'campaign', ref: { type: 'campaign', id: 1 }, payload, items: [1, 2, 3] });
        throw new Error('rollback');
      }),
    ).rejects.toThrow('rollback');

    expect(await db.select().from(jobs)).toHaveLength(0);
    expect(await db.select().from(jobChunks)).toHaveLength(0);
  });

  it('0 items gives no job', async () => {
    expect((await enqueueJob(store, db, [])).id).toBeNull();
    expect(await db.select().from(jobs)).toHaveLength(0);
    expect(await db.select().from(jobChunks)).toHaveLength(0);
  });

  it('chunks 2,500 items into 3 chunks of 1,000, 1,000 and 500', async () => {
    const items = Array.from({ length: 2500 }, (_, i) => i + 1);
    const { id, refId } = await enqueueJob(store, db, items);
    expect(id).not.toBeNull();

    const [job] = await db.select().from(jobs);
    expect(job).toMatchObject({
      id,
      type: 'campaign',
      status: 'queued',
      refType: 'campaign',
      refId,
      totalChunks: 3,
      totalItems: 2500,
      doneChunks: 0,
      doneItems: 0,
      attempts: 0,
      maxAttempts: 5,
      lockedBy: null,
      lockedUntil: null,
      lastError: null,
      startedAt: null,
      finishedAt: null,
    });
    expect(job!.payload).toEqual({ ...payload, campaignId: refId });

    const chunks = await db.select().from(jobChunks);
    chunks.sort((a, b) => a.seq - b.seq);
    expect(chunks.map((c) => c.seq)).toEqual([0, 1, 2]);
    expect(chunks.map((c) => (c.items as number[]).length)).toEqual([1000, 1000, 500]);
    expect(chunks[0]!.items).toEqual(items.slice(0, 1000));
    expect(chunks[2]!.items).toEqual(items.slice(2000));
    expect(chunks.every((c) => c.done === false && c.doneAt === null)).toBe(true);
  });

  it('honours chunkSize and maxAttempts', async () => {
    await enqueueJob(store, db, [1, 2, 3, 4, 5], { chunkSize: 2, maxAttempts: 3 });
    const [job] = await db.select().from(jobs);
    expect(job!.maxAttempts).toBe(3);
    expect(job!.totalChunks).toBe(3);
    const chunks = await db.select().from(jobChunks);
    chunks.sort((a, b) => a.seq - b.seq);
    expect(chunks.map((c) => c.items)).toEqual([[1, 2], [3, 4], [5]]);
  });
});

describe('MysqlJobStore.claim', () => {
  it('marks the job running and takes the lease', async () => {
    const { id, refId } = await enqueueJob(store, db, [1, 2, 3]);
    const before = Date.now();
    const job = await store.claim('w1', 60_000);
    expect(job).not.toBeNull();
    expect(job).toMatchObject({ id, type: 'campaign', refType: 'campaign', refId, totalChunks: 1, totalItems: 3, doneChunks: 0, doneItems: 0, attempts: 1, maxAttempts: 5, workerId: 'w1' });
    expect(job!.payload).toEqual({ ...payload, campaignId: refId });

    const [row] = await db.select().from(jobs);
    expect(row!.status).toBe('running');
    expect(row!.lockedBy).toBe('w1');
    expect(row!.attempts).toBe(1);
    expect(row!.startedAt).not.toBeNull();
    expect(row!.lockedUntil!.getTime()).toBeGreaterThan(before + 30_000);

    expect(await otherStore.claim('w2', 60_000)).toBeNull();
  });

  it('two claims at once never get the same job', async () => {
    const { id } = await enqueueJob(store, db, [1, 2, 3]);
    const [a, b] = await Promise.all([store.claim('a', 60_000), otherStore.claim('b', 60_000)]);
    const got = [a, b].filter((j) => j !== null);
    expect(got).toHaveLength(1);
    expect(got[0]!.id).toBe(id);
    const [row] = await db.select().from(jobs);
    expect(row!.lockedBy).toBe(got[0]!.workerId);
  });

  it('skips a job another transaction is claiming instead of waiting', async () => {
    const { id } = await enqueueJob(store, db, [1, 2, 3]);
    let claimedWhileLocked: unknown = 'not called';
    await db.transaction(async (tx) => {
      await tx.select({ id: jobs.id }).from(jobs).for('update');
      claimedWhileLocked = await otherStore.claim('b', 60_000);
    });
    expect(claimedWhileLocked).toBeNull();

    const claimed = await store.claim('a', 60_000);
    expect(claimed?.id).toBe(id);
  });

  it('claims a job again after its lease ran out, counting an attempt', async () => {
    const { id } = await enqueueJob(store, db, [1, 2, 3]);
    await store.claim('w1', 60_000);
    await db.execute(sql`UPDATE jobs SET locked_until = NOW(3) - INTERVAL 1 SECOND WHERE id = ${id}`);

    const job = await otherStore.claim('w2', 60_000);
    expect(job).toMatchObject({ id, workerId: 'w2', attempts: 2 });
    const [row] = await db.select().from(jobs);
    expect(row!.lockedBy).toBe('w2');
  });

  it('fails a job whose lease expired too many times and claims the next one', async () => {
    const { id: first } = await enqueueJob(store, db, [1], { maxAttempts: 1 });
    const { id: second } = await enqueueJob(store, db, [1], { maxAttempts: 1 });
    await store.claim('w1', 60_000);
    await db.execute(sql`UPDATE jobs SET locked_until = NOW(3) - INTERVAL 1 SECOND WHERE id = ${first}`);

    const job = await otherStore.claim('w2', 60_000);
    expect(job?.id).toBe(second);

    const rows = await db.select().from(jobs);
    const failed = rows.find((r) => r.id === first)!;
    expect(failed.status).toBe('failed');
    expect(failed.lastError).toContain('lease expired');
    expect(failed.finishedAt).not.toBeNull();
    expect(failed.lockedBy).toBeNull();
  });
});

describe('MysqlJobStore chunks, finish, progress', () => {
  it('does the chunks in order, guards the lease, and counts progress', async () => {
    const { id, refId } = await enqueueJob(store, db, Array.from({ length: 2500 }, (_, i) => i + 1));
    const job = (await store.claim('w1', 60_000))!;

    const seqs: number[] = [];
    for (;;) {
      const done = await db.transaction(async (tx) => {
        const chunk = await store.nextChunk<number>(job, tx);
        if (!chunk) return null;
        seqs.push(chunk.seq);
        expect(await store.completeChunk(job, chunk.seq, chunk.items.length, tx, 60_000)).toBe(true);
        return chunk;
      });
      if (!done) break;
    }
    expect(seqs).toEqual([0, 1, 2]);
    const [mid] = await db.select().from(jobs);
    expect(mid).toMatchObject({ status: 'running', doneChunks: 3, doneItems: 2500 });

    await store.finish(job);
    const [row] = await db.select().from(jobs);
    expect(row).toMatchObject({ status: 'done', doneChunks: 3, doneItems: 2500, lockedBy: null, lockedUntil: null });
    expect(row!.finishedAt).not.toBeNull();

    const none = await db.transaction((tx) => store.nextChunk<number>(job, tx));
    expect(none).toBeNull();

    const progress = await store.progress([{ type: 'campaign', id: refId }, { type: 'campaign', id: 999_999 }]);
    expect(progress.get(`campaign:${refId}`)).toEqual({ id, type: 'campaign', status: 'done', total: 2500, done: 2500, error: null });
    expect(progress.has('campaign:999999')).toBe(false);
    expect(await store.get(id!)).toEqual({ id, type: 'campaign', status: 'done', total: 2500, done: 2500, error: null });
    expect(await store.get(999_999)).toBeNull();
  });

  it('a lost lease makes completeChunk false, and the caller rolls the chunk back', async () => {
    const { id } = await enqueueJob(store, db, [1, 2, 3]);
    const job = (await store.claim('w1', 60_000))!;
    await db.execute(sql`UPDATE jobs SET locked_by = 'w2' WHERE id = ${id}`);

    await expect(
      db.transaction(async (tx) => {
        const chunk = await store.nextChunk<number>(job, tx);
        expect(chunk).not.toBeNull();
        const ok = await store.completeChunk(job, chunk!.seq, chunk!.items.length, tx, 60_000);
        expect(ok).toBe(false);
        throw new Error('lease lost');
      }),
    ).rejects.toThrow('lease lost');

    const [chunk] = await db.select().from(jobChunks);
    expect(chunk!.done).toBe(false);
    expect(chunk!.doneAt).toBeNull();
    const [row] = await db.select().from(jobs);
    expect(row).toMatchObject({ doneChunks: 0, doneItems: 0 });
  });

  it('extend renews the lease for its owner only', async () => {
    const { id } = await enqueueJob(store, db, [1, 2, 3]);
    const job = (await store.claim('w1', 1_000))!;
    const before = Date.now();
    expect(await store.extend(job, 60_000)).toBe(true);
    const [row] = await db.select().from(jobs);
    expect(row!.lockedUntil!.getTime()).toBeGreaterThan(before + 30_000);

    await db.execute(sql`UPDATE jobs SET locked_by = 'w2' WHERE id = ${id}`);
    expect(await store.extend(job, 60_000)).toBe(false);
  });
});

describe('MysqlJobStore.fail and release', () => {
  it('retries with backoff, then fails after maxAttempts, keeping 1,000 chars of the error', async () => {
    const { id } = await enqueueJob(store, db, [1], { maxAttempts: 2 });
    const first = (await store.claim('w1', 60_000))!;
    expect(await store.fail(first, new Error('boom'))).toBe('retry');

    let [row] = await db.select().from(jobs);
    expect(row).toMatchObject({ status: 'queued', lockedBy: null, lockedUntil: null, lastError: 'boom', attempts: 1 });
    const wait = row!.runAfter.getTime() - Date.now();
    expect(wait).toBeGreaterThan(20_000);
    expect(wait).toBeLessThan(45_000);
    expect(await store.claim('w1', 60_000)).toBeNull();

    await db.execute(sql`UPDATE jobs SET run_after = NOW(3) - INTERVAL 1 SECOND WHERE id = ${id}`);
    const second = (await store.claim('w1', 60_000))!;
    expect(second.attempts).toBe(2);
    expect(await store.fail(second, new Error('x'.repeat(1500)))).toBe('failed');

    ;[row] = await db.select().from(jobs);
    expect(row).toMatchObject({ status: 'failed', lockedBy: null, lockedUntil: null });
    expect(row!.lastError).toHaveLength(1000);
    expect(row!.finishedAt).not.toBeNull();
    await db.execute(sql`UPDATE jobs SET run_after = NOW(3) - INTERVAL 1 SECOND WHERE id = ${id}`);
    expect(await store.claim('w2', 60_000)).toBeNull();
  });

  it('release puts the job back without counting an attempt', async () => {
    const { id } = await enqueueJob(store, db, [1, 2]);
    const job = (await store.claim('w1', 60_000))!;
    expect(job.attempts).toBe(1);

    await store.release(job);
    const [row] = await db.select().from(jobs);
    expect(row).toMatchObject({ id, status: 'queued', lockedBy: null, lockedUntil: null, attempts: 0 });

    const again = (await otherStore.claim('w2', 60_000))!;
    expect(again).toMatchObject({ id, workerId: 'w2', attempts: 1 });
  });
});
