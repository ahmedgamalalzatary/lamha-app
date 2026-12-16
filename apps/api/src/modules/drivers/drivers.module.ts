import { Module } from '@nestjs/common';
import { OrderChatModule } from '../order-chat/order-chat.module.js';
import { OrdersModule } from '../orders/orders.module.js';
import { UsersModule } from '../users/users.module.js';
import { DriverMoneyService } from './driver-money.service.js';
import { DriverSettingsService } from './driver-settings.service.js';
import { AdminDriverSettingsController, AdminDriversController, AdminOrderDriverController, DriverController } from './drivers.controller.js';
import { DriversService } from './drivers.service.js';

@Module({
  // Orders for the live socket (offers to every delivery man, changes to the store).
  imports: [UsersModule, OrdersModule, OrderChatModule],
  controllers: [DriverController, AdminDriversController, AdminOrderDriverController, AdminDriverSettingsController],
  providers: [DriversService, DriverSettingsService, DriverMoneyService],
})
export class DriversModule {}
