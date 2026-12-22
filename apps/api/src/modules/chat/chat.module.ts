import { Module } from '@nestjs/common';
import { OrdersModule } from '../orders/orders.module.js';
import { UploadsModule } from '../uploads/uploads.module.js';
import { UsersModule } from '../users/users.module.js';
import { AdminChatAutoRepliesController, AdminChatController, AdminFaqsController, ChatController, FaqsController } from './chat.controller.js';
import { ChatService } from './chat.service.js';

/** The live support chat and أسئلة بتتكرر (L12 #15). Orders for the live socket, users for who may read it (A1). */
@Module({ imports: [OrdersModule, UsersModule, UploadsModule], controllers: [ChatController, FaqsController, AdminChatController, AdminChatAutoRepliesController, AdminFaqsController], providers: [ChatService] })
export class ChatModule {}
