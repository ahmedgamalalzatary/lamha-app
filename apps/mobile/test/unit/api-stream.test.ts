import { ApiRequestError, apiStream } from '@/core/api/client';

/** A stand-in XMLHttpRequest: the body comes in these pieces, then the call ends with this status. */
class FakeXhr {
  static script: { status: number; pieces: string[]; fail?: boolean } = { status: 200, pieces: [] };
  static sent: { method: string; url: string; headers: Record<string, string>; body: unknown }[] = [];
  status = 0;
  responseText = '';
  onprogress: (() => void) | null = null;
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  ontimeout: (() => void) | null = null;
  private method = '';
  private url = '';
  private headers: Record<string, string> = {};
  open(method: string, url: string) {
    this.method = method;
    this.url = url;
  }
  setRequestHeader(name: string, value: string) {
    this.headers[name] = value;
  }
  send(body: unknown) {
    FakeXhr.sent.push({ method: this.method, url: this.url, headers: this.headers, body });
    const { status, pieces, fail } = FakeXhr.script;
    setTimeout(() => {
      if (fail) return this.onerror?.();
      this.status = status;
      for (const piece of pieces) {
        this.responseText += piece;
        this.onprogress?.();
      }
      this.onload?.();
    }, 0);
  }
}

const real = Object.getOwnPropertyDescriptor(globalThis, 'XMLHttpRequest');
beforeEach(() => {
  FakeXhr.sent = [];
  Object.defineProperty(globalThis, 'XMLHttpRequest', { value: FakeXhr, configurable: true, writable: true });
});
afterEach(() => {
  if (real) Object.defineProperty(globalThis, 'XMLHttpRequest', real);
  else delete (globalThis as { XMLHttpRequest?: unknown }).XMLHttpRequest;
});

describe('apiStream: a body read as it arrives (مساعد وصّل)', () => {
  it('gives the text so far as each piece comes, then the status and all of it', async () => {
    FakeXhr.script = { status: 200, pieces: ['{"a":1}\n', '{"b":2}\n'] };
    const seen: string[] = [];
    const res = await apiStream('/me/bot', { method: 'POST', headers: { Accept: 'application/x-ndjson' }, body: { q: 1 } }, (t) => seen.push(t));
    expect(seen).toEqual(['{"a":1}\n', '{"a":1}\n{"b":2}\n']);
    expect(res).toEqual({ status: 200, text: '{"a":1}\n{"b":2}\n' });
    expect(FakeXhr.sent[0]).toMatchObject({ method: 'POST', body: '{"q":1}', headers: { Accept: 'application/x-ndjson', 'Content-Type': 'application/json' } });
    expect(FakeXhr.sent[0]!.url).toMatch(/\/me\/bot$/);
  });

  it("throws a refusal with the API's code and limit, and never hands its body over as text", async () => {
    FakeXhr.script = { status: 429, pieces: ['{"statusCode":429,"code":"BOT_DAILY_LIMIT","message":"used up","limit":50}'] };
    const seen: string[] = [];
    const asked = apiStream('/me/bot', { method: 'POST' }, (t) => seen.push(t));
    await expect(asked).rejects.toMatchObject({ status: 429, code: 'BOT_DAILY_LIMIT', limit: 50 });
    expect(seen).toEqual([]);
  });

  it('a refusal without JSON still throws with its status', async () => {
    FakeXhr.script = { status: 502, pieces: ['<html>bad gateway</html>'] };
    await expect(apiStream('/me/bot', { method: 'POST' }, () => undefined)).rejects.toMatchObject({ status: 502 });
  });

  it('no connection is status 0', async () => {
    FakeXhr.script = { status: 0, pieces: [], fail: true };
    const asked = apiStream('/me/bot', { method: 'POST' }, () => undefined);
    await expect(asked).rejects.toBeInstanceOf(ApiRequestError);
    await expect(apiStream('/me/bot', { method: 'POST' }, () => undefined)).rejects.toMatchObject({ status: 0 });
  });
});
