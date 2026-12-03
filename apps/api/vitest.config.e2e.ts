import { config } from 'dotenv';
import { defineConfig } from 'vitest/config';

// e2e tests: the real Nest app over HTTP (supertest). Env, including the
// tawsela_test database, comes from the root .env.test.
const env = config({ path: '../../.env.test', quiet: true }).parsed ?? {};

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['test/e2e/**/*.e2e-spec.ts'],
    globalSetup: ['test/utils/global-setup.ts'],
    // One MySQL connection: a query outside the transaction that holds it waits forever, so the
    // test fails here instead of the API locking up under load (the pool deadlock in checkout).
    env: { ...env, DB_POOL_SIZE: '1' },
    // Tests share one database, so run the files one after another.
    fileParallelism: false,
  },
});
