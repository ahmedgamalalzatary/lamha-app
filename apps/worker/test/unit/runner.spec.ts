import type { Db, Tx } from '@tawsela/db';
import type { ClaimedJob, JobHandler, JobProgress, JobStore } from '@tawsela/jobs';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Runner, type RunnerLog, type RunnerOptions } from '../../src/runner/runner.js';

function makeJob(over: Partial<ClaimedJob> = {}): ClaimedJob {
  return {
    id: 7,
    type: 'campaign',
    refType: 'campaign',
    refId: 1,
    payload: { campaignId: 1, title: 't', body: 'b', path: null },
    totalChunks: 2,
    doneChunks: 0,
    totalItems: 4,
    doneItems: 0,
    attempts: 1,
    maxAttempts: 5,
    workerId: 'w1',
    ...over,
  };
}

class FakeStore implements JobStore {
  claims: (ClaimedJob | null)[] = [];
  chunks: { seq: number; items: unknown[] }[] = [];
  events: string[] = [];
  failResult: 'retry' | 'failed' = 'retry';
  claimError: Error | null = null;
  failError: Error | null = null;
  claimedBy: string[] = [];

  async claim(workerId: string): Promise<ClaimedJob | null> {
    this.events.push('claim');
    this.claimedBy.push(workerId);
    if (this.claimError) throw this.claimError;
    return this.claims.shift() ?? null;
  }

  async extend(job: ClaimedJob): Promise<boolean> {
    this.events.push(`extend ${job.id}`);
    return true;
  }

  async nextChunk<T>(job: ClaimedJob): Promise<{ seq: number; items: T[] } | null> {
    this.events.push(`next ${job.id}`);
    return (this.chunks.shift() as { seq: number; items: T[] } | undefined) ?? null;
  }

  async completeChunk(job: ClaimedJob, seq: number, items: number): Promise<boolean> {
    this.events.push(`complete ${seq} ${items}`);
    return true;
  }

  async finish(job: ClaimedJob): Promise<void> {
    this.events.push(`finish ${job.id}`);
  }

  async fail(job: ClaimedJob, error: unknown, terminal?: boolean): Promise<'retry' | 'failed'> {
    this.events.push(`fail ${job.id}${terminal ? ' terminal' : ''}: ${error instanceof Error ? error.message : String(error)}`);
    if (this.failError) {
      const err = this.failError;
      this.failError = null;
      throw err;
    }
    return this.failResult;
  }

  async release(job: ClaimedJob): Promise<void> {
    this.events.push(`release ${job.id}`);
  }

  async progress(): Promise<Map<string, JobProgress>> {
    return new Map();
  }

  async get(): Promise<JobProgress | null> {
    return null;
  }
}

const fakeDb = { transaction: async <T>(fn: (tx: Tx) => Promise<T>): Promise<T> => fn({} as Tx) } as unknown as Db;

let dir: string;
let heartbeatFile: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'tawsela-runner-'));
  heartbeatFile = join(dir, 'heartbeat');
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

function makeRunner(store: FakeStore, handlers: [string, unknown][], log: RunnerLog, over: Partial<RunnerOptions> = {}) {
  return new Runner(
    { db: fakeDb, store, handlers: new Map(handlers) as never, log },
    { workerId: 'w1', concurrency: 1, pollMs: 5, leaseMs: 1000, chunkPauseMs: 0, heartbeatFile, ...over },
  );
}

function collector() {
  const lines: string[] = [];
  const warns: string[] = [];
  return {
    log: (m: string) => lines.push(m),
    warn: (m: string) => warns.push(m),
    lines,
    warns,
  };
}

async function waitFor(check: () => boolean, timeout = 3000): Promise<void> {
  const end = Date.now() + timeout;
  while (!check()) {
    if (Date.now() > end) throw new Error('waitFor timed out');
    await new Promise((r) => setTimeout(r, 5));
  }
}

describe('Runner', () => {
  it('does the chunks in order, persists and completes each in one transaction, runs after, then finishes', async () => {
    const store = new FakeStore();
    store.claims = [makeJob()];
    store.chunks = [
      { seq: 0, items: [1, 2] },
      { seq: 1, items: [3, 4] },
    ];
    const handler: JobHandler<'campaign'> = {
      type: 'campaign',
      async persist(_tx, payload, items) {
        store.events.push(`persist ${items.join(',')}`);
        expect(payload.campaignId).toBe(1);
      },
      async after(_payload, items) {
        store.events.push(`after ${items.join(',')}`);
      },
    };
    const log = collector();
    const runner = makeRunner(store, [['campaign', handler]], log);
    runner.start();
    await waitFor(() => store.events.includes('finish 7'));
    await runner.stop();

    expect(store.events.filter((e) => e !== 'claim')).toEqual([
      'next 7',
      'persist 1,2',
      'complete 0 2',
      'after 1,2',
      'next 7',
      'persist 3,4',
      'complete 1 2',
      'after 3,4',
      'next 7',
      'finish 7',
    ]);
    expect(log.lines.some((l) => /Job 7 started \(campaign, 4 items\)/.test(l))).toBe(true);
    expect(log.lines.some((l) => /Job 7 finished \(campaign, 4 items\) in \d+ ms/.test(l))).toBe(true);
    expect(existsSync(heartbeatFile)).toBe(true);
  });

  it('fails a job whose persist throws, with one warning', async () => {
    const store = new FakeStore();
    store.claims = [makeJob()];
    store.chunks = [{ seq: 0, items: [1] }];
    const handler: JobHandler<'campaign'> = {
      type: 'campaign',
      async persist() {
        throw new Error('boom');
      },
    };
    const log = collector();
    const runner = makeRunner(store, [['campaign', handler]], log);
    runner.start();
    await waitFor(() => log.warns.length > 0);
    await runner.stop();

    expect(store.events).toContain('next 7');
    expect(store.events).toContain('fail 7: boom');
    expect(store.events.some((e) => e.startsWith('complete') || e.startsWith('finish') || e.startsWith('release'))).toBe(false);
    expect(log.warns).toHaveLength(1);
    expect(log.warns[0]).toMatch(/Job 7 failed \(retry\): boom/);
  });

  it('fails a job with no handler at once, without retrying', async () => {
    const store = new FakeStore();
    store.claims = [makeJob({ type: 'mystery' })];
    const log = collector();
    const runner = makeRunner(store, [], log);
    runner.start();
    await waitFor(() => log.warns.length > 0);
    await runner.stop();

    expect(store.events).toContain('fail 7 terminal: No handler for job type mystery');
    expect(store.events.some((e) => e.startsWith('next'))).toBe(false);
    expect(log.warns[0]).toMatch(/Job 7 failed \(failed\): No handler for job type mystery/);
  });

  it('lets the current chunk finish on stop, then releases the job', async () => {
    const store = new FakeStore();
    store.claims = [makeJob()];
    store.chunks = [
      { seq: 0, items: [1] },
      { seq: 1, items: [2] },
    ];
    let releaseGate!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseGate = resolve;
    });
    let entered = false;
    const handler: JobHandler<'campaign'> = {
      type: 'campaign',
      async persist(_tx, _payload, items) {
        entered = true;
        store.events.push(`persist ${items.join(',')}`);
        await gate;
      },
      async after(_payload, items) {
        store.events.push(`after ${items.join(',')}`);
      },
    };
    const log = collector();
    const runner = makeRunner(store, [['campaign', handler]], log);
    runner.start();
    await waitFor(() => entered);
    const stopping = runner.stop();
    releaseGate();
    await stopping;

    expect(store.events.slice(1)).toEqual(['next 7', 'persist 1', 'complete 0 1', 'after 1', 'release 7']);
    expect(log.lines.some((l) => /Job 7 released/.test(l))).toBe(true);
  });

  it('stops promptly when idle and keeps polling after a failed claim', async () => {
    const store = new FakeStore();
    store.claimError = new Error('db down');
    const log = collector();
    const runner = makeRunner(store, [], log, { pollMs: 60_000 });
    runner.start();
    await waitFor(() => log.warns.length > 0);
    store.claimError = null;
    const started = Date.now();
    await runner.stop();
    expect(Date.now() - started).toBeLessThan(500);
    expect(log.warns[0]).toMatch(/Claim failed: db down/);
    expect(store.events.some((e) => e.startsWith('fail') || e.startsWith('release'))).toBe(false);
  });

  it('keeps its loop alive when marking a job failed throws (the database went away)', async () => {
    const store = new FakeStore();
    store.claims = [makeJob({ id: 7 }), makeJob({ id: 8 })];
    store.chunks = [{ seq: 0, items: [1] }];
    store.failError = new Error('db down');
    let calls = 0;
    const handler: JobHandler<'campaign'> = {
      type: 'campaign',
      async persist() {
        calls++;
        if (calls === 1) throw new Error('boom');
      },
    };
    const log = collector();
    const runner = makeRunner(store, [['campaign', handler]], log);
    runner.start();
    await waitFor(() => store.events.includes('finish 8'));
    await runner.stop();

    expect(store.events).toContain('fail 7: boom');
    expect(log.warns.some((w) => /Job 7 .*db down/.test(w))).toBe(true);
  });

  it('renews the lease while after runs (pushes can outlast it)', async () => {
    const store = new FakeStore();
    store.claims = [makeJob()];
    store.chunks = [{ seq: 0, items: [1] }];
    const handler: JobHandler<'campaign'> = {
      type: 'campaign',
      async persist() {},
      async after() {
        await new Promise((r) => setTimeout(r, 120));
      },
    };
    const log = collector();
    const runner = makeRunner(store, [['campaign', handler]], log, { leaseMs: 60 });
    runner.start();
    await waitFor(() => store.events.includes('finish 7'));
    await runner.stop();

    const afterChunk = store.events.slice(store.events.indexOf('complete 0 1'));
    expect(afterChunk.filter((e) => e === 'extend 7').length).toBeGreaterThanOrEqual(2);
  });

  it('gives each loop its own worker id, so two loops never share a lease', async () => {
    const store = new FakeStore();
    const log = collector();
    const runner = makeRunner(store, [], log, { concurrency: 2 });
    runner.start();
    await waitFor(() => new Set(store.claimedBy).size >= 2);
    await runner.stop();

    expect(new Set(store.claimedBy)).toEqual(new Set(['w1:0', 'w1:1']));
  });

  it('keeps the plain worker id with one loop', async () => {
    const store = new FakeStore();
    const log = collector();
    const runner = makeRunner(store, [], log);
    runner.start();
    await waitFor(() => store.claimedBy.length > 0);
    await runner.stop();

    expect(store.claimedBy[0]).toBe('w1');
  });
});
