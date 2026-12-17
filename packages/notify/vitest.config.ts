import { config } from 'dotenv';
import { defineConfig } from 'vitest/config';

// The deliverer tests use MySQL, on their own database so they can run beside the API's e2e.
const env = config({ path: '../../.env.test', quiet: true }).parsed ?? {};

export default defineConfig({
  test: {
    globals: true,
    root: './',
    include: ['test/**/*.spec.ts'],
    globalSetup: ['test/global-setup.ts'],
    env,
    // Seeding 2,500 accounts takes a few seconds when every package's tests run at once at the root.
    testTimeout: 30_000,
    // The tests share one database, so run the files one after another.
    fileParallelism: false,
  },
});
