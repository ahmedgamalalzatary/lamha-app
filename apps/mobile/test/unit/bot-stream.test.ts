import { BOT, type BotAnswer, type BotProgress } from '@tawsela/shared';
import { ApiRequestError } from '@/core/api/client';
import { type BotItem, botHistory, botStreamReader } from '@/features/bot/bot-stream';

const ANSWER: BotAnswer = { reply: 'جرب بيتزا الفيوم.', stores: [], products: [], followUps: ['فيه عروض؟'], support: false };

/** Feeds the reader the body as it grows, piece by piece, as a slow connection would, then ends it. */
function read(pieces: string[], onProgress: (p: BotProgress) => void = () => undefined, status = 200): BotAnswer {
  const reader = botStreamReader(onProgress);
  let text = '';
  for (const piece of pieces) {
    text += piece;
    reader.update(text);
  }
  return reader.finish(status, text);
}

describe('مساعد وصّل: reading the answer (E3)', () => {
  it('shows each step as it comes, even split across pieces, then returns the answer', () => {
    const steps: BotProgress[] = [];
    const answer = read(['{"type":"progress","step":"search","query":"بيت', 'زا"}\n{"type":"progress","step":"offers"}\n', `${JSON.stringify({ type: 'answer', ...ANSWER })}\n`], (p) => steps.push(p));
    expect(steps).toEqual([{ step: 'search', query: 'بيتزا' }, { step: 'offers' }]);
    expect(answer).toEqual(ANSWER);
  });

  it('shows a step once, however often the same text is given again', () => {
    const steps: BotProgress[] = [];
    const reader = botStreamReader((p) => steps.push(p));
    const text = '{"type":"progress","step":"orders"}\n';
    reader.update(text);
    reader.update(text);
    reader.update(`${text}{"type":"pro`);
    expect(steps).toEqual([{ step: 'orders' }]);
  });

  it('reads a last line without a newline', () => {
    expect(read([JSON.stringify({ type: 'answer', ...ANSWER })])).toEqual(ANSWER);
  });

  it('turns an error line into BOT_FAILED', () => {
    expect(() => read(['{"type":"progress","step":"orders"}\n{"type":"error","code":"BOT_FAILED"}\n'])).toThrow(ApiRequestError);
    expect(() => read(['{"type":"error","code":"BOT_FAILED"}\n'])).toThrow(expect.objectContaining({ status: 502, code: 'BOT_FAILED' }));
  });

  it('a stream cut before the answer, or cut inside a line, is a failure too', () => {
    expect(() => read(['{"type":"progress","step":"orders"}\n'])).toThrow(expect.objectContaining({ code: 'BOT_FAILED' }));
    expect(() => read(['{"type":"progress","step":"orders"}\n{"type":"answ'])).toThrow(expect.objectContaining({ code: 'BOT_FAILED' }));
  });

  it('an error line after the answer, in the same piece, still fails the answer', () => {
    const reader = botStreamReader(() => undefined);
    const text = `${JSON.stringify({ type: 'answer', ...ANSWER })}\n{"type":"error","code":"BOT_FAILED"}\n`;
    expect(() => reader.update(text)).toThrow(ApiRequestError);
    expect(() => reader.finish(200, text)).toThrow(expect.objectContaining({ code: 'BOT_FAILED' }));
  });

  it('reads a plain JSON answer when the server did not stream', () => {
    expect(read([JSON.stringify(ANSWER)], undefined, 201)).toEqual(ANSWER);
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
