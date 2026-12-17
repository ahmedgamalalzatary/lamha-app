import type { Tx } from '@tawsela/db';
import type { JobProgress } from '@tawsela/shared';

export type { JobProgress, JobStatus } from '@tawsela/shared';

/**
 * What each job type carries. Payload is what every chunk shares; item is one piece of work. The API's
 * enqueue and the worker's handler are both typed against this map.
 */
export interface JobTypes {
  campaign: {
    payload: { campaignId: number; title: string; body: string; path: string | null };
    item: number;
  };
  outreach: {
    payload: { sendId: number; path: string | null };
    item: { userId: number; title: string; body: string };
  };
}

export type JobType = keyof JobTypes;

export interface EnqueueJob<T extends JobType> {
  type: T;
  ref: { type: string; id: number };
  payload: JobTypes[T]['payload'];
  items: JobTypes[T]['item'][];
  /** Items per chunk; 1,000 when not given. */
  chunkSize?: number;
  /** Tries before the job is marked failed; 5 when not given. */
  maxAttempts?: number;
}

/** Adds a job inside the caller's transaction (same commit as the business row). */
export interface JobQueue {
  /** Returns the job id, or null when there are no items (no job is made). */
  enqueue<T extends JobType>(tx: Tx, job: EnqueueJob<T>): Promise<number | null>;
}

/** A job this worker claimed: its lease belongs to `workerId` until `lockedUntil`. */
export interface ClaimedJob {
  id: number;
  type: string;
  refType: string | null;
  refId: number | null;
  payload: unknown;
  totalChunks: number;
  doneChunks: number;
  totalItems: number;
  doneItems: number;
  attempts: number;
  maxAttempts: number;
  workerId: string;
}

/** Both sides of the queue; the API enqueues and reads progress, the worker claims and processes. */
export interface Jobs extends JobQueue, JobStore {}

/** What the worker uses. MySQL implementation: MysqlJobStore. */
export interface JobStore {
  claim(workerId: string, leaseMs: number): Promise<ClaimedJob | null>;
  /** The first chunk not done, locked for this transaction; null when none is left. */
  nextChunk<T>(job: ClaimedJob, tx: Tx): Promise<{ seq: number; items: T[] } | null>;
  /**
   * Marks the chunk done and counts its items. False means the lease was lost: the caller must throw
   * so the transaction rolls back.
   */
  completeChunk(job: ClaimedJob, seq: number, items: number, tx: Tx, leaseMs: number): Promise<boolean>;
  /** Renews the lease while work outside a chunk's transaction runs (pushes). False: the lease was lost. */
  extend(job: ClaimedJob, leaseMs: number): Promise<boolean>;
  finish(job: ClaimedJob): Promise<void>;
  /** Retry with backoff, or fail when the attempts are used up (or at once when `terminal`). */
  fail(job: ClaimedJob, error: unknown, terminal?: boolean): Promise<'retry' | 'failed'>;
  /** Graceful stop: back to queued, lease cleared, the attempt not counted. */
  release(job: ClaimedJob): Promise<void>;
  /** The latest job per ref, keyed `type:id`, for the API's lists. */
  progress(refs: { type: string; id: number }[]): Promise<Map<string, JobProgress>>;
  get(id: number): Promise<JobProgress | null>;
}

/**
 * A handler: `persist` runs inside the chunk's transaction; `after` runs once it committed (network
 * calls). The chunk is marked done in the same transaction as `persist`, so a crash never doubles it.
 */
export interface JobHandler<T extends JobType> {
  type: T;
  persist(tx: Tx, payload: JobTypes[T]['payload'], items: JobTypes[T]['item'][]): Promise<void>;
  after?(payload: JobTypes[T]['payload'], items: JobTypes[T]['item'][]): Promise<void>;
}
