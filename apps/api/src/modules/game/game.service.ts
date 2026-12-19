import { HttpStatus, Injectable } from '@nestjs/common';
import { users } from '@tawsela/db';
import {
  cairoDay,
  GAME,
  type GameBagResult,
  gameMap,
  gamePathProblem,
  type GameSolveInput,
  gameWeekDays,
  gameWeekStart,
  type MyGame,
  pickGamePrize,
} from '@tawsela/shared';
import { eq } from 'drizzle-orm';
import { ApiException } from '../../common/api-exception.js';
import { type Db, InjectDb } from '../../core/db/db.module.js';
import { PointsService } from '../points/points.service.js';
import { WalletService } from '../wallet/wallet.service.js';
import { GameRepository } from './game.repository.js';

/** The line the prize shows in نقاطي or حركة المحفظة. */
const PRIZE_NOTE = 'كيس المفاجأة من وصّلها';

/**
 * وصّلها (item 3): today's map, the week's stamps, and the bag. The server checks every route
 * (the same map for everyone on a Cairo day) and gives one bag a customer a week.
 */
@Injectable()
export class GameService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly repo: GameRepository,
    private readonly points: PointsService,
    private readonly wallet: WalletService,
  ) {}

  async mine(userId: number): Promise<MyGame> {
    const settings = await this.repo.settings();
    const today = cairoDay(new Date());
    const start = gameWeekStart(today);
    const [stamps, bag, ordered] = await Promise.all([
      this.repo.stamps(userId, gameWeekDays(today)),
      this.repo.bag(userId, start),
      settings.needsOrder ? this.repo.ordered(userId, start) : Promise.resolve(false),
    ]);
    return {
      enabled: settings.enabled,
      today,
      map: settings.enabled ? gameMap(today) : null,
      week: { start, stamps, stampsNeeded: settings.stampsNeeded, needsOrder: settings.needsOrder, ordered, bag },
    };
  }

  /** Stamps today when the route fills today's map: 503 GAME_OFF, 409 GAME_DAY_OVER, 400 GAME_PATH. */
  async solve(userId: number, input: GameSolveInput): Promise<MyGame> {
    await this.on();
    const today = cairoDay(new Date());
    if (input.day !== today) throw new ApiException(HttpStatus.CONFLICT, 'GAME_DAY_OVER', "Only today's map counts");
    const problem = gamePathProblem(gameMap(today), input.path);
    if (problem) throw new ApiException(HttpStatus.BAD_REQUEST, 'GAME_PATH', `The route does not finish the map (${problem})`);
    await this.repo.stamp(userId, today, Math.min(input.seconds, GAME.secondsMax));
    return this.mine(userId);
  }

  /**
   * Opens this week's bag: 409 GAME_BAG_LOCKED without enough stamps (or the order it needs),
   * 409 GAME_BAG_TAKEN once opened. The customer's row is locked, so two taps give one prize.
   */
  async openBag(userId: number): Promise<GameBagResult> {
    const settings = await this.on();
    const today = cairoDay(new Date());
    const week = gameWeekStart(today);
    const prize = await this.db.transaction(async (tx) => {
      await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for('update');
      if (await this.repo.bagTaken(tx, userId, week)) throw new ApiException(HttpStatus.CONFLICT, 'GAME_BAG_TAKEN', "This week's bag is already open");
      const stamps = await this.repo.stamps(userId, gameWeekDays(today), tx);
      const ready = stamps.length >= settings.stampsNeeded && (!settings.needsOrder || (await this.repo.ordered(userId, week, tx)));
      if (!ready) throw new ApiException(HttpStatus.CONFLICT, 'GAME_BAG_LOCKED', 'Not enough stamps this week yet');
      const won = pickGamePrize(settings.prizes, Math.random());
      await this.repo.addBag(tx, userId, week, won);
      if (won.kind === 'points') await this.points.gamePrize(tx, userId, won.amount, PRIZE_NOTE);
      else await this.wallet.gamePrize(tx, userId, won.amount, PRIZE_NOTE);
      return won;
    });
    return { prize, game: await this.mine(userId) };
  }

  private async on() {
    const settings = await this.repo.settings();
    if (!settings.enabled) throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, 'GAME_OFF', 'وصّلها is off');
    return settings;
  }
}
