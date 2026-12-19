import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { BOT, type BotAnswer, type BotProgress, type BotTurn, cairoDay } from '@tawsela/shared';
import { ApiException } from '../../common/api-exception.js';
import { AddressesService } from '../addresses/addresses.service.js';
import { CatalogService } from '../catalog/catalog.service.js';
import { AiProviderError } from './ai-provider.js';
import { BotChatError, runBotChat } from './bot-chat.js';
import { BotModel } from './bot-model.js';
import { BotRepository } from './bot.repository.js';
import { WassalBotTools } from './bot-tools.js';

export interface BotAsk {
  userId: number;
  messages: BotTurn[];
  lang: 'ar' | 'en';
  addressId?: number;
  zoneId?: number;
}

/** A question that took one of today's: answer it, or give it back. */
export interface BotTicket {
  day: string;
}

/** The bot failed after its checks: the endpoint answers 502 BOT_FAILED (or its stream's last line says so). */
export class BotFailed extends Error {}

/** مساعد وصّل (item 1): the checks, then one question through the AI with the customer's tools. */
@Injectable()
export class BotService {
  private readonly log = new Logger('Bot');

  constructor(
    private readonly model: BotModel,
    private readonly repo: BotRepository,
    private readonly catalog: CatalogService,
    private readonly addresses: AddressesService,
  ) {}

  /**
   * Everything that can refuse a question, before anything is streamed: the bot is on, the address is
   * the customer's, and one of today's questions is left (taken here).
   */
  async open(ask: BotAsk): Promise<BotTicket> {
    const settings = await this.repo.settings();
    if (!this.model.enabled() || !settings.enabled) throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, 'BOT_OFF', 'The assistant is not available');
    if (ask.addressId !== undefined) await this.addresses.findOf(ask.userId, ask.addressId);
    const day = cairoDay(new Date());
    if (!(await this.repo.take(ask.userId, day, settings.dailyLimit))) {
      throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, 'BOT_DAILY_LIMIT', "Today's questions are used up", { limit: settings.dailyLimit });
    }
    return { day };
  }

  /** The answer with its live cards. A failure gives the question back and throws BotFailed. */
  async answer(ask: BotAsk, ticket: BotTicket, onProgress?: (progress: BotProgress) => void): Promise<BotAnswer> {
    const where = ask.addressId !== undefined ? { addressId: ask.addressId } : { zoneId: ask.zoneId };
    const tools = new WassalBotTools(this.catalog, ask.userId, where);
    try {
      const result = await runBotChat({
        lang: ask.lang,
        history: ask.messages.slice(-BOT.turnsSent),
        complete: (messages, defs, options) => this.model.complete(messages, defs, options),
        tools,
        onProgress,
      });
      return { reply: result.reply, ...tools.cards(result.picks), followUps: result.followUps, support: result.support };
    } catch (error) {
      await this.repo.giveBack(ask.userId, ticket.day);
      // Our own words only (a status or a reason), never the provider's body: safe to log.
      if (error instanceof AiProviderError || error instanceof BotChatError) {
        this.log.warn(`The assistant failed: ${error.message}`);
        throw new BotFailed(error.message);
      }
      throw error;
    }
  }
}
