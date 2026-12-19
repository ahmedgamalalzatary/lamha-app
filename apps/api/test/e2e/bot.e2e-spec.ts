import type { INestApplication } from '@nestjs/common';
import { BOT, BOT_STREAM_TYPE } from '@tawsela/shared';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AiProviderError, type AiCompletion, type AiToolCall } from '../../src/modules/bot/ai-provider.js';
import { botModel, createTestApp } from '../utils/app.js';
import { insertCategory, insertProduct, insertStore } from '../utils/catalog.js';
import { insertUser, resetDb, sql } from '../utils/db.js';

const PASSWORD = 'secret123';

let n = 0;
const call = (name: string, args: unknown): AiToolCall => ({ id: `call_${++n}`, type: 'function', function: { name, arguments: JSON.stringify(args) } });
const tools = (...calls: AiToolCall[]): AiCompletion => ({ content: null, toolCalls: calls, finishReason: 'tool_calls' });
const answer = (args: Record<string, unknown>) => tools(call('answer', args));

describe('مساعد وصّل: POST /v1/me/bot (e2e, item 1)', () => {
  let app: INestApplication<App>;
  let customer: { Authorization: string };
  let fayoum: number;
  let pizzaPlace: number;
  let margherita: number;
  let gizaPizza: number;

  const http = () => request(app.getHttpServer());
  const login = async (phone: string) => ({
    Authorization: `Bearer ${(await http().post('/v1/auth/login').send({ phone, password: PASSWORD }).expect(201)).body.accessToken}`,
  });
  const ask = (text: string, extra: Record<string, unknown> = {}) =>
    http().post('/v1/me/bot').set(customer).send({ messages: [{ role: 'user', text }], zoneId: fayoum, ...extra });
  const used = async () => (await sql<{ count: number }[]>('SELECT count FROM bot_usage'))[0]?.count ?? 0;

  beforeAll(async () => {
    await resetDb();
    app = await createTestApp();
    await insertUser('customer', '01554459196', PASSWORD);
    await insertUser('driver', '01554459197', PASSWORD);
    customer = await login('01554459196');

    fayoum = (await sql<{ insertId: number }>("INSERT INTO zones (name, polygon) VALUES ('الفيوم', '[]')")).insertId;
    const giza = (await sql<{ insertId: number }>("INSERT INTO zones (name, polygon) VALUES ('الجيزة', '[]')")).insertId;
    pizzaPlace = await insertStore({ name: 'بيتزا الفيوم' });
    margherita = await insertProduct(pizzaPlace, await insertCategory(pizzaPlace, 'بيتزا'), 'بيتزا مارجريتا', 120);
    gizaPizza = await insertStore({ name: 'بيتزا الجيزة' });
    await insertProduct(gizaPizza, await insertCategory(gizaPizza, 'بيتزا'), 'بيتزا خضار', 100);
    await sql('UPDATE stores SET zone_id = ? WHERE id = ?', [fayoum, pizzaPlace]);
    await sql('UPDATE stores SET zone_id = ? WHERE id = ?', [giza, gizaPizza]);
  });
  beforeEach(async () => {
    botModel.reset();
    await sql('DELETE FROM bot_usage');
    await sql('INSERT INTO bot_settings (id, enabled, daily_limit) VALUES (1, true, ?) ON DUPLICATE KEY UPDATE enabled = true, daily_limit = ?', [BOT.dailyLimit, BOT.dailyLimit]);
  });
  afterAll(async () => {
    await app.close();
  });

  it('is for signed-in customers only', async () => {
    await http().post('/v1/me/bot').send({ messages: [{ role: 'user', text: 'hi' }] }).expect(401);
    await http().post('/v1/me/bot').set(await login('01554459197')).send({ messages: [{ role: 'user', text: 'hi' }] }).expect(403);
  });

  it("refuses a chat that doesn't end with the customer's question", async () => {
    const res = await http()
      .post('/v1/me/bot')
      .set(customer)
      .send({ messages: [{ role: 'user', text: 'hi' }, { role: 'assistant', text: 'أهلاً' }] })
      .expect(400);
    expect(res.body.code).toBe('BOT_MESSAGES');
    expect(botModel.requests).toHaveLength(0);
  });

  it('searches the stores that deliver to the zone and answers with live cards; a made-up id never becomes a card', async () => {
    botModel.script.push(
      tools(call('search', { query: 'بيتزا' })),
      answer({ reply: 'جرب بيتزا مارجريتا من بيتزا الفيوم.', stores: [pizzaPlace, gizaPizza, 999], products: [margherita, 999], followUps: ['فيه عروض؟'] }),
    );

    const res = await ask('عايز بيتزا').expect(201);

    expect(res.body.reply).toBe('جرب بيتزا مارجريتا من بيتزا الفيوم.');
    expect(res.body.stores.map((s: { id: number; name: string }) => s.name)).toEqual(['بيتزا الفيوم']);
    expect(res.body.products.map((p: { id: number; name: string; price: number }) => [p.id, p.name, p.price])).toEqual([[margherita, 'بيتزا مارجريتا', 120]]);
    expect(res.body.followUps).toEqual(['فيه عروض؟']);
    expect(res.body.support).toBe(false);

    // The search ran in the customer's zone only: Giza's pizza never reached the model.
    const toolResult = botModel.requests[1]!.messages.find((m) => m.role === 'tool') as { content: string };
    expect(toolResult.content).toContain('بيتزا الفيوم');
    expect(toolResult.content).not.toContain('بيتزا الجيزة');
    // The instructions name the bot and its rules; the key never travels in the messages.
    const system = botModel.requests[0]!.messages[0] as { role: string; content: string };
    expect(system.role).toBe('system');
    expect(system.content).toContain('مساعد وصّل');
  });

  it("a bot search doesn't count in the trending words", async () => {
    botModel.script.push(tools(call('search', { query: 'بيتزا' })), answer({ reply: 'تمام' }));
    await ask('عايز بيتزا').expect(201);
    expect(await sql<unknown[]>('SELECT * FROM search_logs')).toEqual([]);
  });

  it('streams the steps as lines, then the answer, when the app asks for a stream', async () => {
    botModel.script.push(tools(call('search', { query: 'بيتزا' })), answer({ reply: 'جرب بيتزا الفيوم.', stores: [pizzaPlace] }));

    const res = await ask('عايز بيتزا').set('Accept', BOT_STREAM_TYPE).buffer(true).parse((r, done) => {
      let text = '';
      r.on('data', (chunk: Buffer) => (text += chunk.toString()));
      r.on('end', () => done(null, text));
    });

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain(BOT_STREAM_TYPE);
    const lines = (res.body as string).trim().split('\n').map((l) => JSON.parse(l));
    expect(lines[0]).toEqual({ type: 'progress', step: 'search', query: 'بيتزا' });
    expect(lines.at(-1)).toMatchObject({ type: 'answer', reply: 'جرب بيتزا الفيوم.', stores: [{ id: pizzaPlace }] });
  });

  it('counts each answered question against the daily limit, then refuses with 429', async () => {
    await sql('UPDATE bot_settings SET daily_limit = 2');
    botModel.script.push(answer({ reply: 'واحد' }), answer({ reply: 'اتنين' }));

    await ask('سؤال 1').expect(201);
    await ask('سؤال 2').expect(201);
    const res = await ask('سؤال 3').expect(429);

    expect(res.body).toMatchObject({ code: 'BOT_DAILY_LIMIT', limit: 2 });
    expect(botModel.requests).toHaveLength(2);
    expect(await used()).toBe(2);
  });

  it("doesn't count a question the bot failed to answer", async () => {
    botModel.failWith = new AiProviderError('AI provider request failed with status 500', { status: 500 });
    expect((await ask('عايز بيتزا').expect(502)).body.code).toBe('BOT_FAILED');
    expect(await used()).toBe(0);
  });

  it('says the bot is off, counting nothing, when the AI is not set up or the admin turned it off', async () => {
    botModel.on = false;
    expect((await ask('عايز بيتزا').expect(503)).body.code).toBe('BOT_OFF');

    botModel.on = true;
    await sql('UPDATE bot_settings SET enabled = false');
    expect((await ask('عايز بيتزا').expect(503)).body.code).toBe('BOT_OFF');
    expect(botModel.requests).toHaveLength(0);
    expect(await used()).toBe(0);
  });

  it('keeps no chat text on the server', async () => {
    botModel.script.push(answer({ reply: 'سر' }));
    await ask('رسالة خاصة جداً').expect(201);
    expect(Object.keys((await sql<Record<string, unknown>[]>('SELECT * FROM bot_usage'))[0]!).sort()).toEqual(['count', 'day', 'user_id']);
  });
});
