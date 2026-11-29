import { Module } from '@nestjs/common';
import { OrdersModule } from '../orders/orders.module.js';
import { AdminChatController, AdminFaqsController, ChatController, FaqsController } from './chat.controller.js';
import { ChatService } from './chat.service.js';

/** The live support chat and أسئلة بتتكرر (L12 #15). Orders for the live socket. */
@Module({ imports: [OrdersModule], controllers: [ChatController, FaqsController, AdminChatController, AdminFaqsController], providers: [ChatService] })
export class ChatModule {}
