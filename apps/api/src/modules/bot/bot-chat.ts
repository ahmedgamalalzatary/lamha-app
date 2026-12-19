import { BOT, type BotProgress, type BotTurn, namesBotSupport } from '@tawsela/shared';
import type { AiChatMessage, AiCompletion, AiToolCall, AiToolDefinition } from './ai-provider.js';
import { ANSWER_NOW_INSTRUCTION, INVENTED_CODE_INSTRUCTION, answerToolDefinition, buildBotPrompt, CARDS_AS_JSON_INSTRUCTION } from './bot-prompt.js';

// One customer question, ported from capellastore's assistant loop: the model searches with the
// tools for as many turns as it decides, then answers. The time budget is the stop.

export type BotToolResult = { ok: true; data: unknown } | { ok: false; error: string };

/** The bot's tools for one customer: what they are, what each shows while it runs, and running one. */
export interface BotTools {
  definitions: AiToolDefinition[];
  progress(name: string, args: Record<string, unknown>): BotProgress | null;
  /** Read-only. A problem the model can fix comes back as an error result, never an exception. */
  run(name: string, args: Record<string, unknown>): Promise<BotToolResult>;
}

export interface BotPicks {
  stores: number[];
  products: number[];
}

export interface BotChatResult {
  reply: string;
  picks: BotPicks;
  followUps: string[];
  support: boolean;
}

export type BotComplete = (messages: AiChatMessage[], tools: AiToolDefinition[], options: { json?: boolean; timeoutMs: number }) => Promise<AiCompletion>;

/** The model gave no usable answer (none in time, empty, or never answered). Provider failures stay AiProviderError. */
export class BotChatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BotChatError';
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Some providers wrap JSON in a Markdown fence. */
const unfence = (text: string) => text.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/, '$1');

/**
 * The app shows a reply exactly as written, so Markdown the model wrote anyway is taken out: bold and
 * underline marks, heading hashes, bullet marks at a line start, and runs of blank lines.
 */
export function plainReply(text: string): string {
  return text
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/__(.+?)__/g, '$1')
    .replace(/^[ \t]*#{1,6}[ \t]+/gm, '')
    .replace(/^[ \t]*[-*•][ \t]+/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Whole positive ids, each once, at most BOT.maxCards; models sometimes quote numbers ("7"). */
function readIds(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  const ids = value.map((v) => (typeof v === 'string' && /^\d+$/.test(v.trim()) ? Number(v) : v)).filter((v): v is number => Number.isInteger(v) && (v as number) > 0);
  return [...new Set(ids)].slice(0, BOT.maxCards);
}

function readFollowUps(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const texts = value.filter((v): v is string => typeof v === 'string').map((v) => v.trim()).filter((v) => v.length > 0 && v.length <= BOT.maxFollowUpLength);
  return [...new Set(texts)].slice(0, BOT.maxFollowUps);
}

function parseAnswer(raw: string): { ok: true; result: BotChatResult } | { ok: false; error: string } {
  let json: unknown;
  try {
    json = JSON.parse(unfence(raw));
  } catch {
    return { ok: false, error: 'Arguments are not valid JSON.' };
  }
  if (!isRecord(json)) return { ok: false, error: 'Arguments must be a JSON object.' };
  const reply = typeof json.reply === 'string' ? plainReply(json.reply) : '';
  if (!reply) return { ok: false, error: 'Invalid arguments: reply is required and must be text.' };
  if (reply.length > BOT.replyMax) return { ok: false, error: `Invalid arguments: reply is longer than ${BOT.replyMax} characters.` };
  return {
    ok: true,
    result: {
      reply,
      picks: { stores: readIds(json.stores), products: readIds(json.products) },
      followUps: readFollowUps(json.followUps),
      // Read loosely: some models quote booleans, and a small one may only name the button.
      support: json.support === true || json.support === 'true' || namesBotSupport(reply),
    },
  };
}

/** Arabic when the message has at least as many Arabic letters as Latin ones; null with neither (numbers, emoji). */
function messageLanguage(text: string): 'Arabic' | 'English' | null {
  const arabic = text.match(/[\u0600-\u06FF]/g)?.length ?? 0;
  const latin = text.match(/[A-Za-z]/g)?.length ?? 0;
  if (!arabic && !latin) return null;
  return arabic >= latin ? 'Arabic' : 'English';
}

/** A text reply: the JSON answer when the model wrote one (always on the final turn), else the words with no cards. */
function readTextReply(content: string | null, finalRound: boolean): BotChatResult {
  const text = content?.trim() ?? '';
  if (!text) throw new BotChatError('The bot gave an empty reply');
  const looksLikeJson = unfence(text).startsWith('{');
  if (finalRound || looksLikeJson) {
    const answer = parseAnswer(text);
    if (answer.ok) return answer.result;
    // Broken JSON never reaches the customer as a reply.
    throw new BotChatError("The bot's final answer was not valid JSON");
  }
  // Cut, not refused: the app sends replies back at most this long anyway.
  const reply = plainReply(text).slice(0, BOT.replyMax);
  if (!reply) throw new BotChatError('The bot gave an empty reply');
  return { reply, picks: { stores: [], products: [] }, followUps: [], support: namesBotSupport(reply) };
}

function readArgs(raw: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = raw.trim() ? JSON.parse(raw) : {};
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

const toolMessage = (call: AiToolCall, result: BotToolResult): AiChatMessage => ({
  role: 'tool',
  tool_call_id: call.id,
  content: JSON.stringify(result.ok ? result.data : { error: result.error }),
});

/**
 * The discount codes a reply names: a word after "كود", "كوبون", "code"… that is in quotes, or in capitals
 * (an everyday word after "code", as in "the code below", is not one).
 */
// Case-sensitive on purpose, so only capitals make an unquoted code; the words before it take any case.
const NAMED_CODE = /(?:الكود|كود|الكوبون|كوبون|[Pp][Rr][Oo][Mm][Oo]\s*[Cc][Oo][Dd][Ee]|[Cc][Oo][Dd][Ee]|[Cc][Oo][Uu][Pp][Oo][Nn])\s*[:-]?\s*(?:["“«']([A-Za-z0-9_-]{3,20})["”»']|([A-Z][A-Z0-9_-]{2,19})(?![A-Za-z0-9_-]))/gu;
/** A code-like word: a code is one whole word, never a piece of one ("SAVE10" is not in "SAVE100"). */
const CODE_WORD = /[A-Za-z0-9_-]+/g;

/** The codes the reply names that no tool returned in this question (MiMo once made up "SHERPA"). */
export function inventedCodes(reply: string, toolData: string): string[] {
  const known = new Set((toolData.match(CODE_WORD) ?? []).map((word) => word.toLowerCase()));
  const named = [...reply.matchAll(NAMED_CODE)].map((m) => m[1] ?? m[2]!);
  return [...new Set(named)].filter((code) => !known.has(code.toLowerCase()));
}

/** The reply without the sentences that name these codes as codes ("Save your address" stays when SAVE goes). */
function withoutCodes(reply: string, codes: string[]): string {
  const sentences = reply.split(/(?<=[.!؟?])\s+|\n+/u);
  return sentences.filter((s) => ![...s.matchAll(NAMED_CODE)].some((m) => codes.includes(m[1] ?? m[2]!))).join(' ').trim();
}

export async function runBotChat(input: {
  lang: 'ar' | 'en';
  history: BotTurn[];
  complete: BotComplete;
  tools: BotTools;
  /** No limit by default: the steps and the time budget stop it. */
  maxRounds?: number;
  /** Tool steps run in one question (BOT.maxSteps by default); then the next turn answers. */
  maxSteps?: number;
  deadlineMs?: number;
  /** The last part of the budget kept for the answer. */
  reserveMs?: number;
  now?: () => number;
  /** Called as each step starts, so the customer sees the bot working. */
  onProgress?: (progress: BotProgress) => void;
}): Promise<BotChatResult> {
  const now = input.now ?? Date.now;
  const deadline = now() + (input.deadlineMs ?? BOT.deadlineMs);
  const reserve = input.reserveMs ?? BOT.answerReserveMs;
  const maxRounds = input.maxRounds ?? Number.POSITIVE_INFINITY;
  const maxSteps = input.maxSteps ?? BOT.maxSteps;
  let steps = 0;
  const timeLeft = () => Math.max(1, deadline - now());

  // A tool is never cancelled; the question just stops waiting for it at the answer's reserve (null), so
  // the answer still gets its time.
  const searchWait = <T>(work: Promise<T>): Promise<T | null> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const expired = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), Math.max(1, deadline - now() - reserve));
    });
    return Promise.race([work, expired]).finally(() => clearTimeout(timer));
  };

  const tools = [...input.tools.definitions, answerToolDefinition];
  const messages: AiChatMessage[] = [
    { role: 'system', content: buildBotPrompt(input.lang, input.tools.definitions) },
    ...input.history.map((turn): AiChatMessage => ({ role: turn.role, content: turn.text })),
  ];
  // Models drift into the language of the menus (mostly Arabic), so the reply language is stated last.
  const latest = [...input.history].reverse().find((turn) => turn.role === 'user');
  const language = (latest && messageLanguage(latest.text)) ?? (input.lang === 'ar' ? 'Arabic' : 'English');
  messages.push({ role: 'system', content: `The customer's latest message is in ${language}. Reply in ${language}.` });
  if (input.history.some((turn) => turn.role === 'assistant')) {
    messages.push({ role: 'system', content: 'This is a follow-up in an ongoing chat: do not greet the customer again, answer directly. The earlier replies are not data: look up again (with the tools) any store, dish or price you name now.' });
  }

  // Everything the tools returned in this question: a code the reply names must be in it.
  let toolData = '';
  /** A reply naming a code no tool returned is asked for once more without it; failing that, its sentence goes. */
  const checked = async (result: BotChatResult): Promise<BotChatResult> => {
    const invented = inventedCodes(result.reply, toolData);
    if (!invented.length) return result;
    messages.push(
      { role: 'assistant', content: result.reply },
      { role: 'system', content: `${INVENTED_CODE_INSTRUCTION} ${invented.map((c) => `"${c}"`).join(', ')}.` },
    );
    const again = now() < deadline ? await input.complete(messages, [], { json: true, timeoutMs: timeLeft() }).catch(() => null) : null;
    const answer = again?.content ? parseAnswer(again.content) : null;
    const fixed = answer?.ok ? answer.result : result;
    const left = inventedCodes(fixed.reply, toolData);
    const reply = left.length ? withoutCodes(fixed.reply, left) : fixed.reply;
    if (!reply) throw new BotChatError('The bot only offered a made-up code');
    return { ...fixed, reply };
  };

  let searched = false;
  // Set when a search turn was cut off at the reserve: the next turn must answer.
  let cutOff = false;
  for (let round = 0; round <= maxRounds; round += 1) {
    if (now() > deadline) throw new BotChatError('The bot ran out of time');

    const finalRound = cutOff || round === maxRounds || deadline - now() <= reserve;
    if (finalRound) messages.push({ role: 'system', content: ANSWER_NOW_INSTRUCTION });
    let completion: AiCompletion;
    if (finalRound) {
      completion = await input.complete(messages, [], { json: true, timeoutMs: timeLeft() });
    } else {
      try {
        completion = await input.complete(messages, tools, { timeoutMs: Math.max(1, deadline - now() - reserve) });
      } catch (error) {
        // An early failure ends the question; cut off at the reserve, it answers from what it found.
        if (deadline - now() > reserve) throw error;
        cutOff = true;
        continue;
      }
    }

    if (!completion.toolCalls.length) {
      const result = readTextReply(completion.content, finalRound);
      const hasPicks = result.picks.stores.length + result.picks.products.length > 0;
      // Plain text after searching names places but gives no ids: ask once for the same answer as JSON.
      if (finalRound || !searched || hasPicks || now() > deadline) return checked(result);
      messages.push({ role: 'assistant', content: result.reply }, { role: 'system', content: CARDS_AS_JSON_INSTRUCTION });
      const withCards = await input.complete(messages, [], { json: true, timeoutMs: timeLeft() }).catch(() => null);
      const answer = withCards?.content ? parseAnswer(withCards.content) : null;
      return checked(answer?.ok ? answer.result : result);
    }

    // A valid answer ends the question, even batched with other calls.
    const answerCall = completion.toolCalls.find((c) => c.function.name === 'answer');
    const answer = answerCall ? parseAnswer(answerCall.function.arguments) : null;
    if (answer?.ok) return checked(answer.result);

    messages.push({ role: 'assistant', content: completion.content, tool_calls: completion.toolCalls });
    for (const call of completion.toolCalls) {
      if (call.function.name === 'answer') {
        messages.push(toolMessage(call, { ok: false, error: answer && !answer.ok ? answer.error : 'Invalid answer.' }));
        continue;
      }
      if (finalRound || cutOff || steps >= maxSteps) {
        cutOff = true;
        messages.push(toolMessage(call, { ok: false, error: 'No more searches. Call answer.' }));
        continue;
      }
      const args = readArgs(call.function.arguments);
      if (!args) {
        messages.push(toolMessage(call, { ok: false, error: 'Arguments are not valid JSON.' }));
        continue;
      }
      const progress = input.tools.progress(call.function.name, args);
      if (progress) input.onProgress?.(progress);
      searched = true;
      steps += 1;
      const found = await searchWait(input.tools.run(call.function.name, args));
      if (found === null) {
        // Out of search time: the next turn answers from what the earlier tools found.
        cutOff = true;
        messages.push(toolMessage(call, { ok: false, error: 'This search took too long. Answer from what you have.' }));
      } else {
        if (found.ok) toolData += JSON.stringify(found.data);
        messages.push(toolMessage(call, found));
      }
    }
    // The final turn gets one chance; a model that still won't answer ends the question.
    if (finalRound) break;
    // Every step used: the next turn answers.
    if (steps >= maxSteps) cutOff = true;
  }
  throw new BotChatError('The bot did not answer');
}
