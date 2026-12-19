import { Module } from '@nestjs/common';
import { PointsModule } from '../points/points.module.js';
import { WalletModule } from '../wallet/wallet.module.js';
import { AdminGameController } from './admin-game.controller.js';
import { GameController } from './game.controller.js';
import { GameRepository } from './game.repository.js';
import { GameService } from './game.service.js';

/** وصّلها (item 3): the daily route puzzle, its weekly stamps and the surprise bag. */
@Module({
  imports: [PointsModule, WalletModule],
  controllers: [GameController, AdminGameController],
  providers: [GameRepository, GameService],
})
export class GameModule {}
