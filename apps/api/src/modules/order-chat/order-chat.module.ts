import { Module } from '@nestjs/common';
import { OrdersModule } from '../orders/orders.module.js';
import { AdminOrderChatController, OrderChatController } from './order-chat.controller.js';
import { OrderChatService } from './order-chat.service.js';

/** محادثة المندوب والعميل (B3). Orders for the live socket; exported for the driver's routes. */
@Module({ imports: [OrdersModule], controllers: [OrderChatController, AdminOrderChatController], providers: [OrderChatService], exports: [OrderChatService] })
export class OrderChatModule {}
