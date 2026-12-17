import { writeFileSync } from 'node:fs';
import type { Db, Tx } from '@tawsela/db';
import type { ClaimedJob, JobHandler, JobStore, JobType } from '@tawsela/jobs';

/** The slice of a logger the runner needs (Nest's Logger fits). */
export interface RunnerLog {
  log(message: string): void;
  warn(message: string): void;
}

export interface RunnerDeps {
  db: Db;
  store: JobStore;
  handlers: Map<string, JobHandler<JobType>>;
  log: RunnerLog;
}

export interface RunnerOptions {
  workerId: string;
  concurrency: number;
  pollMs: number;
  leaseMs: number;
  chunkPauseMs: number;
  heartbeatFile: string;
}

/** The heartbeat is written every loop turn and at least this often during a long chunk. */
const HEARTBEAT_INTERVAL_MS = 10_000;

/**
 * Claims jobs and runs each job's chunks in order. One worker owns a job at a time, so Expo stays
 * under its rate and progress stays simple; several workers or loops take different jobs.
 *
 * Delivery semantics: `persist` and the chunk's done mark share one transaction (الإشعارات rows are
 * written exactly once), and `after` (pushes) runs after that commit, so a crash can lose at most
 * one chunk's pushes and never doubles them.
 */
export class Runner {
  private stopping = false;
  private loops: Promise<void>[] = [];
  private readonly wakers = new Set<() => void>();
  private heartbeatTimer: ReturnType<typeof setInterval> | undefined;
  private heartbeatWarned = false;

  constructor(
    private readonly deps: RunnerDeps,
    private readonly options: RunnerOptions,
  ) {}

  start(): void {
    if (this.loops.length) return;
    this.stopping = false;
    this.beat();
    this.heartbeatTimer = setInterval(() => this.beat(), HEARTBEAT_INTERVAL_MS);
    this.heartbeatTimer.unref();
    // Each loop gets its own lease owner: with one shared id, a loop could pick up another loop's
    // expired job and both would pass the lease checks.
    const { workerId, concurrency } = this.options;
    for (let i = 0; i < concurrency; i++) this.loops.push(this.loop(concurrency > 1 ? `${workerId}:${i}` : workerId));
  }

  /** Stops claiming; lets the chunk in hand finish (transaction plus after), then releases the job. */
  async stop(): Promise<void> {
    this.stopping = true;
    for (const wake of Array.from(this.wakers)) wake();
    clearInterval(this.heartbeatTimer);
    this.heartbeatTimer = undefined;
    await Promise.all(this.loops);
    this.loops = [];
  }

  private beat(): void {
    try {
      writeFileSync(this.options.heartbeatFile, String(Date.now()));
    } catch (err) {
      if (!this.heartbeatWarned) {
        this.heartbeatWarned = true;
        this.deps.log.warn(`Heartbeat not written to ${this.options.heartbeatFile}: ${String(err)}`);
      }
    }
  }

  private async loop(workerId: string): Promise<void> {
    while (!this.stopping) {
      this.beat();
      let job: ClaimedJob | null;
      try {
        job = await this.deps.store.claim(workerId, this.options.leaseMs);
      } catch (err) {
        this.deps.log.warn(`Claim failed: ${err instanceof Error ? err.message : String(err)}`);
        await this.sleep(this.options.pollMs);
        continue;
      }
      if (!job) {
        await this.sleep(this.options.pollMs);
        continue;
      }
      try {
        await this.runJob(job);
      } catch (err) {
        // The store itself failed (fail/release/finish, e.g. the database went away). Keep the loop
        // alive: the heartbeat timer would otherwise report a dead loop as healthy. The lease runs out
        // and the job is claimed again.
        this.deps.log.warn(`Job ${job.id} not settled: ${err instanceof Error ? err.message : String(err)}`);
        await this.sleep(this.options.pollMs);
      }
    }
  }

  /** Runs `after` while renewing the job's lease, so slow pushes don't let another worker take it. */
  private async afterWithLease(job: ClaimedJob, run: () => Promise<void>): Promise<void> {
    const { store, log } = this.deps;
    const { leaseMs } = this.options;
    const timer = setInterval(() => {
      store.extend(job, leaseMs).then(
        (ok) => {
          if (!ok) log.warn(`Job ${job.id} lost its lease while sending`);
        },
        (err: unknown) => log.warn(`Job ${job.id} lease not renewed: ${err instanceof Error ? err.message : String(err)}`),
      );
    }, Math.max(Math.floor(leaseMs / 3), 1));
    try {
      await run();
    } finally {
      clearInterval(timer);
    }
  }

  private async runJob(job: ClaimedJob): Promise<void> {
    const { db, store, handlers, log } = this.deps;
    const handler = handlers.get(job.type);
    if (!handler) {
      const error = new Error(`No handler for job type ${job.type}`);
      await store.fail(job, error, true);
      log.warn(`Job ${job.id} failed (failed): ${error.message}`);
      return;
    }
    const started = Date.now();
    log.log(`Job ${job.id} started (${job.type}, ${job.totalItems} items)`);
    try {
      for (;;) {
        if (this.stopping) {
          await store.release(job);
          log.log(`Job ${job.id} released`);
          return;
        }
        this.beat();
        const chunk = await db.transaction(async (tx: Tx) => {
          const next = await store.nextChunk<unknown>(job, tx);
          if (!next) return null;
          await handler.persist(tx, job.payload as never, next.items as never);
          // Marked done in the same transaction: a crash between here and `after` never doubles rows.
          if (!(await store.completeChunk(job, next.seq, next.items.length, tx, this.options.leaseMs))) {
            throw new Error(`Lease lost on job ${job.id} chunk ${next.seq}`);
          }
          return next;
        });
        if (!chunk) break;
        this.beat();
        const after = handler.after;
        if (after) await this.afterWithLease(job, () => after(job.payload as never, chunk.items as never));
        if (this.stopping) {
          await store.release(job);
          log.log(`Job ${job.id} released`);
          return;
        }
        await this.sleep(this.options.chunkPauseMs);
      }
      await store.finish(job);
      log.log(`Job ${job.id} finished (${job.type}, ${job.totalItems} items) in ${Date.now() - started} ms`);
    } catch (err) {
      const outcome = await store.fail(job, err);
      log.warn(`Job ${job.id} failed (${outcome}): ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  private sleep(ms: number): Promise<void> {
    if (this.stopping || ms <= 0) return Promise.resolve();
    return new Promise((resolve) => {
      const wake = () => {
        clearTimeout(timer);
        this.wakers.delete(wake);
        resolve();
      };
      const timer = setTimeout(() => {
        this.wakers.delete(wake);
        resolve();
      }, ms);
      this.wakers.add(wake);
    });
  }
}
