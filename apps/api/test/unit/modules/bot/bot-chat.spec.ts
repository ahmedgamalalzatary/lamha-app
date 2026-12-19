import { BOT } from '@tawsela/shared';
import { AiProviderError, type AiChatMessage, type AiCompletion, type AiToolCall, type AiToolDefinition } from '../../../../src/modules/bot/ai-provider.js';
import { BotChatError, inventedCodes, runBotChat, type BotTools } from '../../../../src/modules/bot/bot-chat.js';

// Ported from capellastore's assistant-chat tests; Wassal's picks are store and product ids.

let callCounter = 0;
function call(name: string, args: unknown): AiToolCall {
  callCounter += 1;
  return { id: `call_${callCounter}`, type: 'function', function: { name, arguments: typeof args === 'string' ? args : JSON.stringify(args) } };
}

const toolReply = (...toolCalls: AiToolCall[]): AiCompletion => ({ content: null, toolCalls, finishReason: 'tool_calls' });
const textReply = (content: string): AiCompletion => ({ content, toolCalls: [], finishReason: 'stop' });

type Request = { messages: AiChatMessage[]; tools: string[]; json: boolean; timeoutMs?: number };

/** A fake model that answers from a script and records what it was sent. */
function scriptedModel(script: AiCompletion[]) {
  const requests: Request[] = [];
  const complete = async (messages: AiChatMessage[], tools: AiToolDefinition[], options: { json?: boolean; timeoutMs: number }) => {
    requests.push({ messages: structuredClone(messages), tools: tools.map((t) => t.function.name), json: options.json === true, timeoutMs: options.timeoutMs });
    const next = script.shift();
    if (!next) throw new Error('script exhausted');
    return next;
  };
  return { complete, requests };
}

const definition = (name: string): AiToolDefinition => ({ type: 'function', function: { name, description: name, parameters: { type: 'object', properties: {} } } });

/** Two tools: "search" finds pizza at store 3, "store" fails for an unknown id. */
function fakeTools() {
  const runs: { name: string; args: Record<string, unknown> }[] = [];
  const tools: BotTools = {
    definitions: [definition('search'), definition('store')],
    progress: (name, args) => (name === 'search' ? { step: 'search', query: String(args.query ?? '') } : null),
    run: async (name, args) => {
      runs.push({ name, args });
      if (name === 'search') return { ok: true, data: [{ storeId: 3, name: 'بيتزا هت' }] };
      if (name === 'store') return { ok: false, error: 'No store has this id.' };
      return { ok: false, error: `Unknown tool: ${name}` };
    },
  };
  return { tools, runs };
}

const history = [{ role: 'user' as const, text: 'عايز بيتزا' }];
const result = (reply: string, more: Partial<{ stores: number[]; products: number[]; followUps: string[]; support: boolean }> = {}) => ({
  reply,
  picks: { stores: more.stores ?? [], products: more.products ?? [] },
  followUps: more.followUps ?? [],
  support: more.support ?? false,
});

describe('runBotChat: one customer question', () => {
  it('searches, reads the results, then answers with its reply and picks', async () => {
    const search = call('search', { query: 'pizza' });
    const { complete, requests } = scriptedModel([toolReply(search), toolReply(call('answer', { reply: 'جرب بيتزا هت.', stores: [3] }))]);
    const { tools, runs } = fakeTools();

    expect(await runBotChat({ lang: 'ar', history, complete, tools })).toEqual(result('جرب بيتزا هت.', { stores: [3] }));
    expect(requests[0]!.tools).toEqual(['search', 'store', 'answer']);
    expect(runs).toEqual([{ name: 'search', args: { query: 'pizza' } }]);
    const second = requests[1]!.messages;
    expect(second.find((m) => m.role === 'assistant')).toEqual({ role: 'assistant', content: null, tool_calls: [search] });
    const toolMessage = second.find((m) => m.role === 'tool');
    expect(toolMessage).toMatchObject({ role: 'tool', tool_call_id: search.id });
    expect(JSON.parse((toolMessage as { content: string }).content)).toEqual([{ storeId: 3, name: 'بيتزا هت' }]);
  });

  it('puts the instructions first, then the history in order, then the language of the latest message', async () => {
    const { complete, requests } = scriptedModel([toolReply(call('answer', { reply: 'Sure.' }))]);
    const turns = [
      { role: 'user' as const, text: 'عايز بيتزا' },
      { role: 'assistant' as const, text: 'تحب أنهي محل؟' },
      { role: 'user' as const, text: 'the cheapest one please' },
    ];

    await runBotChat({ lang: 'ar', history: turns, complete, tools: fakeTools().tools });

    const sent = requests[0]!.messages;
    expect(sent[0]!.role).toBe('system');
    expect(sent.slice(1, 4)).toEqual(turns.map((t) => ({ role: t.role, content: t.text })));
    const notes = sent.slice(4).map((m) => (m.role === 'system' ? m.content : ''));
    expect(notes.some((n) => /latest message is in English\. Reply in English/.test(n))).toBe(true);
  });

  it('tells the model not to greet again in a follow-up; the first reply may greet', async () => {
    const first = scriptedModel([toolReply(call('answer', { reply: 'أهلاً!' }))]);
    await runBotChat({ lang: 'ar', history, complete: first.complete, tools: fakeTools().tools });
    expect(first.requests[0]!.messages.some((m) => m.role === 'system' && /do not greet/.test(m.content))).toBe(false);

    const later = scriptedModel([toolReply(call('answer', { reply: 'تمام.' }))]);
    const turns = [...history, { role: 'assistant' as const, text: 'أهلاً!' }, { role: 'user' as const, text: 'وكمان حلويات' }];
    await runBotChat({ lang: 'ar', history: turns, complete: later.complete, tools: fakeTools().tools });
    expect(later.requests[0]!.messages.some((m) => m.role === 'system' && /do not greet/.test(m.content))).toBe(true);
  });

  it('answers every tool call of a turn under its own id, in order, errors included', async () => {
    const a = call('search', { query: 'pizza' });
    const b = call('store', { id: 99 });
    const c = call('search', 'not json');
    const { complete, requests } = scriptedModel([toolReply(a, b, c), toolReply(call('answer', { reply: 'Done.' }))]);

    await runBotChat({ lang: 'en', history, complete, tools: fakeTools().tools });

    const toolMessages = requests[1]!.messages.filter((m) => m.role === 'tool') as { tool_call_id: string; content: string }[];
    expect(toolMessages.map((m) => m.tool_call_id)).toEqual([a.id, b.id, c.id]);
    expect(JSON.parse(toolMessages[1]!.content)).toEqual({ error: 'No store has this id.' });
    expect(JSON.parse(toolMessages[2]!.content)).toEqual({ error: 'Arguments are not valid JSON.' });
  });

  it('reports each step as it starts, for the customer to see while waiting', async () => {
    const steps: unknown[] = [];
    const { complete } = scriptedModel([toolReply(call('search', { query: 'كشري' }), call('store', { id: 3 })), toolReply(call('answer', { reply: 'Done.' }))]);
    await runBotChat({ lang: 'ar', history, complete, tools: fakeTools().tools, onProgress: (p) => steps.push(p) });
    expect(steps).toEqual([{ step: 'search', query: 'كشري' }]);
  });

  it('sends an answer with bad arguments back as an error so the model can fix it', async () => {
    const bad = call('answer', { stores: [3] });
    const { complete, requests } = scriptedModel([toolReply(bad), toolReply(call('answer', { reply: 'Fixed.' }))]);

    expect((await runBotChat({ lang: 'en', history, complete, tools: fakeTools().tools })).reply).toBe('Fixed.');
    const toolMessage = requests[1]!.messages.find((m) => m.role === 'tool') as { tool_call_id: string; content: string };
    expect(toolMessage.tool_call_id).toBe(bad.id);
    expect(JSON.parse(toolMessage.content).error).toMatch(/reply/);
  });

  it('keeps each pick once, as whole numbers, at most BOT.maxCards of each', async () => {
    const many = Array.from({ length: BOT.maxCards + 3 }, (_, i) => i + 1);
    const { complete } = scriptedModel([toolReply(call('answer', { reply: 'Lots.', stores: [5, 5, '7', 2.5, 'x', ...many], products: many }))]);
    const { picks } = await runBotChat({ lang: 'en', history, complete, tools: fakeTools().tools });
    expect(picks.stores).toEqual([5, 7, 1, 2, 3, 4]);
    expect(picks.products).toHaveLength(BOT.maxCards);
  });

  it('keeps up to three follow-up questions and drops blank, overlong or non-text ones', async () => {
    const followUps = ['فيه عروض؟', '  ', 'x'.repeat(BOT.maxFollowUpLength + 1), 7, 'فيه عروض؟', 'أرخص حاجة؟', 'وحلويات؟', 'وكمان؟'];
    const { complete } = scriptedModel([toolReply(call('answer', { reply: 'Ok.', followUps }))]);
    expect((await runBotChat({ lang: 'ar', history, complete, tools: fakeTools().tools })).followUps).toEqual(['فيه عروض؟', 'أرخص حاجة؟', 'وحلويات؟']);

    const notAList = scriptedModel([toolReply(call('answer', { reply: 'Ok.', followUps: 'فيه عروض؟' }))]);
    expect((await runBotChat({ lang: 'ar', history, complete: notAList.complete, tools: fakeTools().tools })).followUps).toEqual([]);
  });

  it('marks an answer that sends the customer to support, also when the model only names the button', async () => {
    for (const [args, support] of [
      [{ reply: 'كلم فريقنا.', support: true }, true],
      [{ reply: 'كلم فريقنا.', support: 'true' }, true],
      [{ reply: 'دوس على "كلّم الدعم" تحت.' }, true],
      [{ reply: 'Tap "Chat with support" below.' }, true],
      [{ reply: 'جرب بيتزا هت.' }, false],
    ] as const) {
      const { complete } = scriptedModel([toolReply(call('answer', args))]);
      expect((await runBotChat({ lang: 'ar', history, complete, tools: fakeTools().tools })).support, JSON.stringify(args)).toBe(support);
    }
  });
});

describe('runBotChat: plain text only', () => {
  it('strips Markdown the model wrote anyway, since the app shows text as written', async () => {
    const reply = '## طلبك\n**طلباتي** من هنا و __بس__\n- أول حاجة\n* تاني حاجة\n\n\n\nشكراً';
    const viaAnswer = scriptedModel([toolReply(call('answer', { reply }))]);
    expect((await runBotChat({ lang: 'ar', history, complete: viaAnswer.complete, tools: fakeTools().tools })).reply).toBe('طلبك\nطلباتي من هنا و بس\nأول حاجة\nتاني حاجة\n\nشكراً');

    const viaText = scriptedModel([textReply('**جرب** بيتزا هت')]);
    expect((await runBotChat({ lang: 'ar', history, complete: viaText.complete, tools: fakeTools().tools })).reply).toBe('جرب بيتزا هت');
  });

  it('keeps a lone star or a price like 2*3 as they are', async () => {
    const { complete } = scriptedModel([toolReply(call('answer', { reply: 'تقييمه 4.5 * والعرض 2*3' }))]);
    expect((await runBotChat({ lang: 'ar', history, complete, tools: fakeTools().tools })).reply).toBe('تقييمه 4.5 * والعرض 2*3');
  });
});

describe('runBotChat: text replies', () => {
  it('passes a plain-text reply through, with no picks, when nothing was searched', async () => {
    const { complete, requests } = scriptedModel([textReply('أنا هنا للأكل وطلبات وصّل بس.')]);
    expect(await runBotChat({ lang: 'ar', history, complete, tools: fakeTools().tools })).toEqual(result('أنا هنا للأكل وطلبات وصّل بس.'));
    expect(requests).toHaveLength(1);
  });

  it('turns a plain-text reply after searching into cards by asking once for the same answer as JSON', async () => {
    const { complete, requests } = scriptedModel([
      toolReply(call('search', { query: 'pizza' })),
      textReply('جرب بيتزا هت.'),
      textReply(JSON.stringify({ reply: 'جرب بيتزا هت.', stores: [3] })),
    ]);
    expect(await runBotChat({ lang: 'ar', history, complete, tools: fakeTools().tools })).toEqual(result('جرب بيتزا هت.', { stores: [3] }));
    expect(requests[2]!.json).toBe(true);
    expect(requests[2]!.tools).toEqual([]);
  });

  it('still shows the plain-text reply, without cards, when that JSON request fails or is broken', async () => {
    const broken = scriptedModel([toolReply(call('search', { query: 'pizza' })), textReply('جرب بيتزا هت.'), textReply('not json')]);
    expect(await runBotChat({ lang: 'ar', history, complete: broken.complete, tools: fakeTools().tools })).toEqual(result('جرب بيتزا هت.'));

    const failing = scriptedModel([toolReply(call('search', { query: 'pizza' })), textReply('جرب بيتزا هت.')]);
    expect(await runBotChat({ lang: 'ar', history, complete: failing.complete, tools: fakeTools().tools })).toEqual(result('جرب بيتزا هت.'));
  });

  it('reads a JSON answer wrapped in a Markdown fence', async () => {
    const { complete } = scriptedModel([textReply('```json\n{"reply":"Fenced.","products":[12]}\n```')]);
    expect(await runBotChat({ lang: 'en', history, complete, tools: fakeTools().tools })).toEqual(result('Fenced.', { products: [12] }));
  });

  it('treats an empty reply as a bot error', async () => {
    const { complete } = scriptedModel([textReply('   ')]);
    await expect(runBotChat({ lang: 'en', history, complete, tools: fakeTools().tools })).rejects.toBeInstanceOf(BotChatError);
  });

  it('treats a plain-text reply that is only Markdown as empty', async () => {
    const { complete } = scriptedModel([textReply('** **')]);
    await expect(runBotChat({ lang: 'en', history, complete, tools: fakeTools().tools })).rejects.toBeInstanceOf(BotChatError);
  });

  it('cuts a plain-text reply to BOT.replyMax, as the chat sends replies back', async () => {
    const { complete } = scriptedModel([textReply('a'.repeat(BOT.replyMax + 100))]);
    expect((await runBotChat({ lang: 'en', history, complete, tools: fakeTools().tools })).reply).toHaveLength(BOT.replyMax);
  });
});

describe('runBotChat: rounds and the time budget', () => {
  it('gives the last round no tools and asks for a JSON answer', async () => {
    const { complete, requests } = scriptedModel([
      toolReply(call('search', { query: 'a' })),
      toolReply(call('search', { query: 'b' })),
      textReply(JSON.stringify({ reply: 'Here is what I found.', stores: [3] })),
    ]);

    expect(await runBotChat({ lang: 'en', history, complete, tools: fakeTools().tools, maxRounds: 2 })).toEqual(result('Here is what I found.', { stores: [3] }));
    expect(requests).toHaveLength(3);
    expect(requests[0]!.json).toBe(false);
    expect(requests[2]).toMatchObject({ tools: [], json: true });
    const last = requests[2]!.messages.at(-1);
    expect(last?.role).toBe('system');
    expect(last?.role === 'system' && last.content).toMatch(/JSON/);
  });

  it('accepts a last round that still calls answer as a tool', async () => {
    const { complete } = scriptedModel([toolReply(call('search', { query: 'a' })), toolReply(call('answer', { reply: 'Via the tool.' }))]);
    expect((await runBotChat({ lang: 'en', history, complete, tools: fakeTools().tools, maxRounds: 1 })).reply).toBe('Via the tool.');
  });

  it('treats broken JSON on the last round as a bot error, never shown to the customer', async () => {
    const { complete } = scriptedModel([toolReply(call('search', { query: 'a' })), textReply('{"reply": "cut off')]);
    await expect(runBotChat({ lang: 'en', history, complete, tools: fakeTools().tools, maxRounds: 1 })).rejects.toBeInstanceOf(BotChatError);
  });

  it('ends a model that never answers with a bot error, not an endless loop', async () => {
    const { complete, requests } = scriptedModel([
      toolReply(call('search', { query: 'a' })),
      toolReply(call('search', { query: 'b' })),
      toolReply(call('search', { query: 'c' })),
    ]);
    await expect(runBotChat({ lang: 'en', history, complete, tools: fakeTools().tools, maxRounds: 2 })).rejects.toBeInstanceOf(BotChatError);
    expect(requests).toHaveLength(3);
  });

  it('has no round limit by default: the time budget is the stop', async () => {
    const searches = Array.from({ length: 6 }, (_, i) => toolReply(call('search', { query: `q${i}` })));
    const { complete, requests } = scriptedModel([...searches, toolReply(call('answer', { reply: 'After six searches.' }))]);
    expect((await runBotChat({ lang: 'en', history, complete, tools: fakeTools().tools })).reply).toBe('After six searches.');
    expect(requests).toHaveLength(7);
  });

  it(`gives search turns only the budget up to the answer's ${BOT.answerReserveMs / 1000}s reserve`, async () => {
    let clock = 0;
    const { complete, requests } = scriptedModel([toolReply(call('search', { query: 'pizza' })), toolReply(call('answer', { reply: 'Done.' }))]);
    const timed: typeof complete = async (...args) => {
      const reply = await complete(...args);
      clock += 12_000;
      return reply;
    };

    await runBotChat({ lang: 'en', history, complete: timed, tools: fakeTools().tools, now: () => clock });

    const searchTurn = BOT.deadlineMs - BOT.answerReserveMs;
    expect(requests.map((r) => r.timeoutMs)).toEqual([searchTurn, searchTurn - 12_000]);
  });

  it('makes the model answer as JSON once the budget runs low', async () => {
    let clock = 0;
    const { complete, requests } = scriptedModel(Array.from({ length: 10 }, (_, i) => toolReply(call('search', { query: `q${i}` }))));
    const timed: typeof complete = async (messages, tools, options) => {
      if (options.json) {
        requests.push({ messages, tools: [], json: true });
        return textReply('{"reply":"Best I found in time."}');
      }
      const reply = await complete(messages, tools, options);
      clock += 10_000;
      return reply;
    };

    // Searches at 0, 10 and 20 s; at 30 s only the 25 s reserve of the 55 s budget is left.
    expect((await runBotChat({ lang: 'en', history, complete: timed, tools: fakeTools().tools, now: () => clock })).reply).toBe('Best I found in time.');
    expect(requests).toHaveLength(4);
    expect(requests[3]!.json).toBe(true);
  });

  it('answers from what it found when a search turn is cut off at the reserve', async () => {
    let clock = 0;
    const requests: Request[] = [];
    const complete = async (messages: AiChatMessage[], tools: AiToolDefinition[], options: { json?: boolean; timeoutMs: number }) => {
      requests.push({ messages, tools: tools.map((t) => t.function.name), json: options.json === true, timeoutMs: options.timeoutMs });
      if (requests.length === 1) {
        clock += 10_000;
        return toolReply(call('search', { query: 'pizza' }));
      }
      if (requests.length === 2) {
        clock = BOT.deadlineMs - BOT.answerReserveMs;
        throw new AiProviderError('AI provider request timed out');
      }
      return textReply(JSON.stringify({ reply: 'Best I found in time.', stores: [3] }));
    };

    expect(await runBotChat({ lang: 'en', history, complete, tools: fakeTools().tools, now: () => clock })).toEqual(result('Best I found in time.', { stores: [3] }));
    expect(requests).toHaveLength(3);
    expect(requests[2]).toMatchObject({ tools: [], json: true, timeoutMs: BOT.answerReserveMs });
  });

  it('makes no further model call once the whole budget is spent', async () => {
    let clock = 0;
    const { complete, requests } = scriptedModel([toolReply(call('search', { query: 'a' })), toolReply(call('answer', { reply: 'late' }))]);
    const slow: typeof complete = async (...args) => {
      const reply = await complete(...args);
      clock += 40_000;
      return reply;
    };
    await expect(runBotChat({ lang: 'en', history, complete: slow, tools: fakeTools().tools, deadlineMs: 30_000, now: () => clock })).rejects.toThrow(/time/i);
    expect(requests).toHaveLength(1);
  });

  it('stops searching after maxSteps tool steps and makes the model answer', async () => {
    const searches = Array.from({ length: 3 }, (_, i) => toolReply(call('search', { query: `q${i}` })));
    const { complete, requests } = scriptedModel([...searches, textReply('{"reply":"Here is what I found."}')]);
    const { tools, runs } = fakeTools();
    expect(await runBotChat({ lang: 'en', history, complete, tools, maxSteps: 3 })).toEqual(result('Here is what I found.'));
    expect(runs).toHaveLength(3);
    expect(requests.at(-1)!.json).toBe(true);
    expect(requests.at(-1)!.tools).toEqual([]);
  });

  it('a turn asking for more searches than are left runs only those left', async () => {
    const { complete, requests } = scriptedModel([toolReply(call('search', { query: 'a' }), call('search', { query: 'b' }), call('search', { query: 'c' })), textReply('{"reply":"ok"}')]);
    const { tools, runs } = fakeTools();
    await runBotChat({ lang: 'en', history, complete, tools, maxSteps: 2 });
    expect(runs.map((r) => r.args.query)).toEqual(['a', 'b']);
    // The skipped call still gets a result: a provider refuses a call left unanswered.
    const sent = requests.at(-1)!.messages;
    const asked = sent.flatMap((m) => (m.role === 'assistant' ? (m.tool_calls ?? []).map((c) => c.id) : []));
    const answered = sent.flatMap((m) => (m.role === 'tool' ? [m.tool_call_id] : []));
    expect(asked).toHaveLength(3);
    expect(answered).toEqual(asked);
  });

  it(`defaults to ${BOT.maxSteps} steps`, () => {
    expect(BOT.maxSteps).toBe(8);
  });

  it("stops waiting for a slow tool at the answer's reserve, then still answers", async () => {
    const { tools } = fakeTools();
    const stuck: BotTools = { ...tools, run: () => new Promise(() => undefined) };
    const { complete, requests } = scriptedModel([toolReply(call('search', { query: 'a' })), textReply('{"reply":"Sorry, the search was slow."}')]);
    expect(await runBotChat({ lang: 'en', history, complete, tools: stuck, deadlineMs: 400, reserveMs: 300 })).toEqual(result('Sorry, the search was slow.'));
    expect(requests).toHaveLength(2);
    expect(requests[1]!.json).toBe(true);
    const tool = requests[1]!.messages.find((m) => m.role === 'tool') as { content: string };
    expect(tool.content).toMatch(/too long/i);
  });

  it('passes a provider failure up unchanged for the endpoint to report', async () => {
    const complete = async (): Promise<AiCompletion> => {
      throw new AiProviderError('AI provider request failed with status 500', { status: 500 });
    };
    await expect(runBotChat({ lang: 'en', history, complete, tools: fakeTools().tools })).rejects.toBeInstanceOf(AiProviderError);
  });
});

describe('runBotChat: codes the tools never returned', () => {
  /** "search" returns a store whose offer has the code WASSAL. */
  function codeTools() {
    const tools: BotTools = {
      definitions: [definition('search')],
      progress: () => null,
      run: async () => ({ ok: true, data: [{ id: 3, name: 'بيتزا هت', offers: { code: { code: 'WASSAL', value: 50 } } }] }),
    };
    return tools;
  }

  it('keeps a code a tool returned, with no extra call', async () => {
    const { complete, requests } = scriptedModel([toolReply(call('search', { query: 'بيتزا' })), toolReply(call('answer', { reply: 'استخدم كود WASSAL وخد خصم 50 ج.م.', stores: [3] }))]);
    expect((await runBotChat({ lang: 'ar', history, complete, tools: codeTools() })).reply).toBe('استخدم كود WASSAL وخد خصم 50 ج.م.');
    expect(requests).toHaveLength(2);
  });

  it('asks once for the reply again without a code no tool returned', async () => {
    const { complete, requests } = scriptedModel([
      toolReply(call('search', { query: 'بيتزا' })),
      toolReply(call('answer', { reply: 'جرب بيتزا هت، وفيه كود "SHERPA" بخصم 50 ج.م.', stores: [3] })),
      textReply('{"reply":"جرب بيتزا هت.","stores":[3]}'),
    ]);
    const answer = await runBotChat({ lang: 'ar', history, complete, tools: codeTools() });
    expect(answer).toEqual(result('جرب بيتزا هت.', { stores: [3] }));
    expect(requests).toHaveLength(3);
    expect(JSON.stringify(requests[2]!.messages.at(-1))).toContain('SHERPA');
  });

  it('drops the sentence when the rewrite still names it', async () => {
    const { complete } = scriptedModel([
      toolReply(call('answer', { reply: 'جرب بيتزا هت. فيه كوبون SHERPA على كل حاجة!' })),
      textReply('{"reply":"جرب بيتزا هت. استخدم code SHERPA."}'),
    ]);
    expect((await runBotChat({ lang: 'ar', history, complete, tools: codeTools() })).reply).toBe('جرب بيتزا هت.');
  });
});

describe('inventedCodes: what counts as a code', () => {
  const data = JSON.stringify([{ offers: { code: { code: 'SAVE100' } } }]);

  it('a code is the whole returned value, not a piece of it', () => {
    expect(inventedCodes('Use code SAVE10 today.', data)).toEqual(['SAVE10']);
    expect(inventedCodes('Use code SAVE100 today.', data)).toEqual([]);
  });

  it('a returned code ending in "-" is known, quoted or not', () => {
    const dashed = JSON.stringify({ code: 'SAVE-' });
    expect(inventedCodes('Use code SAVE-.', dashed)).toEqual([]);
    expect(inventedCodes('Use code "SAVE-".', dashed)).toEqual([]);
  });

  it('an everyday lowercase word after "code" or "coupon" is not a code; capitals and quotes are, in any case of the word', () => {
    expect(inventedCodes('No coupon available. The code below works.', '')).toEqual([]);
    expect(inventedCodes('Coupon SHERPA, Code "abc12", CODE: ZED', '')).toEqual(['SHERPA', 'abc12', 'ZED']);
  });
});

describe('runBotChat: a dropped code takes only its own sentence', () => {
  it('keeps a sentence that only shares letters with the code', async () => {
    const tools: BotTools = { definitions: [], progress: () => null, run: async () => ({ ok: true, data: [] }) };
    const { complete } = scriptedModel([
      toolReply(call('answer', { reply: 'Use code SAVE. Save your address for faster checkout.' })),
      textReply('{"reply":"Use code SAVE. Save your address for faster checkout."}'),
    ]);
    expect((await runBotChat({ lang: 'en', history, complete, tools })).reply).toBe('Save your address for faster checkout.');
  });
});
