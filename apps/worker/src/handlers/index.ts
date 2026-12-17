import type { JobHandler, JobType } from '@tawsela/jobs';
import type { Deliverer } from '@tawsela/notify';
import { campaignHandler } from './campaign.js';
import { outreachHandler } from './outreach.js';

/** The job handlers this worker runs, by job type. Grows one handler at a time. */
export type WorkerHandlers = Map<string, JobHandler<JobType>>;

export const HANDLERS = Symbol('WORKER_HANDLERS');

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Test-only: lets the runner's tests and e2e drive real jobs (delay, fail, no-op) without touching
 * customers. Not a JobTypes key, so production code cannot enqueue it, and it is only registered
 * while NODE_ENV is test.
 */
const noop = {
  type: 'noop',
  async persist(_tx: unknown, payload: unknown, _items: unknown[]): Promise<void> {
    const options = (payload ?? {}) as { delayMs?: number; fail?: boolean };
    if (options.delayMs) await sleep(options.delayMs);
    if (options.fail) throw new Error('noop persist failed');
  },
};

export function createHandlers(deliverer: Deliverer, nodeEnv: string): WorkerHandlers {
  const handlers: WorkerHandlers = new Map();
  handlers.set('campaign', campaignHandler(deliverer) as unknown as JobHandler<JobType>);
  handlers.set('outreach', outreachHandler(deliverer) as unknown as JobHandler<JobType>);
  if (nodeEnv === 'test') handlers.set('noop', noop as unknown as JobHandler<JobType>);
  return handlers;
}
