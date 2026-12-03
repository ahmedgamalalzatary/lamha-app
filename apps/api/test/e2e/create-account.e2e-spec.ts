import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { createAccount, parseAccountArgs } from '../../src/core/db/create-account.js';
import { createTestApp } from '../utils/app.js';
import { insertUser, resetDb, sql } from '../utils/db.js';

// `node dist/core/db/create-account.js`: the first admin on an empty server, and review accounts.
describe('create-account (server command)', () => {
  let app: INestApplication<App>;
  const http = () => request(app.getHttpServer());
  const url = () => process.env.DATABASE_URL!;

  beforeAll(async () => {
    app = await createTestApp();
  });
  beforeEach(async () => {
    await resetDb();
  });
  afterAll(async () => {
    await app.close();
  });

  it('makes an admin on an empty database who can sign in with the password it prints', async () => {
    const input = parseAccountArgs(['--role', 'admin', '--phone', '+20 155 445 9196', '--first', 'مدير', '--last', 'وصّل']);
    const { id, password } = await createAccount(url(), input);

    expect(password).toMatch(/^[A-Za-z2-9]{10}$/);
    expect(await sql('SELECT id, role, phone, first_name AS firstName, last_name AS lastName FROM users')).toEqual([
      { id, role: 'admin', phone: '01554459196', firstName: 'مدير', lastName: 'وصّل' },
    ]);
    const res = await http().post('/v1/auth/login').send({ phone: '01554459196', password }).expect(201);
    expect(res.body.accessToken).toEqual(expect.any(String));
    await http().get('/v1/admin/admins').set('Authorization', `Bearer ${res.body.accessToken}`).expect(200);
  });

  it('makes a customer with an email and an invite code, for store review sign-ins', async () => {
    const input = parseAccountArgs(['--role', 'customer', '--phone', '01000000007', '--first', 'Review', '--email', ' Review@Example.com ']);
    const { password } = await createAccount(url(), input);

    const [row] = await sql<{ email: string; inviteCode: string }[]>('SELECT email, invite_code AS inviteCode FROM users');
    expect(row.email).toBe('review@example.com');
    expect(row.inviteCode).toMatch(/^[A-Z2-9]{6}$/);
    await http().post('/v1/auth/login').send({ phone: '01000000007', password }).expect(201);
  });

  it('refuses a phone or an email that already has an account', async () => {
    await insertUser('customer', '01000000007', 'secret123', 'taken@example.com');

    await expect(createAccount(url(), parseAccountArgs(['--role', 'admin', '--phone', '01000000007', '--first', 'A']))).rejects.toThrow(
      'This phone already has an account',
    );
    await expect(
      createAccount(url(), parseAccountArgs(['--role', 'customer', '--phone', '01000000008', '--first', 'A', '--email', 'taken@example.com'])),
    ).rejects.toThrow('This email already has an account');
    expect(await sql('SELECT COUNT(*) AS n FROM users')).toEqual([{ n: 1 }]);
  });

  it('checks what it is given before touching the database', () => {
    expect(() => parseAccountArgs(['--phone', '01000000007', '--first', 'A'])).toThrow('--role must be admin or customer');
    expect(() => parseAccountArgs(['--role', 'partner', '--phone', '01000000007', '--first', 'A'])).toThrow(
      'Partners and drivers are made in the dashboard',
    );
    expect(() => parseAccountArgs(['--role', 'admin', '--phone', '0123', '--first', 'A'])).toThrow('--phone must be an Egyptian mobile');
    expect(() => parseAccountArgs(['--role', 'admin', '--phone', '01000000007'])).toThrow('--first is required');
    expect(() => parseAccountArgs(['--role', 'customer', '--phone', '01000000007', '--first', 'A'])).toThrow('--email is required for a customer');
    expect(() => parseAccountArgs(['--role', 'customer', '--phone', '01000000007', '--first', 'A', '--email', 'nope'])).toThrow(
      '--email is not a valid email',
    );
  });
});
