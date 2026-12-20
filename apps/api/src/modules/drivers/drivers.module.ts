import { Module } from '@nestjs/common';
import { OrderChatModule } from '../order-chat/order-chat.module.js';
import { OrdersModule } from '../orders/orders.module.js';
import { UploadsModule } from '../uploads/uploads.module.js';
import { UsersModule } from '../users/users.module.js';
import { WalletModule } from '../wallet/wallet.module.js';
import { AdminDriverDocumentsController } from './driver-documents.controller.js';
import { DriverDocumentsService } from './driver-documents.service.js';
import { DriverMoneyService } from './driver-money.service.js';
import { DriverSettingsService } from './driver-settings.service.js';
import { AdminDriverSettingsController, AdminDriversController, AdminOrderDriverController, DriverController } from './drivers.controller.js';
import { DriversService } from './drivers.service.js';

@Module({
  // Orders for the live socket (offers to every delivery man, changes to the store).
  imports: [UsersModule, OrdersModule, OrderChatModule, UploadsModule, WalletModule],
  controllers: [DriverController, AdminDriversController, AdminOrderDriverController, AdminDriverSettingsController, AdminDriverDocumentsController],
  providers: [DriversService, DriverSettingsService, DriverMoneyService, DriverDocumentsService],
})
export class DriversModule {}
