import { Body, Controller, HttpStatus, Injectable, Post, Req, Res, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { BOT, BOT_STREAM_TYPE, type BotStreamLine, botTurnsProblem } from '@tawsela/shared';
import type { Request, Response } from 'express';
import { ApiException } from '../../common/api-exception.js';
import { type AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { BotQuestionDto } from './dto/bot.dto.js';
import { type BotAsk, BotFailed, BotService } from './bot.service.js';

/** The burst limit counts each customer, not each address: a family behind one router is several customers. */
@Injectable()
class PerCustomerThrottler extends ThrottlerGuard {
  protected override async getTracker(req: Record<string, unknown>): Promise<string> {
    const user = req.user as AuthUser | undefined;
    return user ? `bot:${user.id}` : String(req.ip);
  }
}

/**
 * `/v1/me/bot`: مساعد وصّل (item 1), customers only. The app sends the whole chat each time (the server
 * keeps none of it). With `Accept: application/x-ndjson` the answer streams: one JSON object a line,
 * the steps while the bot works, then the answer or `{ type: 'error' }`. Refusals come before any line,
 * as plain JSON errors: 400 BOT_MESSAGES, 503 BOT_OFF, 429 BOT_DAILY_LIMIT; a failed answer is 502
 * BOT_FAILED and is not counted.
 */
@ApiTags('me')
@ApiBearerAuth()
@Roles('customer')
@Controller('me/bot')
export class BotController {
  constructor(private readonly bot: BotService) {}

  @UseGuards(PerCustomerThrottler)
  @Throttle({ default: { limit: BOT.perMinute, ttl: 60_000 } })
  @Post()
  @ApiOperation({ summary: "One question to مساعد وصّل, with the chat so far; the reply comes with store and dish cards" })
  async ask(@CurrentUser() me: AuthUser, @Body() body: BotQuestionDto, @Req() req: Request, @Res() res: Response): Promise<void> {
    const problem = botTurnsProblem(body.messages);
    if (problem) throw new ApiException(HttpStatus.BAD_REQUEST, 'BOT_MESSAGES', `The chat is not right (${problem})`);
    const ask: BotAsk = {
      userId: me.id,
      messages: body.messages.map((m) => ({ role: m.role, text: m.text.trim() })),
      lang: body.lang ?? 'ar',
      addressId: body.addressId,
      zoneId: body.zoneId,
    };
    const ticket = await this.bot.open(ask);
    res.set('Cache-Control', 'no-store');

    if (!(req.get('accept') ?? '').includes(BOT_STREAM_TYPE)) {
      try {
        res.status(HttpStatus.CREATED).json(await this.bot.answer(ask, ticket));
      } catch (error) {
        if (!(error instanceof BotFailed)) throw error;
        throw new ApiException(HttpStatus.BAD_GATEWAY, 'BOT_FAILED', 'The assistant could not answer right now');
      }
      return;
    }

    // nginx must pass each line on at once, not hold the answer back.
    res.status(HttpStatus.OK).set({ 'Content-Type': `${BOT_STREAM_TYPE}; charset=utf-8`, 'X-Accel-Buffering': 'no' });
    res.flushHeaders();
    const write = (line: BotStreamLine) => {
      if (!res.writableEnded && !res.destroyed) res.write(`${JSON.stringify(line)}\n`);
    };
    try {
      write({ type: 'answer', ...(await this.bot.answer(ask, ticket, (progress) => write({ type: 'progress', ...progress }))) });
    } catch (error) {
      // The status is already sent, so a failure is told in the last line.
      write({ type: 'error', code: 'BOT_FAILED' });
      if (!(error instanceof BotFailed)) console.error('The assistant stream failed', error);
    }
    res.end();
  }
}
