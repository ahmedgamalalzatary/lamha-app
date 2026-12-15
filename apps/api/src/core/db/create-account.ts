import { isEgyptianMobile, isValidEmail, normalizeEmail, normalizePhone } from '@tawsela/shared';
import { createConnection, type ResultSetHeader, type RowDataPacket } from 'mysql2/promise';
import { hashPassword } from '../../modules/auth/password.js';
import { newInviteCode } from '../../modules/users/invite-code.js';
import { generatePassword } from '../../modules/users/generated-password.js';

const ROLES = ['admin', 'partner', 'driver', 'customer'] as const;
const OPTIONS = ['role', 'phone', 'first', 'last', 'email', 'store'] as const;

/**
 * An account made on the server itself (`create-account-cli.ts`): the first admin of an empty
 * database, and the accounts store reviewers sign in with, of every kind. A partner runs a store
 * that already exists (made in the dashboard); a driver gets his driver record, as the dashboard's.
 * The first live admin is the owner (A1), with every permission; a later one starts with none, as
 * one made in the dashboard does, until an admin with الصلاحيات gives them.
 */
export interface AccountInput {
  role: (typeof ROLES)[number];
  phone: string;
  firstName: string;
  lastName: string;
  email: string | null;
  storeId: number | null;
}

/** `--role admin|partner|driver|customer --phone 01xxxxxxxxx --first <name> [--last <name>] [--email <email>] [--store <id>]`. */
export function parseAccountArgs(argv: string[]): AccountInput {
  const flags = new Map<string, string>();
  for (let i = 0; i < argv.length; i += 2) {
    if (!argv[i].startsWith('--')) throw new Error(`Unexpected argument: ${argv[i]}`);
    // A value may start with a dash; another option in its place means this one has none.
    const value = argv[i + 1];
    if (value === undefined || OPTIONS.some((o) => value === `--${o}`)) throw new Error(`${argv[i]} needs a value`);
    flags.set(argv[i].slice(2), value.trim());
  }
  const role = ROLES.find((r) => r === flags.get('role'));
  if (!role) throw new Error('--role must be admin, partner, driver or customer');
  const phone = normalizePhone(flags.get('phone') ?? '');
  if (!isEgyptianMobile(phone)) throw new Error('--phone must be an Egyptian mobile (01xxxxxxxxx)');
  const firstName = flags.get('first') ?? '';
  if (!firstName) throw new Error('--first is required');
  const email = flags.get('email') ? normalizeEmail(flags.get('email')!) : null;
  if (email !== null && !isValidEmail(email)) throw new Error('--email is not a valid email');
  if (role === 'customer' && !email) throw new Error('--email is required for a customer (sign-in codes go there)');
  const storeId = flags.has('store') ? Number(flags.get('store')) : null;
  if (role === 'partner' && !(Number.isInteger(storeId) && storeId! > 0)) throw new Error('--store is required for a partner (the id of an existing store)');
  return { role, phone, firstName, lastName: flags.get('last') ?? '', email, storeId: role === 'partner' ? storeId : null };
}

/** Adds the account with a generated password, returned once to be passed on (like the dashboard's). */
export async function createAccount(url: string, input: AccountInput): Promise<{ id: number; password: string }> {
  const conn = await createConnection({ uri: url });
  try {
    if (input.storeId !== null) {
      const [found] = await conn.query<RowDataPacket[]>('SELECT id FROM stores WHERE id = ?', [input.storeId]);
      if (!found.length) throw new Error('No store has this id');
    }
    const [phones] = await conn.query<RowDataPacket[]>('SELECT id FROM users WHERE phone = ?', [input.phone]);
    if (phones.length) throw new Error('This phone already has an account');
    if (input.email) {
      const [emails] = await conn.query<RowDataPacket[]>('SELECT id FROM users WHERE email = ?', [input.email]);
      if (emails.length) throw new Error('This email already has an account');
    }
    let inviteCode: string | null = null;
    while (input.role === 'customer' && !inviteCode) {
      const code = newInviteCode();
      const [codes] = await conn.query<RowDataPacket[]>('SELECT id FROM users WHERE invite_code = ?', [code]);
      if (!codes.length) inviteCode = code;
    }
    const password = generatePassword();
    await conn.beginTransaction();
    try {
      const [res] = await conn.query<ResultSetHeader>(
        'INSERT INTO users (role, phone, email, first_name, last_name, password_hash, invite_code, store_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [input.role, input.phone, input.email, input.firstName, input.lastName, await hashPassword(password), inviteCode, input.storeId],
      );
      if (input.role === 'driver') await conn.query('INSERT INTO drivers (user_id) VALUES (?)', [res.insertId]);
      if (input.role === 'admin') {
        const [admins] = await conn.query<RowDataPacket[]>(
          "SELECT id FROM users WHERE role = 'admin' AND deleted_at IS NULL AND id <> ? FOR UPDATE",
          [res.insertId],
        );
        if (!admins.length) await conn.query('UPDATE users SET is_owner = true WHERE id = ?', [res.insertId]);
      }
      await conn.commit();
      return { id: res.insertId, password };
    } catch (err) {
      await conn.rollback();
      throw err;
    }
  } finally {
    await conn.end();
  }
}
