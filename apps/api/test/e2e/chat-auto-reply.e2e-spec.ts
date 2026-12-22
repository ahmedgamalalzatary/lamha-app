import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { createTestApp, pushOutbox } from '../utils/app.js';
import { insertUser, resetDb, setPermissions, sql } from '../utils/db.js';

const PASSWORD = 'secret123';
type Auth = { Authorization: string };
type Message = { from: string; text: string; auto: boolean };

const CUSTOMER_TEXT = 'مرحبًا بكم، تم استلام طلبكم وسنوافيكم بالرد في أقرب وقت.';
const DRIVER_TEXT = 'أهلاً يا كابتن، وصلتنا رسالتك وهنرد عليك حالاً.';

describe('the support chat automatic reply (e2e, owner 2026-12-22)', () => {
  let app: INestApplication<App>;
  const http = () => request(app.getHttpServer());
  let admin: Auth;
  let customer: Auth;
  let driver: Auth;
  let adminId: number;

  const signIn = async (phone: string) => ({
    Authorization: `Bearer ${(await http().post('/v1/auth/login').send({ phone, password: PASSWORD }).expect(201)).body.accessToken}`,
  });
  const write = (text: string, as = customer) => http().post('/v1/me/support/chat/messages').set(as).send({ text });
  const mine = async (as = customer) => (await http().get('/v1/me/support/chat').set(as).expect(200)).body;
  const texts = async (as = customer) => ((await mine(as)).messages as Message[]).map((m) => [m.from, m.text, m.auto]);
  const inbox = async (party = 'customer') => (await http().get(`/v1/admin/support/chats?party=${party}`).set(admin).expect(200)).body;
  const save = (body: object, as = admin) => http().put('/v1/admin/support/auto-replies').set(as).send(body);
  const both = (customerSide: object, driverSide: object) => ({ customer: customerSide, driver: driverSide });

  beforeAll(async () => {
    app = await createTestApp();
  });
  beforeEach(async () => {
    await resetDb();
    pushOutbox.length = 0;
    adminId = await insertUser('admin', '01000000001', PASSWORD);
    await insertUser('customer', '01554459196', PASSWORD);
    await insertUser('driver', '01000000003', PASSWORD);
    admin = await signIn('01000000001');
    customer = await signIn('01554459196');
    driver = await signIn('01000000003');
  });
  afterAll(async () => {
    await app.close();
  });

  it('starts off for both sides, and the admin saves a text and a switch per side', async () => {
    expect((await http().get('/v1/admin/support/auto-replies').set(admin).expect(200)).body).toEqual(both({ enabled: false, text: '' }, { enabled: false, text: '' }));

    const body = both({ enabled: true, text: ` ${CUSTOMER_TEXT} ` }, { enabled: false, text: DRIVER_TEXT });
    expect((await save(body).expect(200)).body).toEqual(both({ enabled: true, text: CUSTOMER_TEXT }, { enabled: false, text: DRIVER_TEXT }));
    expect((await http().get('/v1/admin/support/auto-replies').set(admin).expect(200)).body).toEqual(both({ enabled: true, text: CUSTOMER_TEXT }, { enabled: false, text: DRIVER_TEXT }));

    const [log] = await sql<{ action: string }[]>('SELECT action FROM audit_log');
    expect(log?.action).toBe('settings.chat_auto_reply');
  });

  it('refuses a switched-on side with no text, a text too long, and an admin without the key', async () => {
    await save(both({ enabled: true, text: '  ' }, { enabled: false, text: '' })).expect(400);
    await save(both({ enabled: false, text: 'x'.repeat(1001) }, { enabled: false, text: '' })).expect(400);
    await save({ customer: { enabled: true, text: CUSTOMER_TEXT } }).expect(400);

    await setPermissions(adminId, ['chats.customers.read']);
    await http().get('/v1/admin/support/auto-replies').set(admin).expect(403);
    await setPermissions(adminId, ['chat_auto_reply.read']);
    await http().get('/v1/admin/support/auto-replies').set(admin).expect(200);
    await save(both({ enabled: false, text: '' }, { enabled: false, text: '' })).expect(403);
  });

  it("answers a person's first message once, without counting as the team's answer", async () => {
    await save(both({ enabled: true, text: CUSTOMER_TEXT }, { enabled: true, text: DRIVER_TEXT })).expect(200);
    await http().post('/v1/me/push-tokens').set(customer).send({ token: 'ExponentPushToken[customer]' }).expect(204);

    await write('الاوردر لسه ما وصلش').expect(201);
    expect(await texts()).toEqual([
      ['admin', CUSTOMER_TEXT, true],
      ['customer', 'الاوردر لسه ما وصلش', false],
    ]);
    // Read where it was written: no badge, no push.
    expect((await mine()).unread).toBe(0);

    await write('حضرتك متابع').expect(201);
    expect((await texts()).map(([, , auto]) => auto)).toEqual([false, true, false]);

    // Still waiting on the team: unread, and the inbox shows the person's last words.
    const [row] = await inbox();
    expect(row).toMatchObject({ unread: 2, last: { from: 'customer', text: 'حضرتك متابع' } });
    await new Promise((r) => setTimeout(r, 200));
    expect(pushOutbox.filter((m) => m.to === 'ExponentPushToken[customer]')).toHaveLength(0);
  });

  it('answers again on the first message after the team closes the chat', async () => {
    await save(both({ enabled: true, text: CUSTOMER_TEXT }, { enabled: false, text: '' })).expect(200);
    await write('السلام عليكم').expect(201);
    const id = (await inbox())[0].id;
    await http().patch(`/v1/admin/support/chats/${id}`).set(admin).send({ status: 'closed' }).expect(200);

    await write('محتاج مساعدة تاني').expect(201);
    await write('لو سمحت').expect(201);
    expect((await texts()).map(([from, , auto]) => `${from}${auto ? '*' : ''}`)).toEqual(['customer', 'admin*', 'customer', 'admin*', 'customer']);
  });

  it("a driver gets the drivers' text; a side switched off gets none", async () => {
    await save(both({ enabled: false, text: CUSTOMER_TEXT }, { enabled: true, text: DRIVER_TEXT })).expect(200);

    await write('محتاج أكلم حد', driver).expect(201);
    expect(await texts(driver)).toEqual([
      ['admin', DRIVER_TEXT, true],
      ['customer', 'محتاج أكلم حد', false],
    ]);

    await write('السلام عليكم').expect(201);
    expect(await texts()).toEqual([['customer', 'السلام عليكم', false]]);
  });

  it("the team's own messages are never automatic, and the admin sees which one was", async () => {
    await save(both({ enabled: true, text: CUSTOMER_TEXT }, { enabled: false, text: '' })).expect(200);
    await write('السلام عليكم').expect(201);
    const id = (await inbox())[0].id;
    await http().post(`/v1/admin/support/chats/${id}/messages`).set(admin).send({ text: 'أهلاً بحضرتك' }).expect(201);

    const thread = (await http().get(`/v1/admin/support/chats/${id}`).set(admin).expect(200)).body;
    expect((thread.messages as Message[]).map((m) => [m.from, m.auto])).toEqual([
      ['admin', false],
      ['admin', true],
      ['customer', false],
    ]);
  });
});
