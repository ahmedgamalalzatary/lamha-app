import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import type { INestApplication } from '@nestjs/common';
import { PATH_METADATA, METHOD_METADATA } from '@nestjs/common/constants.js';
import { ModulesContainer } from '@nestjs/core';
import { isPermissionKey, PERMISSION_KEYS } from '@tawsela/shared';
import type { ResultSetHeader } from 'mysql2/promise';
import { io, type Socket } from 'socket.io-client';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { PERMISSION_KEY } from '../../src/common/decorators/permission.decorator.js';
import { createTestApp } from '../utils/app.js';
import { insertStore } from '../utils/catalog.js';
import { insertUser, resetDb, setPermissions, sql } from '../utils/db.js';

const PASSWORD = 'secret123';
type Auth = { Authorization: string };

describe('staff permissions (e2e, A1 / item 19)', () => {
  let app: INestApplication<App>;
  const http = () => request(app.getHttpServer());
  let url: string;
  const sockets: Socket[] = [];
  let ownerId: number;
  let staffId: number;
  let owner: Auth;
  let staff: Auth;

  const signIn = async (phone: string) => ({
    Authorization: `Bearer ${(await http().post('/v1/auth/login').send({ phone, password: PASSWORD }).expect(201)).body.accessToken}`,
  });

  async function connect(auth: Auth): Promise<Socket> {
    const socket = io(url, { transports: ['websocket'], reconnection: false, auth: { token: auth.Authorization.slice(7) } });
    sockets.push(socket);
    await new Promise<void>((resolve, reject) => {
      socket.once('ready', () => resolve());
      socket.once('disconnect', () => reject(new Error('refused')));
      socket.once('connect_error', reject);
    });
    return socket;
  }

  beforeAll(async () => {
    app = await createTestApp();
    await app.listen(0, '127.0.0.1');
    url = `http://127.0.0.1:${((app.getHttpServer() as unknown as Server).address() as AddressInfo).port}`;
  });
  afterEach(() => {
    for (const s of sockets.splice(0)) s.disconnect();
  });
  beforeEach(async () => {
    await resetDb();
    ownerId = await insertUser('admin', '01000000001', PASSWORD);
    await sql('UPDATE users SET is_owner = true WHERE id = ?', [ownerId]);
    await setPermissions(ownerId, []);
    staffId = await insertUser('admin', '01000000002', PASSWORD);
    await setPermissions(staffId, []);
    owner = await signIn('01000000001');
    staff = await signIn('01000000002');
  });
  afterAll(async () => {
    await app.close();
  });

  describe('the route catalog', () => {
    it('every /admin route names known keys (or is open to any staff on purpose)', () => {
      const missing: string[] = [];
      const unknown: string[] = [];
      let adminRoutes = 0;
      for (const mod of app.get(ModulesContainer).values()) {
        for (const wrapper of mod.controllers.values()) {
          const type = wrapper.metatype as (new (...args: never[]) => unknown) | null;
          if (!type) continue;
          const base = String(Reflect.getMetadata(PATH_METADATA, type) ?? '');
          const proto = type.prototype as object;
          for (const name of Object.getOwnPropertyNames(proto)) {
            const handler: unknown = Object.getOwnPropertyDescriptor(proto, name)?.value;
            if (name === 'constructor' || typeof handler !== 'function' || Reflect.getMetadata(METHOD_METADATA, handler) === undefined) continue;
            const route = `${type.name}.${name} (${base}/${String(Reflect.getMetadata(PATH_METADATA, handler) ?? '')})`;
            const keys = (Reflect.getMetadata(PERMISSION_KEY, handler) ?? Reflect.getMetadata(PERMISSION_KEY, type)) as string[] | undefined;
            if (base.startsWith('admin')) adminRoutes += 1;
            if (base.startsWith('admin') && !keys) missing.push(route);
            for (const key of keys ?? []) if (!isPermissionKey(key)) unknown.push(`${route}: ${key}`);
          }
        }
      }
      expect(adminRoutes).toBeGreaterThan(140);
      expect(missing).toEqual([]);
      expect(unknown).toEqual([]);
    });
  });

  describe('/me', () => {
    it('the owner has every key and is marked; a staff account has its own keys', async () => {
      await setPermissions(staffId, ['orders.read']);
      const mine = (await http().get('/v1/me').set(owner).expect(200)).body;
      expect(mine).toMatchObject({ isOwner: true });
      expect([...mine.permissions].sort()).toEqual([...PERMISSION_KEYS].sort());
      expect((await http().get('/v1/me').set(staff).expect(200)).body).toMatchObject({ isOwner: false, permissions: ['orders.read'] });
    });

    it('drops keys the catalog no longer has', async () => {
      await setPermissions(staffId, ['orders.read', 'gone.read']);
      expect((await http().get('/v1/me').set(staff).expect(200)).body.permissions).toEqual(['orders.read']);
    });

    it('says nothing about permissions to a customer', async () => {
      await insertUser('customer', '01554459196', PASSWORD);
      const body = (await http().get('/v1/me').set(await signIn('01554459196')).expect(200)).body;
      expect(body).not.toHaveProperty('permissions');
      expect(body).not.toHaveProperty('isOwner');
    });
  });

  describe('the guard', () => {
    it('refuses a staff account without the key, lets it in with it', async () => {
      const res = await http().get('/v1/admin/orders').set(staff).expect(403);
      expect(res.body.code).toBe('NO_PERMISSION');
      await setPermissions(staffId, ['orders.read']);
      await http().get('/v1/admin/orders').set(staff).expect(200);
      expect((await http().post('/v1/admin/orders/1/cancel').set(staff).send({ reason: 'x' }).expect(403)).body.code).toBe('NO_PERMISSION');
    });

    it('lets the owner in with no keys stored', async () => {
      await http().get('/v1/admin/orders').set(owner).expect(200);
      await http().get('/v1/admin/admins').set(owner).expect(200);
    });

    it('a list several pages read opens with any of their keys, and no other', async () => {
      await setPermissions(staffId, ['products.read']);
      await http().get('/v1/admin/stores').set(staff).expect(200);
      await http().get('/v1/admin/zones').set(staff).expect(403);
    });

    it('a change works at once and signs nobody out', async () => {
      await http().get('/v1/admin/audit').set(staff).expect(403);
      await setPermissions(staffId, ['audit.read']);
      await http().get('/v1/admin/audit').set(staff).expect(200);
      await setPermissions(staffId, []);
      await http().get('/v1/admin/audit').set(staff).expect(403);
      await http().get('/v1/me').set(staff).expect(200);
    });

    it('a store\'s app percent and payment option need نسب التطبيق (stores.commissions), also in the store form', async () => {
      await setPermissions(staffId, ['stores.read', 'stores.update']);
      const id = await insertStore({ name: 'كشري التحرير' });
      await sql("UPDATE stores SET app_percent = 10, payout_option = 'app_share' WHERE id = ?", [id]);
      const patch = (body: object, as = staff) => http().patch(`/v1/admin/stores/${id}`).set(as).send(body);
      expect((await patch({ appPercent: 5 }).expect(403)).body.code).toBe('NO_PERMISSION');
      expect((await patch({ appPercent: null }).expect(403)).body.code).toBe('NO_PERMISSION');
      expect((await patch({ payoutOption: null }).expect(403)).body.code).toBe('NO_PERMISSION');
      // The form sends every field back: unchanged ones pass, as does any other change.
      await patch({ name: 'كشري التحرير 2', appPercent: 10, payoutOption: 'app_share' }).expect(200);
      await patch({ appPercent: 5 }, owner).expect(200);
      await setPermissions(staffId, ['stores.read', 'stores.update', 'stores.commissions']);
      await patch({ appPercent: 7 }).expect(200);
    });

    it('image upload is open to any staff account', async () => {
      await http().post('/v1/admin/uploads').set(staff).expect(400);
    });

    it('a send job is readable only with its own page\'s key; another type and an unknown one are not shown', async () => {
      const job = async (type: string) =>
        (await sql<ResultSetHeader>("INSERT INTO jobs (type, status, ref_type, ref_id, payload, total_chunks, total_items, run_after) VALUES (?, 'queued', ?, 1, '{}', 1, 1, NOW(3))", [type, type === 'outreach' ? 'outreach_send' : 'campaign'])).insertId;
      const campaign = await job('campaign');
      const outreach = await job('outreach');
      const mystery = await job('mystery');

      expect((await http().get(`/v1/admin/jobs/${campaign}`).set(owner).expect(200)).body).toMatchObject({ id: campaign, type: 'campaign', status: 'queued', total: 1, done: 0, error: null });
      await http().get(`/v1/admin/jobs/${campaign}`).set(staff).expect(403);

      await setPermissions(staffId, ['campaigns.read']);
      await http().get(`/v1/admin/jobs/${campaign}`).set(staff).expect(200);
      await http().get(`/v1/admin/jobs/${outreach}`).set(staff).expect(403);
      await http().get(`/v1/admin/jobs/${mystery}`).set(staff).expect(404);

      await setPermissions(staffId, ['outreach.send']);
      await http().get(`/v1/admin/jobs/${outreach}`).set(staff).expect(200);
      await http().get(`/v1/admin/jobs/${campaign}`).set(staff).expect(403);
      await http().get('/v1/admin/jobs/999999').set(owner).expect(404);
    });
  });

  describe('الصلاحيات (GET/PUT /admin/admins/:id/permissions)', () => {
    const put = (as: Auth, id: number, keys: string[]) => http().put(`/v1/admin/admins/${id}/permissions`).set(as).send({ keys });

    it('the owner reads and sets a staff account keys, with what they need and without unknown keys', async () => {
      const res = await put(owner, staffId, ['orders.cancel', 'nope.read']).expect(200);
      expect(res.body).toEqual({ keys: ['orders.cancel', 'orders.read'] });
      expect((await http().get(`/v1/admin/admins/${staffId}/permissions`).set(owner).expect(200)).body).toEqual({ keys: ['orders.cancel', 'orders.read'] });
      await http().get('/v1/admin/orders').set(staff).expect(200);
      const audit = await sql<{ action: string }[]>('SELECT action FROM audit_log');
      expect(audit.map((a) => a.action)).toContain('admin.permissions');
    });

    it('needs staff.permissions', async () => {
      const other = await insertUser('admin', '01000000003', PASSWORD);
      await setPermissions(staffId, ['staff.read']);
      expect((await put(staff, other, ['orders.read']).expect(403)).body.code).toBe('NO_PERMISSION');
      await setPermissions(staffId, ['staff.permissions']);
      await put(staff, other, ['orders.read']).expect(200);
    });

    it('nobody changes the owner, and nobody takes away their own staff.permissions', async () => {
      await setPermissions(staffId, ['staff.permissions', 'staff.read']);
      expect((await put(staff, ownerId, []).expect(403)).body.code).toBe('OWNER_ACCOUNT');
      expect((await put(staff, staffId, ['staff.read']).expect(400)).body.code).toBe('OWN_ACCOUNT');
      await put(staff, staffId, ['staff.permissions', 'orders.read']).expect(200);
    });

    it('only for admin accounts', async () => {
      const partner = await insertUser('partner', '01000000004', PASSWORD);
      expect((await put(owner, partner, []).expect(404)).body.code).toBe('ACCOUNT_NOT_FOUND');
    });
  });

  describe('the owner account', () => {
    it('is marked in حسابات الإدارة, and nobody resets or disables it', async () => {
      await setPermissions(staffId, ['staff.manage']);
      const list = (await http().get('/v1/admin/admins').set(owner).expect(200)).body;
      expect(list.find((a: { id: number }) => a.id === ownerId)).toMatchObject({ owner: true });
      expect(list.find((a: { id: number }) => a.id === staffId)).toMatchObject({ owner: false });
      expect((await http().post(`/v1/admin/admins/${ownerId}/password`).set(staff).expect(403)).body.code).toBe('OWNER_ACCOUNT');
      expect((await http().patch(`/v1/admin/admins/${ownerId}`).set(staff).send({ disabled: true }).expect(403)).body.code).toBe('OWNER_ACCOUNT');
    });

    it('staff.manage cannot reset or disable an account holding a key it lacks (no taking over a bigger account)', async () => {
      await setPermissions(staffId, ['staff.manage', 'staff.read']);
      const biggerId = await insertUser('admin', '01000000006', PASSWORD);
      await setPermissions(biggerId, ['staff.permissions']);
      const smallerId = await insertUser('admin', '01000000007', PASSWORD);
      await setPermissions(smallerId, ['staff.read']);
      expect((await http().post(`/v1/admin/admins/${biggerId}/password`).set(staff).expect(403)).body.code).toBe('NO_PERMISSION');
      expect((await http().patch(`/v1/admin/admins/${biggerId}`).set(staff).send({ disabled: true }).expect(403)).body.code).toBe('NO_PERMISSION');
      // An account whose keys it holds itself, yes; and the owner may do it to anyone but itself.
      await http().post(`/v1/admin/admins/${smallerId}/password`).set(staff).expect(201);
      await http().post(`/v1/admin/admins/${biggerId}/password`).set(owner).expect(201);
    });

    it('a new admin account starts with no keys', async () => {
      const created = (await http().post('/v1/admin/admins').set(owner).send({ firstName: 'منى', phone: '01554459196' }).expect(201)).body;
      expect(created.account.owner).toBe(false);
      expect((await http().get(`/v1/admin/admins/${created.account.id}/permissions`).set(owner).expect(200)).body).toEqual({ keys: [] });
    });
  });

  describe('live events', () => {
    it('an admin hears the support inbox only with chats.customers.read', async () => {
      await setPermissions(staffId, ['orders.read']);
      await insertUser('customer', '01554459196', PASSWORD);
      const customer = await signIn('01554459196');
      const ownerLive = await connect(owner);
      const staffLive = await connect(staff);
      let staffHeard = false;
      staffLive.on('support:chat', () => (staffHeard = true));
      const ownerHears = new Promise((resolve) => ownerLive.once('support:chat', resolve));
      await http().post('/v1/me/support/chat/messages').set(customer).send({ text: 'السلام عليكم' }).expect(201);
      await ownerHears;
      await new Promise((r) => setTimeout(r, 200));
      expect(staffHeard).toBe(false);
    });

    it('only admins with chats.customers.read are pushed about a new support message', async () => {
      await setPermissions(staffId, ['orders.read']);
      const { pushOutbox } = await import('../utils/app.js');
      pushOutbox.length = 0;
      await http().post('/v1/me/push-tokens').set(owner).send({ token: 'ExponentPushToken[owner]' }).expect(204);
      await http().post('/v1/me/push-tokens').set(staff).send({ token: 'ExponentPushToken[staff]' }).expect(204);
      await insertUser('customer', '01554459196', PASSWORD);
      await http().post('/v1/me/support/chat/messages').set(await signIn('01554459196')).send({ text: 'السلام عليكم' }).expect(201);
      await expect.poll(() => pushOutbox.filter((m) => m.to === 'ExponentPushToken[owner]')).toHaveLength(1);
      expect(pushOutbox.filter((m) => m.to === 'ExponentPushToken[staff]')).toHaveLength(0);
    });
  });
});
