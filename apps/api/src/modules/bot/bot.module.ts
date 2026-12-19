import { Module } from '@nestjs/common';
import { AddressesModule } from '../addresses/addresses.module.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import { FavoritesModule } from '../favorites/favorites.module.js';
import { OrdersModule } from '../orders/orders.module.js';
import { AdminBotController } from './admin-bot.controller.js';
import { BotController } from './bot.controller.js';
import { BotModel } from './bot-model.js';
import { BotRepository } from './bot.repository.js';
import { BotService } from './bot.service.js';

/** مساعد وصّل (item 1): the customer's AI chat, built like capellastore's "Ask Capella". */
@Module({
  imports: [CatalogModule, AddressesModule, FavoritesModule, OrdersModule],
  controllers: [BotController, AdminBotController],
  providers: [BotModel, BotRepository, BotService],
})
export class BotModule {}
