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
    // The tests share one database, so run the files one after another.
    fileParallelism: false,
  },
});
