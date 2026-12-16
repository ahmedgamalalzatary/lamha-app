import { stat } from 'node:fs/promises';
import path from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { type DriverAccount, type DriverDocument, UPLOADS_DIR } from '@tawsela/shared';
import sharp from 'sharp';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { createTestApp } from '../utils/app.js';
import { insertUser, resetDb, setPermissions, sql } from '../utils/db.js';

const PASSWORD = 'secret123';
type Auth = { Authorization: string };

/** Item 14: four private photos per delivery man, for the records; admins only, never a public path. */
describe('driver documents (e2e, item 14)', () => {
  let app: INestApplication<App>;
  const http = () => request(app.getHttpServer());
  let admin: Auth;
  let driver: number;
  let png: Buffer;
  const signIn = async (phone: string) => ({
    Authorization: `Bearer ${(await http().post('/v1/auth/login').send({ phone, password: PASSWORD }).expect(201)).body.accessToken}`,
  });
  const put = (kind: string, as = admin, id = driver) => http().put(`/v1/admin/drivers/${id}/documents/${kind}`).set(as).attach('image', png, { filename: 'id.png', contentType: 'image/png' });
  const list = async (as = admin): Promise<DriverDocument[]> => (await http().get(`/v1/admin/drivers/${driver}/documents`).set(as).expect(200)).body;
  const stored = async (kind: string) => (await sql<{ path: string }[]>('SELECT path FROM driver_documents WHERE driver_id = ? AND kind = ?', [driver, kind]))[0]?.path;
  const onDisk = (p: string) => stat(path.resolve(UPLOADS_DIR, p.slice('/uploads/'.length))).then(() => true, () => false);
  const account = async (): Promise<DriverAccount> => ((await http().get('/v1/admin/drivers').set(admin).expect(200)).body as DriverAccount[]).find((d) => d.id === driver)!;

  beforeAll(async () => {
    app = await createTestApp();
    png = await sharp({ create: { width: 20, height: 12, channels: 3, background: '#36c' } }).png().toBuffer();
  });
  beforeEach(async () => {
    await resetDb();
    await insertUser('admin', '01000000001', PASSWORD);
    admin = await signIn('01000000001');
    driver = await insertUser('driver', '01011111111', PASSWORD);
    await sql('INSERT INTO drivers (user_id) VALUES (?)', [driver]);
  });
  afterAll(async () => {
    await app.close();
  });

  it('uploads each kind as a private photo, shown only as a signed link; the list counts the missing ones', async () => {
    expect((await account()).documentsMissing).toBe(4);
    const saved: DriverDocument = (await put('id_front').expect(200)).body;
    expect(saved).toMatchObject({ kind: 'id_front', uploadedBy: expect.stringContaining('Test'), url: expect.stringMatching(/^\/v1\/files\/requests\/[\w-]+\.jpg\?exp=\d+&sig=[0-9a-f]{64}$/) });
    const file = await stored('id_front');
    expect(file).toMatch(/^\/uploads\/requests\/[\w-]+\.jpg$/);
    expect(await onDisk(file!)).toBe(true);

    await put('licence_back').expect(200);
    expect((await list()).map((d) => d.kind)).toEqual(['id_front', 'licence_back']);
    expect((await account()).documentsMissing).toBe(2);

    // The link opens the photo; its public path never does.
    await http().get(saved.url).expect(200);
    await http().get(file!).expect(404);
    const log = (await http().get('/v1/admin/audit').set(admin).expect(200)).body.entries;
    expect(log[0]).toMatchObject({ action: 'driver.document.upload', target: { type: 'account', id: driver }, details: { kind: 'licence_back' } });
  });

  it('replaces a kind (the old file goes) and deletes one', async () => {
    await put('id_back').expect(200);
    const first = (await stored('id_back'))!;
    await put('id_back').expect(200);
    const second = (await stored('id_back'))!;
    expect(second).not.toBe(first);
    expect(await onDisk(first)).toBe(false);

    await http().delete(`/v1/admin/drivers/${driver}/documents/id_back`).set(admin).expect(204);
    expect(await list()).toEqual([]);
    expect(await onDisk(second)).toBe(false);
    await http().delete(`/v1/admin/drivers/${driver}/documents/id_back`).set(admin).expect(404);
  });

  it('refuses a kind that is not one of the four, a file that is not an image, and someone who is not a delivery man', async () => {
    await put('passport').expect(400);
    await http().put(`/v1/admin/drivers/${driver}/documents/id_front`).set(admin).attach('image', Buffer.from('nope'), { filename: 'x.png', contentType: 'image/png' }).expect(400);
    const customer = await insertUser('customer', '01022222222', PASSWORD);
    await put('id_front', admin, customer).expect(404);
  });

  it('needs drivers.documents.read to see them and .manage to change them', async () => {
    await put('id_front').expect(200);
    const staff = await insertUser('admin', '01000000002', PASSWORD);
    await setPermissions(staff, ['drivers.read']);
    const as = await signIn('01000000002');
    await http().get(`/v1/admin/drivers/${driver}/documents`).set(as).expect(403);
    await setPermissions(staff, ['drivers.read', 'drivers.documents.read']);
    expect(await list(as)).toHaveLength(1);
    await put('id_back', as).expect(403);
    await http().delete(`/v1/admin/drivers/${driver}/documents/id_front`).set(as).expect(403);
  });

  it('are deleted with the driver account, files and all', async () => {
    await put('id_front').expect(200);
    const file = (await stored('id_front'))!;
    await http().delete(`/v1/admin/drivers/${driver}`).set(admin).expect(204);
    expect(await sql('SELECT * FROM driver_documents WHERE driver_id = ?', [driver])).toEqual([]);
    expect(await onDisk(file)).toBe(false);
  });
});
