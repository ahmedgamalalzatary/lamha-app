import { hostname } from 'node:os';
import { describe, expect, it } from 'vitest';
import { validateWorkerEnv } from '../../src/config/env.js';

const valid = { NODE_ENV: 'test', DATABASE_URL: 'mysql://root:pw@localhost:3306/tawsela' };

describe('worker env', () => {
  it('needs only NODE_ENV and DATABASE_URL and fills the worker defaults', () => {
    const env = validateWorkerEnv(valid);
    expect(env).toMatchObject({
      NODE_ENV: 'test',
      DATABASE_URL: valid.DATABASE_URL,
      DB_POOL_SIZE: 4,
      WORKER_ID: hostname(),
      WORKER_CONCURRENCY: 1,
      WORKER_POLL_MS: 2000,
      WORKER_LEASE_SECONDS: 180,
      WORKER_CHUNK_PAUSE_MS: 500,
      WORKER_HEARTBEAT_FILE: '/tmp/worker-heartbeat',
    });
    expect(env.EXPO_ACCESS_TOKEN).toBeUndefined();
  });

  it('does not ask for the API\'s SMTP or JWT settings', () => {
    expect(() => validateWorkerEnv({ ...valid, NODE_ENV: 'production' })).not.toThrow();
  });

  it('reads its numbers and WORKER_ID from strings', () => {
    const env = validateWorkerEnv({
      ...valid,
      DB_POOL_SIZE: '6',
      WORKER_ID: 'worker-7',
      WORKER_CONCURRENCY: '4',
      WORKER_POLL_MS: '50',
      WORKER_LEASE_SECONDS: '30',
      WORKER_CHUNK_PAUSE_MS: '0',
      WORKER_HEARTBEAT_FILE: 'C:/tmp/hb',
      EXPO_ACCESS_TOKEN: 'token',
    });
    expect(env).toMatchObject({
      DB_POOL_SIZE: 6,
      WORKER_ID: 'worker-7',
      WORKER_CONCURRENCY: 4,
      WORKER_POLL_MS: 50,
      WORKER_LEASE_SECONDS: 30,
      WORKER_CHUNK_PAUSE_MS: 0,
      WORKER_HEARTBEAT_FILE: 'C:/tmp/hb',
      EXPO_ACCESS_TOKEN: 'token',
    });
  });

  it('rejects a missing or non-mysql DATABASE_URL and out-of-range numbers', () => {
    expect(() => validateWorkerEnv({ NODE_ENV: 'test' })).toThrow(/DATABASE_URL/);
    expect(() => validateWorkerEnv({ ...valid, DATABASE_URL: 'postgres://x@y/z' })).toThrow(/DATABASE_URL/);
    expect(() => validateWorkerEnv({ ...valid, WORKER_CONCURRENCY: '9' })).toThrow(/WORKER_CONCURRENCY/);
    expect(() => validateWorkerEnv({ ...valid, WORKER_CONCURRENCY: '0' })).toThrow(/WORKER_CONCURRENCY/);
    expect(() => validateWorkerEnv({ ...valid, WORKER_POLL_MS: 'nope' })).toThrow(/WORKER_POLL_MS/);
    expect(() => validateWorkerEnv({ ...valid, WORKER_POLL_MS: '0' })).toThrow(/WORKER_POLL_MS/);
    expect(() => validateWorkerEnv({ ...valid, WORKER_LEASE_SECONDS: '0' })).toThrow(/WORKER_LEASE_SECONDS/);
    expect(() => validateWorkerEnv({ ...valid, WORKER_CHUNK_PAUSE_MS: '-1' })).toThrow(/WORKER_CHUNK_PAUSE_MS/);
    expect(() => validateWorkerEnv({ ...valid, DB_POOL_SIZE: '0' })).toThrow(/DB_POOL_SIZE/);
  });
});
