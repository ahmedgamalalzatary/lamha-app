import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseIntPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AdminOrderChat, OrderChat, OrderChatMessage } from '@tawsela/shared';
import { type AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Permission } from '../../common/decorators/permission.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { ChatPageQuery } from '../chat/dto/chat.dto.js';
import { OrderChatDto } from './order-chat.dto.js';
import { OrderChatService } from './order-chat.service.js';

/** محادثة المندوب (B3): the customer's side of their order's chat. The driver's is in DriverController. */
@ApiTags('orders')
@ApiBearerAuth()
@Roles('customer')
@Controller('me/orders')
export class OrderChatController {
  constructor(private readonly chat: OrderChatService) {}

  @Get(':id/chat')
  @ApiOperation({ summary: 'B3: the thread with the order\'s driver, newest first, 50 a page; open while a driver holds it until it ends' })
  thread(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number, @Query() query: ChatPageQuery): Promise<OrderChat> {
    return this.chat.thread('customer', me.id, id, query.before);
  }

  @Post(':id/chat')
  @ApiOperation({ summary: 'B3: words, up to 3 photos or a ready message; 409 ORDER_CHAT_CLOSED before a driver takes it or once it ends' })
  send(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() body: OrderChatDto): Promise<OrderChatMessage> {
    return this.chat.send('customer', me.id, id, body);
  }

  @Post(':id/chat/read')
  @HttpCode(HttpStatus.NO_CONTENT)
  read(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number): Promise<void> {
    return this.chat.read('customer', me.id, id);
  }
}

/** The order's details in the dashboard: its chat, read-only. */
@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin')
@Controller('admin/orders')
export class AdminOrderChatController {
  constructor(private readonly chat: OrderChatService) {}

  @Get(':id/chat')
  @Permission('orders.chat.read')
  @ApiOperation({ summary: 'B3: the driver–customer chat of an order, newest first, each message with its writer; reading marks nothing read' })
  thread(@Param('id', ParseIntPipe) id: number, @Query() query: ChatPageQuery): Promise<AdminOrderChat> {
    return this.chat.admin(id, query.before);
  }
}
