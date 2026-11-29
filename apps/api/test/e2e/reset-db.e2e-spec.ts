import { insertUser, resetDb, sql } from '../utils/db.js';

// Every e2e file leans on resetDb, so it must leave what TRUNCATE left: no rows, and ids from 1 again.
describe('resetDb (test helper)', () => {
  it('empties the tables and starts their ids again at 1', async () => {
    await resetDb();
    await insertUser('customer', '01000000001', 'secret123');
    await insertUser('customer', '01000000002', 'secret123');

    await resetDb();

    expect(await sql<{ n: number }[]>('SELECT COUNT(*) AS n FROM users')).toEqual([{ n: 0 }]);
    expect(await insertUser('customer', '01000000003', 'secret123')).toBe(1);
  });

  it('starts the ids at 1 again on a table the test itself emptied', async () => {
    await resetDb();
    await insertUser('customer', '01000000001', 'secret123');
    await sql('DELETE FROM users');

    await resetDb();

    expect(await insertUser('customer', '01000000002', 'secret123')).toBe(1);
  });
});
