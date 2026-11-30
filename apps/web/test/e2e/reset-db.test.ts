import { describe, expect, it } from 'vitest';
import { resetDb, sql } from '../utils/db';

/** The helper every dashboard test starts with: an empty database whose ids start at 1. */
describe('resetDb', () => {
  it('starts the ids at 1 again on a table the test itself emptied', async () => {
    await resetDb();
    await sql("INSERT INTO cuisines (name, sort_order) VALUES ('مشويات', 0)");
    // The test removes its own row: nothing is left for the reset to delete.
    await sql('DELETE FROM cuisines');
    await resetDb();
    await sql("INSERT INTO cuisines (name, sort_order) VALUES ('بيتزا', 0)");
    expect(await sql<{ id: number }[]>('SELECT id FROM cuisines')).toEqual([{ id: 1 }]);
  });
});
