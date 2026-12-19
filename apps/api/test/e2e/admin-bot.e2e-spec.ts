import type { INestApplication } from '@nestjs/common';
import { BOT, cairoDay } from '@tawsela/shared';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import type { AiCompletion } from '../../src/modules/bot/ai-provider.js';
import { botModel, createTestApp } from '../utils/app.js';
import { insertUser, resetDb, setPermissions, sql } from '../utils/db.js';

const PASSWORD = 'secret123';
const answer = (reply: string): AiCompletion => ({
  content: null,
  toolCalls: [{ id: `call_${reply}`, type: 'function', function: { name: 'answer', arguments: JSON.stringify({ reply }) } }],
  finishReason: 'tool_calls',
});

type Auth = { Authorization: string };

describe('مساعد وصّل in the dashboard: /v1/admin/bot/settings (e2e, E2)', () => {
  let app: INestApplication<App>;
  let admin: Auth;
  let adminId: number;
  let reader: Auth;
  let nobody: Auth;
  let customer: Auth;
  let customerId: number;
  let other: number;

  const http = () => request(app.getHttpServer());
  const login = async (phone: string) => ({
    Authorization: `Bearer ${(await http().post('/v1/auth/login').send({ phone, password: PASSWORD }).expect(201)).body.accessToken}`,
  });
  const ask = (text: string) => http().post('/v1/me/bot').set(customer).send({ messages: [{ role: 'user', text }] });
  const settings = async (who: Auth = admin) => (await http().get('/v1/admin/bot/settings').set(who).expect(200)).body;

  beforeAll(async () => {
    await resetDb();
    app = await createTestApp();
    adminId = await insertUser('admin', '01000000001', PASSWORD);
    await setPermissions(await insertUser('admin', '01000000002', PASSWORD), ['bot.read']);
    await setPermissions(await insertUser('admin', '01000000003', PASSWORD), ['orders.read']);
    customerId = await insertUser('customer', '01554459196', PASSWORD);
    other = await insertUser('customer', '01554459197', PASSWORD);
    admin = await login('01000000001');
    reader = await login('01000000002');
    nobody = await login('01000000003');
    customer = await login('01554459196');
  });
  beforeEach(async () => {
    botModel.reset();
    await sql('DELETE FROM bot_usage');
    await sql('DELETE FROM audit_log');
    await sql('INSERT INTO bot_settings (id, enabled, daily_limit) VALUES (1, true, ?) ON DUPLICATE KEY UPDATE enabled = true, daily_limit = ?', [BOT.dailyLimit, BOT.dailyLimit]);
  });
  afterAll(async () => {
    await app.close();
  });

  it('shows the switch, the daily limit, whether the AI is set up and nothing used yet', async () => {
    expect(await settings()).toEqual({ enabled: true, dailyLimit: 50, ready: true, today: { questions: 0, customers: 0 } });
    botModel.on = false;
    expect((await settings()).ready).toBe(false);
  });

  it("counts today's questions and the customers who asked, by Cairo day", async () => {
    const today = cairoDay(new Date());
    await sql("INSERT INTO bot_usage (user_id, day, count) VALUES (?, ?, 7), (?, ?, 3), (?, '2020-01-01', 40)", [customerId, today, other, today, customerId]);
    expect((await settings()).today).toEqual({ questions: 10, customers: 2 });
  });

  it('a customer whose only question failed is not counted', async () => {
    await sql('INSERT INTO bot_usage (user_id, day, count) VALUES (?, ?, 0)', [customerId, cairoDay(new Date())]);
    expect((await settings()).today).toEqual({ questions: 0, customers: 0 });
  });

  it('needs bot.read to see it and bot.settings to change it; customers never', async () => {
    await settings(reader);
    await http().get('/v1/admin/bot/settings').set(nobody).expect(403);
    await http().get('/v1/admin/bot/settings').set(customer).expect(403);
    await http().patch('/v1/admin/bot/settings').set(reader).send({ enabled: false }).expect(403);
    expect((await settings()).enabled).toBe(true);
  });

  it('takes a whole daily limit from 1 to 500 and a true/false switch', async () => {
    for (const body of [{ dailyLimit: 0 }, { dailyLimit: 501 }, { dailyLimit: 2.5 }, { dailyLimit: '20' }, { enabled: 'no' }]) {
      await http().patch('/v1/admin/bot/settings').set(admin).send(body).expect(400);
    }
    expect(await sql('SELECT enabled, daily_limit FROM bot_settings')).toEqual([{ enabled: 1, daily_limit: 50 }]);
  });

  it('turning it off stops the customers at once, and is in the change log', async () => {
    const res = await http().patch('/v1/admin/bot/settings').set(admin).send({ enabled: false }).expect(200);
    expect(res.body).toEqual({ enabled: false, dailyLimit: 50, ready: true, today: { questions: 0, customers: 0 } });
    expect((await ask('عايز بيتزا').expect(503)).body.code).toBe('BOT_OFF');

    const [entry] = await sql<{ action: string; actor_id: number; target_type: string; details: unknown }[]>("SELECT action, actor_id, target_type, details FROM audit_log WHERE action = 'settings.bot'");
    expect(entry).toMatchObject({ actor_id: adminId, target_type: 'settings' });
    const details = typeof entry!.details === 'string' ? JSON.parse(entry!.details) : entry!.details;
    expect(details).toEqual({ before: { enabled: true, dailyLimit: 50 }, after: { enabled: false, dailyLimit: 50 } });
  });

  it('a new daily limit counts from the next question', async () => {
    botModel.script.push(answer('واحد'));
    await ask('سؤال 1').expect(201);
    expect((await http().patch('/v1/admin/bot/settings').set(admin).send({ dailyLimit: 1 }).expect(200)).body).toMatchObject({ enabled: true, dailyLimit: 1, today: { questions: 1, customers: 1 } });
    expect((await ask('سؤال 2').expect(429)).body).toMatchObject({ code: 'BOT_DAILY_LIMIT', limit: 1 });
  });
});
