import { hash } from '@node-rs/argon2';
import { type AuthResponse, PERMISSION_KEYS, type Role } from '@tawsela/shared';
import { config } from 'dotenv';
import { createConnection, type ResultSetHeader } from 'mysql2/promise';
import { API_URL, webTestDbUrl } from './env';

config({ path: '../../.env.test', override: true, quiet: true });

export const PASSWORD = 'secret123';

const connect = () => createConnection({ uri: webTestDbUrl() });

/** Runs one SQL statement against the dashboard tests' database. */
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

/** Adds an account row, as the seed or an admin would. */
export async function insertUser(role: Role, phone: string, firstName = 'أحمد', lastName = ''): Promise<number> {
  const res = await sql<ResultSetHeader>(
    'INSERT INTO users (role, phone, first_name, last_name, password_hash) VALUES (?, ?, ?, ?, ?)',
    [role, phone, firstName, lastName, await hash(PASSWORD)],
  );
  // An admin gets every permission key (A1), as every admin did on the day permissions shipped.
  if (role === 'admin') await setPermissions(res.insertId, PERMISSION_KEYS);
  return res.insertId;
}

/** Replaces an admin account's permission keys (A1). */
export async function setPermissions(userId: number, keys: readonly string[]): Promise<void> {
  await sql('DELETE FROM admin_permissions WHERE user_id = ?', [userId]);
  if (keys.length) await sql(`INSERT INTO admin_permissions (user_id, \`key\`) VALUES ${keys.map(() => '(?, ?)').join(', ')}`, keys.flatMap((k) => [userId, k]));
}

/**
 * Signs in through the real API as the dashboard does: the session in the page's memory, the
 * refresh token in the browser's cookie jar (review F11).
 */
export async function signInAs(phone: string): Promise<AuthResponse> {
  const { api } = await import('@/core/api/client');
  return api.signIn(phone, PASSWORD);
}

/** Whether this refresh cookie still renews a session on the server. */
export async function cookieRenews(cookie: string | undefined): Promise<boolean> {
  if (!cookie) return false;
  const res = await fetch(`${API_URL}/auth/refresh`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-session': 'cookie', cookie: `tawsela_rt=${cookie}` },
    body: '{}',
  });
  return res.ok;
}
