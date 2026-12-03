import { isEgyptianMobile, isValidEmail, normalizeEmail, normalizePhone } from '@tawsela/shared';
import { createConnection, type ResultSetHeader, type RowDataPacket } from 'mysql2/promise';
import { hashPassword } from '../../modules/auth/password.js';
import { newInviteCode } from '../../modules/users/invite-code.js';
import { generatePassword } from '../../modules/users/generated-password.js';

/**
 * An account made on the server itself (`create-account-cli.ts`): the first admin of an empty
 * database, and the customer accounts store reviewers sign in with. Partners and drivers need a
 * store or a driver record, so an admin makes them in the dashboard as usual (contract §2).
 */
export interface AccountInput {
  role: 'admin' | 'customer';
  phone: string;
  firstName: string;
  lastName: string;
  email: string | null;
}

/** `--role admin|customer --phone 01xxxxxxxxx --first <name> [--last <name>] [--email <email>]`. */
export function parseAccountArgs(argv: string[]): AccountInput {
  const flags = new Map<string, string>();
  for (let i = 0; i < argv.length; i += 2) {
    if (!argv[i].startsWith('--') || argv[i + 1] === undefined) throw new Error(`Unexpected argument: ${argv[i]}`);
    flags.set(argv[i].slice(2), argv[i + 1].trim());
  }
  const role = flags.get('role');
  if (role === 'partner' || role === 'driver') throw new Error('Partners and drivers are made in the dashboard by an admin');
  if (role !== 'admin' && role !== 'customer') throw new Error('--role must be admin or customer');
  const phone = normalizePhone(flags.get('phone') ?? '');
  if (!isEgyptianMobile(phone)) throw new Error('--phone must be an Egyptian mobile (01xxxxxxxxx)');
  const firstName = flags.get('first') ?? '';
  if (!firstName) throw new Error('--first is required');
  const email = flags.get('email') ? normalizeEmail(flags.get('email')!) : null;
  if (email !== null && !isValidEmail(email)) throw new Error('--email is not a valid email');
  if (role === 'customer' && !email) throw new Error('--email is required for a customer (sign-in codes go there)');
  return { role, phone, firstName, lastName: flags.get('last') ?? '', email };
}

/** Adds the account with a generated password, returned once to be passed on (like the dashboard's). */
export async function createAccount(url: string, input: AccountInput): Promise<{ id: number; password: string }> {
  const conn = await createConnection({ uri: url });
  try {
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
    const [res] = await conn.query<ResultSetHeader>(
      'INSERT INTO users (role, phone, email, first_name, last_name, password_hash, invite_code) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [input.role, input.phone, input.email, input.firstName, input.lastName, await hashPassword(password), inviteCode],
    );
    return { id: res.insertId, password };
  } finally {
    await conn.end();
  }
}
