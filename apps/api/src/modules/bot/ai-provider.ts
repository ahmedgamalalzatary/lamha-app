import { randomUUID } from 'node:crypto';

/**
 * مساعد وصّل's AI (item 1), ported from capellastore's: any provider speaking the OpenAI-style chat
 * completions API with tool calling. Wassal uses capella's Xiaomi MiMo account [Owner, 2026-12-19].
 */

export interface AiProviderConfig {
  baseUrl: string;
  /** null for a provider that takes no key, such as a self-hosted model. */
  apiKey: string | null;
  model: string;
  timeoutMs: number;
  /** For thinking models that accept `thinking.type` (MiMo thinks unless told not to, which slows replies). Unset sends nothing. */
  thinking?: 'enabled' | 'disabled';
}

export interface AiToolCall {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}

export type AiChatMessage =
  | { role: 'system'; content: string }
  | { role: 'user'; content: string }
  | { role: 'assistant'; content: string | null; tool_calls?: AiToolCall[] }
  | { role: 'tool'; tool_call_id: string; content: string };

export interface AiToolDefinition {
  type: 'function';
  function: { name: string; description: string; parameters: { type: 'object' } & Record<string, unknown> };
}

export interface AiCompletion {
  content: string | null;
  toolCalls: AiToolCall[];
  finishReason: string | null;
}

export class AiProviderError extends Error {
  readonly status?: number;

  constructor(message: string, options?: ErrorOptions & { status?: number }) {
    super(message, options);
    this.name = 'AiProviderError';
    this.status = options?.status;
  }
}

const DEFAULT_TIMEOUT_MS = 30_000;

/** The settings; null keeps the bot off (no usable base URL or model), so the endpoint says so instead of failing. */
export function readAiProviderConfig(env: Record<string, string | undefined>): AiProviderConfig | null {
  const rawBaseUrl = env.AI_BASE_URL?.trim();
  const model = env.AI_MODEL?.trim();
  if (!rawBaseUrl || !model) return null;
  let url: URL;
  try {
    url = new URL(rawBaseUrl);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  const timeout = Number(env.AI_TIMEOUT_MS);
  const thinking = env.AI_THINKING?.trim().toLowerCase();
  return {
    baseUrl: rawBaseUrl.replace(/\/+$/, ''),
    apiKey: env.AI_API_KEY?.trim() || null,
    model,
    timeoutMs: Number.isInteger(timeout) && timeout > 0 ? timeout : DEFAULT_TIMEOUT_MS,
    ...(thinking === 'enabled' || thinking === 'disabled' ? { thinking } : {}),
  };
}

/** Statuses a retry cannot fix, worded for whoever reads the logs. */
const REFUSAL_REASONS: Record<number, string> = {
  401: 'the AI key was rejected',
  402: 'the AI account has no credit',
  403: 'the AI key or region was blocked',
  404: 'the AI address or model was not found',
  421: "the AI's content filter blocked the message",
};

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

const isToolCall = (value: unknown): value is AiToolCall =>
  isRecord(value) &&
  typeof value.id === 'string' &&
  value.type === 'function' &&
  isRecord(value.function) &&
  typeof value.function.name === 'string' &&
  typeof value.function.arguments === 'string';

const TEXT_TOOL_CALL = /<tool_call>\s*<function=([\w.-]+)>([\s\S]*?)<\/function>\s*<\/tool_call>/g;
const TEXT_PARAMETER = /<parameter=([\w.-]+)>([\s\S]*?)<\/parameter>/g;

function textParameterValue(raw: string): unknown {
  const value = raw.trim();
  if (value.startsWith('[') || value.startsWith('{')) {
    try {
      return JSON.parse(value);
    } catch {
      // Not JSON after all; keep the text.
    }
  }
  return value;
}

/**
 * MiMo sometimes writes tool calls into the text in its own format instead of the structured field
 * (`<tool_call><function=answer><parameter=reply>…</parameter></function></tool_call>`); they are read
 * back into ordinary tool calls, and the rest stays as the content.
 */
function extractTextToolCalls(content: string): { toolCalls: AiToolCall[]; content: string | null } {
  const toolCalls: AiToolCall[] = [];
  for (const match of content.matchAll(TEXT_TOOL_CALL)) {
    const args: Record<string, unknown> = {};
    for (const parameter of match[2]!.matchAll(TEXT_PARAMETER)) args[parameter[1]!] = textParameterValue(parameter[2]!);
    toolCalls.push({ id: `text_call_${randomUUID()}`, type: 'function', function: { name: match[1]!, arguments: JSON.stringify(args) } });
  }
  const rest = content.replace(TEXT_TOOL_CALL, '').trim();
  return { toolCalls, content: rest || null };
}

function parseCompletion(body: unknown): AiCompletion {
  const choice = isRecord(body) && Array.isArray(body.choices) ? (body.choices[0] as unknown) : undefined;
  const message = isRecord(choice) ? choice.message : undefined;
  if (!isRecord(message)) throw new AiProviderError('AI provider returned an invalid response');
  const content = message.content ?? null;
  if (content !== null && typeof content !== 'string') throw new AiProviderError('AI provider returned an invalid response');
  const rawToolCalls = message.tool_calls ?? [];
  if (!Array.isArray(rawToolCalls) || !rawToolCalls.every(isToolCall)) throw new AiProviderError('AI provider returned an invalid response');
  const finishReason = isRecord(choice) && typeof choice.finish_reason === 'string' ? choice.finish_reason : null;
  if (rawToolCalls.length === 0 && content?.includes('<tool_call>')) return { ...extractTextToolCalls(content), finishReason };
  return { content, toolCalls: rawToolCalls, finishReason };
}

export async function createChatCompletion(input: {
  config: AiProviderConfig;
  messages: AiChatMessage[];
  tools?: AiToolDefinition[];
  /** Ask for a JSON object reply (`response_format: json_object`). */
  json?: boolean;
  /** This call's own limit, such as the time left for the question; the configured one still applies when shorter. */
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}): Promise<AiCompletion> {
  const { config } = input;
  const tools = input.tools ?? [];
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (config.apiKey) headers.authorization = `Bearer ${config.apiKey}`;

  const timeoutMs = Math.max(1, Math.min(config.timeoutMs, input.timeoutMs ?? config.timeoutMs));
  const signal = AbortSignal.timeout(timeoutMs);
  let response: Response;
  try {
    response = await (input.fetchImpl ?? fetch)(`${config.baseUrl}/chat/completions`, {
      method: 'POST',
      signal,
      headers,
      body: JSON.stringify({
        model: config.model,
        messages: input.messages,
        ...(tools.length > 0 ? { tools, tool_choice: 'auto' } : {}),
        ...(input.json ? { response_format: { type: 'json_object' } } : {}),
        ...(config.thinking ? { thinking: { type: config.thinking } } : {}),
      }),
    });
  } catch (error) {
    if (signal.aborted) throw new AiProviderError('AI provider request timed out', { cause: error });
    throw new AiProviderError('AI provider request failed', { cause: error });
  }

  // The body is never put in the message: some providers repeat the key back in their error text.
  if (!response.ok) {
    const reason = REFUSAL_REASONS[response.status];
    throw new AiProviderError(`AI provider request failed with status ${response.status}${reason ? ` (${reason})` : ''}`, { status: response.status });
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch (error) {
    if (signal.aborted) throw new AiProviderError('AI provider request timed out', { cause: error });
    throw new AiProviderError('AI provider returned an invalid response', { cause: error });
  }
  return parseCompletion(body);
}
