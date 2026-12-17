import { afterEach, describe, expect, it, vi } from 'vitest';
import { ExpoPush, type PushMessage } from '../src/index.js';

const message = (n: number): PushMessage => ({
  to: `ExponentPushToken[${n}]`,
  title: `title ${n}`,
  body: `body ${n}`,
  data: { path: null },
  sound: 'default',
  channelId: 'default',
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('ExpoPush', () => {
  it('sends nothing while testing', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const log = { warn: vi.fn() };
    const push = new ExpoPush({ testing: true, log });

    const tickets = await push.send([message(1), message(2)]);

    expect(fetch).not.toHaveBeenCalled();
    expect(tickets).toEqual([{ status: 'ok' }, { status: 'ok' }]);
    expect(log.warn).not.toHaveBeenCalled();
  });

  it('chunks by 100, carries the access token, and turns a failed request into error tickets', async () => {
    const calls: { body: PushMessage[]; headers: Record<string, string> }[] = [];
    const fetch = vi.fn(async (_url: string, init: { body: string; headers: Record<string, string> }) => {
      const body = JSON.parse(init.body) as PushMessage[];
      calls.push({ body, headers: init.headers });
      if (calls.length === 2) return { ok: false, status: 502, json: async () => ({}) };
      return { ok: true, status: 200, json: async () => ({ data: body.map(() => ({ status: 'ok' })) }) };
    });
    vi.stubGlobal('fetch', fetch);
    const log = { warn: vi.fn() };
    const push = new ExpoPush({ testing: false, accessToken: 'secret-token', log });

    const tickets = await push.send(Array.from({ length: 250 }, (_, i) => message(i)));

    expect(calls.map((c) => c.body.length)).toEqual([100, 100, 50]);
    expect(calls[0]!.headers.authorization).toBe('Bearer secret-token');
    expect(tickets).toHaveLength(250);
    expect(tickets.slice(100, 200).every((t) => t.status === 'error')).toBe(true);
    expect(tickets[0]).toEqual({ status: 'ok' });
    expect(tickets[249]).toEqual({ status: 'ok' });
    expect(log.warn).toHaveBeenCalledTimes(1);
  });

  it('sends nothing for an empty list', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const push = new ExpoPush({ testing: false });
    expect(await push.send([])).toEqual([]);
    expect(fetch).not.toHaveBeenCalled();
  });
});
