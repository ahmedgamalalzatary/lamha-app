import { BOT, type BotAnswer, type BotProgress, type BotStreamLine, type BotTurn, latestBotTurns } from '@tawsela/shared';
import { ApiRequestError } from '@/core/api/client';

/** One bubble of the chat: the customer's question, the bot's answer, or a try that failed (with its code). */
export type BotItem =
  | { id: string; kind: 'question'; text: string }
  | { id: string; kind: 'answer'; answer: BotAnswer }
  | { id: string; kind: 'failed'; code: string; limit?: number };

const failed = () => new ApiRequestError(502, 'The assistant could not answer', 'BOT_FAILED');

/**
 * Reads the answer from POST /me/bot (E3), given the body's text so far as it grows (`update`), then all
 * of it (`finish`). Streamed, it is one JSON object a line: each step goes to onProgress once, as it
 * arrives, then the answer, or an error line (thrown as BOT_FAILED, as a cut or broken stream is). A
 * server that answered with plain JSON (201) is read as it is.
 */
export function botStreamReader(onProgress: (progress: BotProgress) => void) {
  let answer: BotAnswer | null = null;
  /** Where the next line starts: the lines before it were read. */
  let read = 0;
  const take = (line: string) => {
    if (!line.trim()) return;
    let parsed: BotStreamLine;
    try {
      parsed = JSON.parse(line) as BotStreamLine;
    } catch {
      throw failed();
    }
    if (parsed.type === 'progress') {
      const { type: _, ...progress } = parsed;
      onProgress(progress as BotProgress);
    } else if (parsed.type === 'answer') {
      const { type: _, ...rest } = parsed;
      answer = rest;
    } else throw failed();
  };
  /** Set by an error or broken line: the stream failed, whatever answer came before it. */
  let broken = false;
  const update = (text: string) => {
    if (broken) throw failed();
    const end = text.lastIndexOf('\n');
    if (end < read) return;
    const lines = text.slice(read, end).split('\n');
    read = end + 1;
    try {
      lines.forEach(take);
    } catch (error) {
      broken = true;
      throw error;
    }
  };
  return {
    update,
    finish(status: number, text: string): BotAnswer {
      if (status === 201) {
        try {
          return JSON.parse(text) as BotAnswer;
        } catch {
          throw failed();
        }
      }
      update(text);
      try {
        take(text.slice(read));
      } catch (error) {
        broken = true;
        throw error;
      }
      read = text.length;
      if (!answer) throw failed();
      return answer;
    },
  };
}

/** The turns sent with the next question: the latest BOT.turnsSent, starting with a question, replies cut to what the server takes. */
export function botHistory(items: readonly BotItem[]): BotTurn[] {
  const turns: BotTurn[] = [];
  for (const item of items) {
    if (item.kind === 'question') turns.push({ role: 'user', text: item.text });
    else if (item.kind === 'answer') turns.push({ role: 'assistant', text: item.answer.reply.slice(0, BOT.replyMax) });
  }
  return latestBotTurns(turns);
}
