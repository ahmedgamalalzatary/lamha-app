import { BOT, type BotAnswer, type BotProgress, type BotStreamLine, type BotTurn } from '@tawsela/shared';
import { ApiRequestError } from '@/core/api/client';

/** One bubble of the chat: the customer's question, the bot's answer, or a try that failed (with its code). */
export type BotItem =
  | { id: string; kind: 'question'; text: string }
  | { id: string; kind: 'answer'; answer: BotAnswer }
  | { id: string; kind: 'failed'; code: string; limit?: number };

const failed = () => new ApiRequestError(502, 'The assistant could not answer', 'BOT_FAILED');

/**
 * The answer from POST /me/bot (E3). Streamed, it is one JSON object a line: each step goes to onProgress
 * as it arrives, then the answer, or an error line (thrown as BOT_FAILED, as a cut stream is). A server
 * that answered with plain JSON (201) is read as it is.
 */
export async function readBotStream(res: Response, onProgress: (progress: BotProgress) => void): Promise<BotAnswer> {
  if (res.status === 201) return (await res.json()) as BotAnswer;
  let answer: BotAnswer | null = null;
  const take = (line: string) => {
    if (!line.trim()) return;
    const parsed = JSON.parse(line) as BotStreamLine;
    if (parsed.type === 'progress') {
      const { type: _, ...progress } = parsed;
      onProgress(progress as BotProgress);
    } else if (parsed.type === 'answer') {
      const { type: _, ...rest } = parsed;
      answer = rest;
    } else throw failed();
  };

  const reader = res.body?.getReader();
  if (!reader) {
    (await res.text()).split('\n').forEach(take);
  } else {
    const decoder = new TextDecoder();
    let pending = '';
    for (;;) {
      const { done, value } = await reader.read();
      pending += done ? decoder.decode() : decoder.decode(value, { stream: true });
      const lines = pending.split('\n');
      pending = done ? '' : lines.pop()!;
      lines.forEach(take);
      if (done) break;
    }
  }
  if (!answer) throw failed();
  return answer;
}

/** The turns sent with the next question: the latest BOT.turnsSent, starting with a question, replies cut to what the server takes. */
export function botHistory(items: readonly BotItem[]): BotTurn[] {
  const turns: BotTurn[] = [];
  for (const item of items) {
    if (item.kind === 'question') turns.push({ role: 'user', text: item.text });
    else if (item.kind === 'answer') turns.push({ role: 'assistant', text: item.answer.reply.slice(0, BOT.replyMax) });
  }
  const latest = turns.slice(-BOT.turnsSent);
  while (latest[0]?.role === 'assistant') latest.shift();
  return latest;
}
