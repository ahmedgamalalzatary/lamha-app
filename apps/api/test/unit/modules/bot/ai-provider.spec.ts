import { AiProviderError, createChatCompletion, readAiProviderConfig, type AiProviderConfig } from '../../../../src/modules/bot/ai-provider.js';

// Ported from capellastore's ai-provider tests: the same provider client (Xiaomi MiMo, any OpenAI-style API).

const config: AiProviderConfig = { baseUrl: 'https://ai.example.test/v1', apiKey: 'sk-test-key', model: 'test-model', timeoutMs: 5_000 };

const okBody = (message: Record<string, unknown>, finishReason = 'stop') => ({
  id: 'cmpl-1',
  choices: [{ index: 0, message: { role: 'assistant', ...message }, finish_reason: finishReason }],
});

function captureFetch(body: unknown, status = 200) {
  const calls: { url: string; init?: RequestInit }[] = [];
  const fetchImpl: typeof fetch = async (url, init) => {
    calls.push({ url: String(url as string), init });
    return new Response(JSON.stringify(body), { status });
  };
  return { calls, fetchImpl };
}

const hi = [{ role: 'user' as const, content: 'hi' }];
const sentBody = (call: { init?: RequestInit }) => JSON.parse(String(call.init?.body)) as Record<string, unknown>;

describe('AI provider settings', () => {
  it('is off until both the base URL and the model are set', () => {
    expect(readAiProviderConfig({})).toBeNull();
    expect(readAiProviderConfig({ AI_BASE_URL: 'https://ai.example.test/v1' })).toBeNull();
    expect(readAiProviderConfig({ AI_MODEL: 'test-model' })).toBeNull();
    expect(readAiProviderConfig({ AI_BASE_URL: '  ', AI_MODEL: 'test-model' })).toBeNull();
  });

  it('stays off for a base URL that is not http(s)', () => {
    expect(readAiProviderConfig({ AI_BASE_URL: 'file:///etc/passwd', AI_MODEL: 'm' })).toBeNull();
    expect(readAiProviderConfig({ AI_BASE_URL: 'not a url', AI_MODEL: 'm' })).toBeNull();
  });

  it('trims a trailing slash, treats an empty key as none and defaults the timeout', () => {
    expect(readAiProviderConfig({ AI_BASE_URL: 'https://ai.example.test/v1/', AI_MODEL: ' test-model ', AI_API_KEY: '' })).toEqual({
      baseUrl: 'https://ai.example.test/v1',
      apiKey: null,
      model: 'test-model',
      timeoutMs: 30_000,
    });
  });

  it('reads a positive timeout and ignores a malformed one', () => {
    const base = { AI_BASE_URL: 'http://localhost:11434/v1', AI_MODEL: 'm', AI_API_KEY: 'k' };
    expect(readAiProviderConfig({ ...base, AI_TIMEOUT_MS: '12000' })?.timeoutMs).toBe(12_000);
    expect(readAiProviderConfig({ ...base, AI_TIMEOUT_MS: '-5' })?.timeoutMs).toBe(30_000);
    expect(readAiProviderConfig({ ...base, AI_TIMEOUT_MS: 'soon' })?.timeoutMs).toBe(30_000);
  });

  it('AI_THINKING turns a thinking model on or off; anything else leaves it to the provider', () => {
    const base = { AI_BASE_URL: 'https://api.xiaomimimo.com/v1', AI_MODEL: 'mimo-v2.6-flash' };
    expect(readAiProviderConfig({ ...base, AI_THINKING: 'disabled' })?.thinking).toBe('disabled');
    expect(readAiProviderConfig({ ...base, AI_THINKING: ' Enabled ' })?.thinking).toBe('enabled');
    expect(readAiProviderConfig({ ...base, AI_THINKING: 'maybe' })?.thinking).toBeUndefined();
    expect(readAiProviderConfig(base)?.thinking).toBeUndefined();
  });
});

describe('AI provider calls', () => {
  it('is an OpenAI-style POST with the bearer key, model, messages and tools', async () => {
    const { calls, fetchImpl } = captureFetch(okBody({ content: 'Hello' }));
    const tools = [{ type: 'function' as const, function: { name: 'search', description: 'Search', parameters: { type: 'object' as const, properties: {} } } }];

    await createChatCompletion({ config, fetchImpl, tools, messages: hi });

    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe('https://ai.example.test/v1/chat/completions');
    expect(calls[0]!.init?.method).toBe('POST');
    const headers = new Headers(calls[0]!.init?.headers as HeadersInit);
    expect(headers.get('authorization')).toBe('Bearer sk-test-key');
    expect(headers.get('content-type')).toBe('application/json');
    expect(sentBody(calls[0]!)).toEqual({ model: 'test-model', messages: hi, tools, tool_choice: 'auto' });
  });

  it('sends no authorization without a key, and no tool fields without tools', async () => {
    const { calls, fetchImpl } = captureFetch(okBody({ content: 'ok' }));
    await createChatCompletion({ config: { ...config, apiKey: null }, fetchImpl, messages: hi });
    expect(new Headers(calls[0]!.init?.headers as HeadersInit).has('authorization')).toBe(false);
    const body = sentBody(calls[0]!);
    expect('tools' in body).toBe(false);
    expect('tool_choice' in body).toBe(false);
  });

  it('sends thinking.type only when it is set', async () => {
    const off = captureFetch(okBody({ content: 'ok' }));
    await createChatCompletion({ config: { ...config, thinking: 'disabled' }, fetchImpl: off.fetchImpl, messages: hi });
    expect(sentBody(off.calls[0]!).thinking).toEqual({ type: 'disabled' });

    const unset = captureFetch(okBody({ content: 'ok' }));
    await createChatCompletion({ config, fetchImpl: unset.fetchImpl, messages: hi });
    expect('thinking' in sentBody(unset.calls[0]!)).toBe(false);
  });

  it('asks for a JSON object only in JSON mode', async () => {
    const json = captureFetch(okBody({ content: '{}' }));
    await createChatCompletion({ config, fetchImpl: json.fetchImpl, json: true, messages: hi });
    expect(sentBody(json.calls[0]!).response_format).toEqual({ type: 'json_object' });

    const plain = captureFetch(okBody({ content: 'hi' }));
    await createChatCompletion({ config, fetchImpl: plain.fetchImpl, messages: hi });
    expect('response_format' in sentBody(plain.calls[0]!)).toBe(false);
  });

  it('returns a text reply as content with no tool calls', async () => {
    const { fetchImpl } = captureFetch(okBody({ content: 'جرب بيتزا مارجريتا.' }));
    expect(await createChatCompletion({ config, fetchImpl, messages: hi })).toEqual({ content: 'جرب بيتزا مارجريتا.', toolCalls: [], finishReason: 'stop' });
  });

  it('returns tool calls unchanged, so the loop can echo them back', async () => {
    const toolCalls = [{ id: 'call_1', type: 'function', function: { name: 'search', arguments: '{"query":"pizza"}' } }];
    const { fetchImpl } = captureFetch(okBody({ content: null, tool_calls: toolCalls }, 'tool_calls'));
    expect(await createChatCompletion({ config, fetchImpl, messages: hi })).toEqual({ content: null, toolCalls, finishReason: 'tool_calls' });
  });

  it("reads a tool call MiMo wrote as text in its XML format", async () => {
    const content = '<tool_call><function=answer><parameter=reply>Try the pizza.</parameter><parameter=stores>[3, 4]</parameter></function></tool_call>';
    const { fetchImpl } = captureFetch(okBody({ content }));

    const completion = await createChatCompletion({ config, fetchImpl, messages: hi });

    expect(completion.content).toBeNull();
    expect(completion.toolCalls).toHaveLength(1);
    expect(completion.toolCalls[0]!.function.name).toBe('answer');
    expect(JSON.parse(completion.toolCalls[0]!.function.arguments)).toEqual({ reply: 'Try the pizza.', stores: [3, 4] });
  });

  it('gives several text tool calls their own ids and keeps plain values as text', async () => {
    const content =
      'Let me look.<tool_call><function=search><parameter=limit>20</parameter><parameter=query>pizza</parameter></function></tool_call>\n<tool_call><function=search><parameter=query>بيتزا</parameter></function></tool_call>';
    const { fetchImpl } = captureFetch(okBody({ content }));

    const completion = await createChatCompletion({ config, fetchImpl, messages: hi });

    expect(completion.content).toBe('Let me look.');
    expect(completion.toolCalls.map((c) => JSON.parse(c.function.arguments))).toEqual([{ limit: '20', query: 'pizza' }, { query: 'بيتزا' }]);
    expect(completion.toolCalls[0]!.id).not.toBe(completion.toolCalls[1]!.id);
  });

  it('prefers real tool calls over any written in the text', async () => {
    const toolCalls = [{ id: 'call_1', type: 'function', function: { name: 'search', arguments: '{}' } }];
    const { fetchImpl } = captureFetch(okBody({ content: '<tool_call><function=answer><parameter=reply>x</parameter></function></tool_call>', tool_calls: toolCalls }));
    expect((await createChatCompletion({ config, fetchImpl, messages: hi })).toolCalls).toEqual(toolCalls);
  });
});

describe('AI provider failures', () => {
  it('names the reason for statuses a retry cannot fix', async () => {
    const reasons: [number, RegExp][] = [
      [401, /key was rejected/],
      [402, /no credit/],
      [403, /blocked/],
      [404, /address or model was not found/],
      [421, /content filter/],
    ];
    for (const [status, reason] of reasons) {
      const { fetchImpl } = captureFetch({}, status);
      const error = await createChatCompletion({ config, fetchImpl, messages: hi }).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(AiProviderError);
      expect((error as AiProviderError).status).toBe(status);
      expect((error as AiProviderError).message).toMatch(reason);
    }
  });

  it('never repeats the key from the provider body', async () => {
    const { fetchImpl } = captureFetch({ error: { message: 'bad key sk-test-key' } }, 401);
    const error = (await createChatCompletion({ config, fetchImpl, messages: hi }).catch((e: unknown) => e)) as AiProviderError;
    expect(error).toBeInstanceOf(AiProviderError);
    expect(error.status).toBe(401);
    expect(error.message).not.toContain('sk-test-key');
  });

  it('turns a network failure into a provider error', async () => {
    const fetchImpl: typeof fetch = async () => {
      throw new TypeError('fetch failed');
    };
    await expect(createChatCompletion({ config, fetchImpl, messages: hi })).rejects.toThrow(/failed/i);
    await expect(createChatCompletion({ config, fetchImpl, messages: hi })).rejects.toBeInstanceOf(AiProviderError);
  });

  const hanging: typeof fetch = (_url, init) =>
    new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(init.signal?.reason as Error));
    });

  it('aborts a provider that does not answer in time', async () => {
    await expect(createChatCompletion({ config: { ...config, timeoutMs: 20 }, fetchImpl: hanging, messages: hi })).rejects.toThrow(/timed out/i);
  });

  it("uses the call's own time limit when it is shorter", async () => {
    await expect(createChatCompletion({ config: { ...config, timeoutMs: 30_000 }, timeoutMs: 20, fetchImpl: hanging, messages: hi })).rejects.toThrow(/timed out/i);
  });

  it('rejects a reply of the wrong shape instead of guessing', async () => {
    const badBodies: unknown[] = [
      'not json at all',
      {},
      { choices: [] },
      { choices: [{ message: { role: 'assistant', content: 42 } }] },
      { choices: [{ message: { role: 'assistant', content: null, tool_calls: [{ id: 'c', type: 'function', function: { name: 'x' } }] } }] },
      { choices: [{ message: { role: 'assistant', content: null, tool_calls: 'nope' } }] },
    ];
    for (const body of badBodies) {
      const fetchImpl: typeof fetch = async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status: 200 });
      await expect(createChatCompletion({ config, fetchImpl, messages: hi }), JSON.stringify(body)).rejects.toThrow(/invalid response/i);
    }
  });
});
