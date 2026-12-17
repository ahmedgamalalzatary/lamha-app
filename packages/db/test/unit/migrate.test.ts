import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MIGRATIONS } from '../../src/migrate.js';

describe('MIGRATIONS', () => {
  it('is this package\'s drizzle folder, found without depending on the cwd', () => {
    expect(existsSync(`${MIGRATIONS}/meta/_journal.json`)).toBe(true);
  });
});
