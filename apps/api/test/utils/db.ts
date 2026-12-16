import { hash } from '@node-rs/argon2';
import { emailKey, PERMISSION_KEYS, type Role } from '@tawsela/shared';
import { createConnection, type ResultSetHeader } from 'mysql2/promise';

const connect = () => createConnection({ uri: process.env.DATABASE_URL! });

/**
 * Empties every app table and starts its ids at 1 again, so each test starts from a clean database.
 * DELETE, not TRUNCATE: TRUNCATE drops and remakes all ~50 tables (about 1 s per call), DELETE on the
 * few tables a test filled takes milliseconds. Ids restart only where rows were removed or the counter
 * moved on (a table the test emptied itself).
 */
export async function resetDb(): Promise<void> {
  const conn = await connect();
  try {
    // Fresh counters, not the cached table statistics (kept for a day by default).
    await conn.query('SET SESSION information_schema_stats_expiry = 0');
    const [rows] = await conn.query(
      "SELECT TABLE_NAME AS name, AUTO_INCREMENT AS next FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE' AND TABLE_NAME <> '__drizzle_migrations'",
    );
    await conn.query('SET FOREIGN_KEY_CHECKS = 0');
    for (const { name, next } of rows as { name: string; next: number | null }[]) {
      const [res] = await conn.query<ResultSetHeader>(`DELETE FROM \`${name}\``);
      if (res.affectedRows > 0 || Number(next ?? 1) > 1) await conn.query(`ALTER TABLE \`${name}\` AUTO_INCREMENT = 1`);
    }
    await conn.query('SET FOREIGN_KEY_CHECKS = 1');
  } finally {
    await conn.end();
  }
}

/** Runs one SQL statement against the test database (to set up or inspect rows). */
export async function sql<T = unknown>(statement: string, params: unknown[] = []): Promise<T> {
  const conn = await connect();
  try {
    const [rows] = await conn.query(statement, params);
    return rows as T;
  } finally {
    await conn.end();
  }
}

/**
 * Adds an account directly, as the admin's account creation (Phase 4) or the seed would. An admin
 * gets every permission key (A1), as every admin did on the day permissions shipped.
 */
export async function insertUser(role: Role, phone: string, password: string, email: string | null = null): Promise<number> {
  const res = await sql<ResultSetHeader>(
    'INSERT INTO users (role, phone, email, email_key, first_name, last_name, password_hash) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [role, phone, email, email && emailKey(email), 'Test', role, await hash(password)],
  );
  if (role === 'admin') await setPermissions(res.insertId, PERMISSION_KEYS);
  return res.insertId;
}

/** Replaces an admin account's permission keys (A1). */
export async function setPermissions(userId: number, keys: readonly string[]): Promise<void> {
  await sql('DELETE FROM admin_permissions WHERE user_id = ?', [userId]);
  if (keys.length) await sql(`INSERT INTO admin_permissions (user_id, \`key\`) VALUES ${keys.map(() => '(?, ?)').join(', ')}`, keys.flatMap((k) => [userId, k]));
}
