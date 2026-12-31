import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { createTestApp } from '../utils/app.js';
import { insertUser, resetDb, sql } from '../utils/db.js';

const PASSWORD = 'secret123';

describe('an admin bans a customer (e2e; owner, 2026-12-31)', () => {
  let app: INestApplication<App>;
  const http = () => request(app.getHttpServer());
  let customerId: number;
  let staffId: number;
  let admin: { Authorization: string };

  const login = (phone: string) => http().post('/v1/auth/login').send({ phone, password: PASSWORD });
  const signIn = async (phone: string) => ({ Authorization: `Bearer ${(await login(phone).expect(201)).body.accessToken}` });
  const ban = (disabled: unknown, id = customerId, as = admin) => http().patch(`/v1/admin/customers/${id}`).set(as).send({ disabled });

  beforeAll(async () => {
    app = await createTestApp();
  });
  beforeEach(async () => {
    await resetDb();
    await insertUser('admin', '01000000001', PASSWORD);
    staffId = await insertUser('admin', '01000000005', PASSWORD);
    customerId = await insertUser('customer', '01554459196', PASSWORD, 'mona@example.com');
    await sql("UPDATE users SET first_name = 'منى', last_name = 'علي', wallet_balance = 40 WHERE id = ?", [customerId]);
    admin = await signIn('01000000001');
  });
  afterAll(async () => {
    await app.close();
  });

  it('signs them out at once, keeps them out until allowed again, and keeps their wallet', async () => {
    const { accessToken, refreshToken } = (await login('01554459196').expect(201)).body;
    const old = { Authorization: `Bearer ${accessToken}` };
    await http().get('/v1/me').set(old).expect(200);

    expect((await ban(true).expect(200)).body).toMatchObject({ id: customerId, name: 'منى علي', walletBalance: 40, disabled: true });
    await http().get('/v1/me').set(old).expect(401);
    await http().post('/v1/auth/refresh').send({ refreshToken }).expect(401);
    expect((await login('01554459196').expect(403)).body).toMatchObject({ code: 'ACCOUNT_DISABLED' });
    expect((await http().get('/v1/admin/customers').set(admin).expect(200)).body).toMatchObject([{ id: customerId, disabled: true }]);

    expect((await ban(false).expect(200)).body).toMatchObject({ disabled: false, walletBalance: 40 });
    await login('01554459196').expect(201);
    // The sign-in from before the ban stays ended.
    await http().get('/v1/me').set(old).expect(401);
    expect(await sql('SELECT action, target_id FROM audit_log ORDER BY id')).toEqual([
      { action: 'customer.disable', target_id: customerId },
      { action: 'customer.enable', target_id: customerId },
    ]);
  });

  it('needs its own permission, and touches customers only', async () => {
    const staff = await signIn('01000000005');
    await sql("DELETE FROM admin_permissions WHERE user_id = ?", [staffId]);
    await sql("UPDATE users SET is_owner = 0 WHERE id = ?", [staffId]);
    await sql("INSERT INTO admin_permissions (user_id, `key`) VALUES (?, 'customers.read')", [staffId]);
    expect((await ban(true, customerId, staff).expect(403)).body).toMatchObject({ code: 'NO_PERMISSION' });
    await sql("INSERT INTO admin_permissions (user_id, `key`) VALUES (?, 'customers.disable')", [staffId]);
    await ban(true, customerId, staff).expect(200);

    const driver = await insertUser('driver', '01000000003', PASSWORD);
    await ban(true, driver).expect(404);
    await ban(true, 999_999).expect(404);
    await ban('yes').expect(400);
    await login('01000000003').expect(201);
  });
});
