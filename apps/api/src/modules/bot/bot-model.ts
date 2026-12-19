import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../core/config/env.js';
import { AiProviderError, createChatCompletion, readAiProviderConfig, type AiChatMessage, type AiCompletion, type AiProviderConfig, type AiToolDefinition } from './ai-provider.js';

/** مساعد وصّل's AI (item 1), from the AI_* settings. e2e tests swap it for a scripted fake. */
@Injectable()
export class BotModel {
  private readonly config: AiProviderConfig | null;

  constructor(config: ConfigService<Env, true>) {
    this.config = readAiProviderConfig({
      AI_BASE_URL: config.get('AI_BASE_URL', { infer: true }),
      AI_MODEL: config.get('AI_MODEL', { infer: true }),
      AI_API_KEY: config.get('AI_API_KEY', { infer: true }),
      AI_THINKING: config.get('AI_THINKING', { infer: true }),
      AI_TIMEOUT_MS: config.get('AI_TIMEOUT_MS', { infer: true }),
    });
  }

  /** False until the server has the AI settings. */
  enabled(): boolean {
    return this.config !== null;
  }

  complete(messages: AiChatMessage[], tools: AiToolDefinition[], options: { json?: boolean; timeoutMs: number }): Promise<AiCompletion> {
    if (!this.config) return Promise.reject(new AiProviderError('The AI is not set up'));
    return createChatCompletion({ config: this.config, messages, tools, json: options.json, timeoutMs: options.timeoutMs });
  }
}
