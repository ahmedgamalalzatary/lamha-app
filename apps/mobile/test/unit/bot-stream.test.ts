import { BOT, type BotAnswer, type BotProgress } from '@tawsela/shared';
import { ApiRequestError } from '@/core/api/client';
import { type BotItem, botHistory, readBotStream } from '@/features/bot/bot-stream';

const ANSWER: BotAnswer = { reply: 'جرب بيتزا الفيوم.', stores: [], products: [], followUps: ['فيه عروض؟'], support: false };

/** A response whose body arrives in these pieces, as a slow connection would split it. */
function streamed(...pieces: string[]): Response {
  const bytes = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const piece of pieces) controller.enqueue(bytes.encode(piece));
      controller.close();
    },
  });
  return new Response(body, { status: 200 });
}

describe('مساعد وصّل: reading the answer (E3)', () => {
  it('shows each step as it comes, even split across pieces, then returns the answer', async () => {
    const steps: BotProgress[] = [];
    const answer = await readBotStream(
      streamed('{"type":"progress","step":"search","query":"بيت', 'زا"}\n{"type":"progress","step":"offers"}\n', `${JSON.stringify({ type: 'answer', ...ANSWER })}\n`),
      (p) => steps.push(p),
    );
    expect(steps).toEqual([{ step: 'search', query: 'بيتزا' }, { step: 'offers' }]);
    expect(answer).toEqual(ANSWER);
  });

  it('reads a last line without a newline', async () => {
    expect(await readBotStream(streamed(JSON.stringify({ type: 'answer', ...ANSWER })), () => undefined)).toEqual(ANSWER);
  });

  it('turns an error line into BOT_FAILED', async () => {
    const failed = readBotStream(streamed('{"type":"progress","step":"orders"}\n{"type":"error","code":"BOT_FAILED"}\n'), () => undefined);
    await expect(failed).rejects.toBeInstanceOf(ApiRequestError);
    await expect(readBotStream(streamed('{"type":"error","code":"BOT_FAILED"}\n'), () => undefined)).rejects.toMatchObject({ status: 502, code: 'BOT_FAILED' });
  });

  it('a stream cut before the answer is a failure too', async () => {
    await expect(readBotStream(streamed('{"type":"progress","step":"orders"}\n'), () => undefined)).rejects.toMatchObject({ code: 'BOT_FAILED' });
  });

  it('reads a plain JSON answer when the server did not stream', async () => {
    const res = new Response(JSON.stringify(ANSWER), { status: 201, headers: { 'Content-Type': 'application/json' } });
    expect(await readBotStream(res, () => undefined)).toEqual(ANSWER);
  });
});

describe('مساعد وصّل: what the app sends (E3)', () => {
  const asked = (text: string): BotItem => ({ id: text, kind: 'question', text });
  const answered = (reply: string): BotItem => ({ id: reply, kind: 'answer', answer: { ...ANSWER, reply } });

  it('sends the questions and replies in order, without failed tries', () => {
    expect(
      botHistory([asked('عايز بيتزا'), answered('جرب بيتزا الفيوم.'), asked('وأرخص؟'), { id: 'x', kind: 'failed', code: 'BOT_FAILED' }, asked('وأرخص؟')]),
    ).toEqual([
      { role: 'user', text: 'عايز بيتزا' },
      { role: 'assistant', text: 'جرب بيتزا الفيوم.' },
      { role: 'user', text: 'وأرخص؟' },
      { role: 'user', text: 'وأرخص؟' },
    ]);
  });

  it('sends only the latest turns, starting with a question', () => {
    const items = Array.from({ length: 8 }, (_, i) => [asked(`سؤال ${i}`), answered(`رد ${i}`)]).flat();
    const sent = botHistory([...items, asked('الأخير')]);
    expect(sent.length).toBeLessThanOrEqual(BOT.turnsSent);
    expect(sent[0]!.role).toBe('user');
    expect(sent.at(-1)).toEqual({ role: 'user', text: 'الأخير' });
  });

  it('cuts a reply longer than the server takes back', () => {
    const [, reply] = botHistory([asked('سؤال'), answered('ا'.repeat(BOT.replyMax + 50)), asked('تاني')]);
    expect(reply!.text).toHaveLength(BOT.replyMax);
  });
});
