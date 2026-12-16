import { Module } from '@nestjs/common';
import { AddressesModule } from '../addresses/addresses.module.js';
import { CartModule } from '../cart/cart.module.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import { SettingsModule } from '../settings/settings.module.js';
import { UsersModule } from '../users/users.module.js';
import { WalletModule } from '../wallet/wallet.module.js';
import { PointsModule } from '../points/points.module.js';
import { InvitesModule } from '../invites/invites.module.js';
import { OffersModule } from '../offers/offers.module.js';
import { AdminOrdersController, AdminSendPricesController, OrdersController, PartnerOrdersController, SendController } from './orders.controller.js';
import { OrdersGateway } from './orders.gateway.js';
import { OrdersService } from './orders.service.js';
import { SendService } from './send.service.js';
import { TrackingService } from './tracking.service.js';
import { AdminAlertsService } from '../alerts/alerts.service.js';

@Module({
  // Users and Catalog for the partner store guard and the live socket's account check.
  imports: [CartModule, AddressesModule, SettingsModule, UsersModule, CatalogModule, WalletModule, PointsModule, InvitesModule, OffersModule],
  controllers: [OrdersController, PartnerOrdersController, AdminOrdersController, SendController, AdminSendPricesController],
  providers: [OrdersService, OrdersGateway, SendService, TrackingService, AdminAlertsService],
  exports: [OrdersService, OrdersGateway, TrackingService, AdminAlertsService],
})
export class OrdersModule {}
