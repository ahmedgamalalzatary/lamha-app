import { defineConfig } from 'vitest/config';

// Unit tests: env and the runner's logic, with a fake store and no database.
export default defineConfig({
  test: {
    globals: true,
    root: './',
    include: ['test/unit/**/*.spec.ts'],
  },
});
