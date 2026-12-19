import { Body, Controller, Get, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { GameBagResult, GameStatus, MyGame } from '@tawsela/shared';
import { type AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Public } from '../../common/decorators/public.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { GameSolveDto } from './dto/game.dto.js';
import { GameRepository } from './game.repository.js';
import { GameService } from './game.service.js';

/** `/v1/game`: whether وصّلها is on, for anyone (a guest sees the card and is asked to sign in). */
@ApiTags('me')
@Public()
@Controller('game')
export class GameStatusController {
  constructor(private readonly repo: GameRepository) {}

  @Get()
  @ApiOperation({ summary: 'Whether وصّلها is on' })
  async status(): Promise<GameStatus> {
    return { enabled: (await this.repo.settings()).enabled };
  }
}

/**
 * `/v1/me/game`: وصّلها (item 3), customers only. Today's map and the week's stamps; a solved route
 * stamps today; enough stamps open the week's bag. Off: `map` is null and the rest answer 503 GAME_OFF.
 */
@ApiTags('me')
@ApiBearerAuth()
@Roles('customer')
@Controller('me/game')
export class GameController {
  constructor(private readonly game: GameService) {}

  @Get()
  @ApiOperation({ summary: "Today's map, the week's stamps, and the bag once opened" })
  mine(@CurrentUser() me: AuthUser): Promise<MyGame> {
    return this.game.mine(me.id);
  }

  @Post('solve')
  @ApiOperation({ summary: "Stamps today for a route that fills today's map (400 GAME_PATH, 409 GAME_DAY_OVER)" })
  solve(@CurrentUser() me: AuthUser, @Body() body: GameSolveDto): Promise<MyGame> {
    return this.game.solve(me.id, body);
  }

  @Post('bag')
  @ApiOperation({ summary: "Opens this week's bag: one prize into the points or the wallet (409 GAME_BAG_LOCKED, GAME_BAG_TAKEN)" })
  bag(@CurrentUser() me: AuthUser): Promise<GameBagResult> {
    return this.game.openBag(me.id);
  }
}
