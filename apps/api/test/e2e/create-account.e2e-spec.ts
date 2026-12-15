import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { createAccount, parseAccountArgs } from '../../src/core/db/create-account.js';
import { createTestApp } from '../utils/app.js';
import { insertStore } from '../utils/catalog.js';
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

  it('the first admin is the owner (A1); one made later is not, and starts with no permissions', async () => {
    const first = await createAccount(url(), parseAccountArgs(['--role', 'admin', '--phone', '01554459196', '--first', 'مدير']));
    const second = await createAccount(url(), parseAccountArgs(['--role', 'admin', '--phone', '01554459197', '--first', 'موظف']));
    expect(await sql('SELECT id, is_owner AS owner FROM users ORDER BY id')).toEqual([
      { id: first.id, owner: 1 },
      { id: second.id, owner: 0 },
    ]);
    expect(await sql('SELECT * FROM admin_permissions')).toEqual([]);
    const res = await http().post('/v1/auth/login').send({ phone: '01554459197', password: second.password }).expect(201);
    await http().get('/v1/admin/admins').set('Authorization', `Bearer ${res.body.accessToken}`).expect(403);
  });

  it('makes a customer with an email and an invite code, for store review sign-ins', async () => {
    const input = parseAccountArgs(['--role', 'customer', '--phone', '01000000007', '--first', 'Review', '--email', ' Review@Example.com ']);
    const { password } = await createAccount(url(), input);

    const [row] = await sql<{ email: string; inviteCode: string }[]>('SELECT email, invite_code AS inviteCode FROM users');
    expect(row.email).toBe('review@example.com');
    expect(row.inviteCode).toMatch(/^[A-Z2-9]{6}$/);
    await http().post('/v1/auth/login').send({ phone: '01000000007', password }).expect(201);
  });

  it('makes a partner who runs an existing store', async () => {
    const storeId = await insertStore();
    const { id, password } = await createAccount(url(), parseAccountArgs(['--role', 'partner', '--phone', '01000000002', '--first', 'Store', '--store', String(storeId)]));

    expect(await sql('SELECT role, store_id AS storeId FROM users WHERE id = ?', [id])).toEqual([{ role: 'partner', storeId }]);
    const { accessToken } = (await http().post('/v1/auth/login').send({ phone: '01000000002', password }).expect(201)).body;
    await http().get('/v1/partner/store').set('Authorization', `Bearer ${accessToken}`).expect(200);
  });

  it('says which option has no value, rather than taking the next option as it', () => {
    expect(() => parseAccountArgs(['--role', 'admin', '--phone', '01012345678', '--first', '--last', 'وصّل'])).toThrow('--first needs a value');
    expect(() => parseAccountArgs(['--role', 'admin', '--phone', '01012345678', '--first'])).toThrow('--first needs a value');
    // A value may still start with a dash.
    expect(parseAccountArgs(['--role', 'admin', '--phone', '01012345678', '--first', '-Ali-']).firstName).toBe('-Ali-');
  });

  it('refuses a partner without a store, or with a store that does not exist', async () => {
    expect(() => parseAccountArgs(['--role', 'partner', '--phone', '01000000002', '--first', 'A'])).toThrow('--store is required for a partner');
    await expect(createAccount(url(), parseAccountArgs(['--role', 'partner', '--phone', '01000000002', '--first', 'A', '--store', '99']))).rejects.toThrow(
      'No store has this id',
    );
    expect(await sql('SELECT COUNT(*) AS n FROM users')).toEqual([{ n: 0 }]);
  });

  it('makes a driver with his driver record, who can open the driver app', async () => {
    const { id, password } = await createAccount(url(), parseAccountArgs(['--role', 'driver', '--phone', '01000000003', '--first', 'Driver']));

    expect(await sql('SELECT user_id AS userId FROM drivers')).toEqual([{ userId: id }]);
    const { accessToken } = (await http().post('/v1/auth/login').send({ phone: '01000000003', password }).expect(201)).body;
    await http().get('/v1/driver/shift').set('Authorization', `Bearer ${accessToken}`).expect(200);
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
    expect(() => parseAccountArgs(['--phone', '01000000007', '--first', 'A'])).toThrow('--role must be admin, partner, driver or customer');
    expect(() => parseAccountArgs(['--role', 'owner', '--phone', '01000000007', '--first', 'A'])).toThrow('--role must be admin, partner, driver or customer');
    expect(() => parseAccountArgs(['--role', 'admin', '--phone', '0123', '--first', 'A'])).toThrow('--phone must be an Egyptian mobile');
    expect(() => parseAccountArgs(['--role', 'admin', '--phone', '01000000007'])).toThrow('--first is required');
    expect(() => parseAccountArgs(['--role', 'customer', '--phone', '01000000007', '--first', 'A'])).toThrow('--email is required for a customer');
    expect(() => parseAccountArgs(['--role', 'customer', '--phone', '01000000007', '--first', 'A', '--email', 'nope'])).toThrow(
      '--email is not a valid email',
    );
  });
});
