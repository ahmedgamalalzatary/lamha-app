import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { config } from 'dotenv';
import { defineConfig } from 'vitest/config';
import { workerTestUrl } from './test/test-db.js';

// The worker's e2e runs against its own database and spawns the built worker (apps/worker/dist/main.js).
const env = config({ path: '../../.env.test', quiet: true }).parsed ?? {};

export default defineConfig({
  test: {
    globals: true,
    root: './',
    include: ['test/e2e/**/*.e2e-spec.ts'],
    globalSetup: ['test/e2e/global-setup.ts'],
    env: {
      ...env,
      NODE_ENV: 'test',
      DATABASE_URL: workerTestUrl(),
      WORKER_ID: 'test-worker',
      WORKER_POLL_MS: '50',
      WORKER_CHUNK_PAUSE_MS: '0',
      WORKER_LEASE_SECONDS: '30',
      WORKER_HEARTBEAT_FILE: join(tmpdir(), 'tawsela-worker-test-heartbeat'),
    },
    testTimeout: 30_000,
    fileParallelism: false,
  },
});
