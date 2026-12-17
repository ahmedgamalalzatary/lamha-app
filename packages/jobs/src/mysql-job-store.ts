import { jobChunks, jobs, type Db, type Tx } from '@tawsela/db';
import { and, desc, eq, inArray, isNull, lt, lte, or, sql } from 'drizzle-orm';
import type { ClaimedJob, EnqueueJob, JobProgress, JobQueue, JobStore, JobType } from './types.js';

/** Items per chunk when the enqueuer does not choose. */
export const DEFAULT_CHUNK_SIZE = 1000;
/** Tries before a job is marked failed. */
export const DEFAULT_MAX_ATTEMPTS = 5;
const MAX_BACKOFF_SECONDS = 900;
const BACKOFF_BASE_SECONDS = 30;

const now = () => sql`NOW(3)`;
const leaseUntil = (leaseMs: number) => sql`NOW(3) + INTERVAL ${leaseMs * 1000} MICROSECOND`;

/** The MySQL job queue: enqueue in the caller's transaction, claim with SKIP LOCKED, lease per job. */
export class MysqlJobStore implements JobQueue, JobStore {
  constructor(private readonly db: Db) {}

  async enqueue<T extends JobType>(tx: Tx, job: EnqueueJob<T>): Promise<number | null> {
    if (!job.items.length) return null;
    const chunkSize = job.chunkSize ?? DEFAULT_CHUNK_SIZE;
    if (chunkSize < 1) throw new Error('chunkSize must be at least 1');
    const totalChunks = Math.ceil(job.items.length / chunkSize);
    const [inserted] = await tx
      .insert(jobs)
      .values({
        type: job.type,
        refType: job.ref.type,
        refId: job.ref.id,
        payload: job.payload as unknown,
        totalChunks,
        totalItems: job.items.length,
        maxAttempts: job.maxAttempts ?? DEFAULT_MAX_ATTEMPTS,
        runAfter: now(),
      })
      .$returningId();
    const id = inserted!.id;
    // One row per chunk: a chunk of 1,000 outreach items is around 0.5 MB, well under a packet.
    for (let seq = 0; seq < totalChunks; seq++) {
      await tx.insert(jobChunks).values({
        jobId: id,
        seq,
        items: job.items.slice(seq * chunkSize, (seq + 1) * chunkSize),
      });
    }
    return id;
  }

  async claim(workerId: string, leaseMs: number): Promise<ClaimedJob | null> {
    return this.db.transaction(async (tx) => {
      for (;;) {
        const [candidate] = await tx
          .select({ id: jobs.id, attempts: jobs.attempts, maxAttempts: jobs.maxAttempts })
          .from(jobs)
          .where(
            and(
              inArray(jobs.status, ['queued', 'running']),
              lte(jobs.runAfter, now()),
              or(isNull(jobs.lockedUntil), lt(jobs.lockedUntil, now())),
            ),
          )
          .orderBy(jobs.id)
          .limit(1)
          .for('update', { skipLocked: true });
        if (!candidate) return null;
        // A worker that crashed after its last attempt keeps the job "running" until the lease runs
        // out; once the attempts are used up the job fails instead of being claimed again.
        if (candidate.attempts >= candidate.maxAttempts) {
          await tx
            .update(jobs)
            .set({ status: 'failed', lastError: 'lease expired too many times', finishedAt: now(), lockedBy: null, lockedUntil: null })
            .where(eq(jobs.id, candidate.id));
          continue;
        }
        await tx
          .update(jobs)
          .set({
            status: 'running',
            lockedBy: workerId,
            lockedUntil: leaseUntil(leaseMs),
            attempts: sql`${jobs.attempts} + 1`,
            startedAt: sql`COALESCE(${jobs.startedAt}, NOW(3))`,
          })
          .where(eq(jobs.id, candidate.id));
        const [row] = await tx.select().from(jobs).where(eq(jobs.id, candidate.id));
        return toClaimed(row!, workerId);
      }
    });
  }

  async nextChunk<T>(job: ClaimedJob, tx: Tx): Promise<{ seq: number; items: T[] } | null> {
    const [chunk] = await tx
      .select({ seq: jobChunks.seq, items: jobChunks.items })
      .from(jobChunks)
      .where(and(eq(jobChunks.jobId, job.id), eq(jobChunks.done, false)))
      .orderBy(jobChunks.seq)
      .limit(1)
      .for('update');
    return chunk ? { seq: chunk.seq, items: chunk.items as T[] } : null;
  }

  async completeChunk(job: ClaimedJob, seq: number, items: number, tx: Tx, leaseMs: number): Promise<boolean> {
    await tx
      .update(jobChunks)
      .set({ done: true, doneAt: now() })
      .where(and(eq(jobChunks.jobId, job.id), eq(jobChunks.seq, seq)));
    const [res] = await tx
      .update(jobs)
      .set({
        doneChunks: sql`${jobs.doneChunks} + 1`,
        doneItems: sql`${jobs.doneItems} + ${items}`,
        lockedUntil: leaseUntil(leaseMs),
      })
      .where(and(eq(jobs.id, job.id), eq(jobs.lockedBy, job.workerId)));
    return res.affectedRows === 1;
  }

  async extend(job: ClaimedJob, leaseMs: number): Promise<boolean> {
    const [res] = await this.db
      .update(jobs)
      .set({ lockedUntil: leaseUntil(leaseMs) })
      .where(and(eq(jobs.id, job.id), eq(jobs.lockedBy, job.workerId), eq(jobs.status, 'running')));
    return res.affectedRows === 1;
  }

  async finish(job: ClaimedJob): Promise<void> {
    await this.db
      .update(jobs)
      .set({ status: 'done', finishedAt: now(), lockedBy: null, lockedUntil: null })
      .where(and(eq(jobs.id, job.id), eq(jobs.lockedBy, job.workerId)));
  }

  async fail(job: ClaimedJob, error: unknown, terminal = false): Promise<'retry' | 'failed'> {
    const message = (error instanceof Error ? error.message : String(error)).slice(0, 1000);
    const mine = and(eq(jobs.id, job.id), eq(jobs.lockedBy, job.workerId));
    if (terminal || job.attempts >= job.maxAttempts) {
      await this.db
        .update(jobs)
        .set({ status: 'failed', lastError: message, finishedAt: now(), lockedBy: null, lockedUntil: null })
        .where(mine);
      return 'failed';
    }
    const backoffSeconds = Math.min(MAX_BACKOFF_SECONDS, BACKOFF_BASE_SECONDS * 2 ** (Math.max(job.attempts, 1) - 1));
    await this.db
      .update(jobs)
      .set({
        status: 'queued',
        lastError: message,
        lockedBy: null,
        lockedUntil: null,
        runAfter: sql`NOW(3) + INTERVAL ${backoffSeconds} SECOND`,
      })
      .where(mine);
    return 'retry';
  }

  async release(job: ClaimedJob): Promise<void> {
    // A graceful stop did not use up an attempt: claim counted it, so take it back.
    await this.db
      .update(jobs)
      .set({
        status: 'queued',
        lockedBy: null,
        lockedUntil: null,
        attempts: sql`GREATEST(${jobs.attempts} - 1, 0)`,
      })
      .where(and(eq(jobs.id, job.id), eq(jobs.lockedBy, job.workerId), eq(jobs.status, 'running')));
  }

  async progress(refs: { type: string; id: number }[]): Promise<Map<string, JobProgress>> {
    const out = new Map<string, JobProgress>();
    if (!refs.length) return out;
    const rows = await this.db
      .select({ id: jobs.id, type: jobs.type, status: jobs.status, refType: jobs.refType, refId: jobs.refId, total: jobs.totalItems, done: jobs.doneItems, error: jobs.lastError })
      .from(jobs)
      .where(or(...refs.map((r) => and(eq(jobs.refType, r.type), eq(jobs.refId, r.id)))))
      .orderBy(desc(jobs.id));
    for (const row of rows) {
      if (row.refType === null || row.refId === null) continue;
      const key = `${row.refType}:${row.refId}`;
      if (!out.has(key)) out.set(key, toProgress(row));
    }
    return out;
  }

  async get(id: number): Promise<JobProgress | null> {
    const [row] = await this.db
      .select({ id: jobs.id, type: jobs.type, status: jobs.status, total: jobs.totalItems, done: jobs.doneItems, error: jobs.lastError })
      .from(jobs)
      .where(eq(jobs.id, id));
    return row ? toProgress(row) : null;
  }
}

function toProgress(row: { id: number; type: string; status: JobProgress['status']; total: number; done: number; error: string | null }): JobProgress {
  return { id: row.id, type: row.type, status: row.status, total: row.total, done: row.done, error: row.error };
}

function toClaimed(row: typeof jobs.$inferSelect, workerId: string): ClaimedJob {
  return {
    id: row.id,
    type: row.type,
    refType: row.refType,
    refId: row.refId,
    payload: row.payload,
    totalChunks: row.totalChunks,
    doneChunks: row.doneChunks,
    totalItems: row.totalItems,
    doneItems: row.doneItems,
    attempts: row.attempts,
    maxAttempts: row.maxAttempts,
    workerId,
  };
}
