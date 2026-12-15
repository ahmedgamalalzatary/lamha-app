import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseIntPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AdminChat, AdminChatThread, AdminFaq, ChatMessage, CustomerChat, Faq } from '@tawsela/shared';
import { type AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { GuestAllowed } from '../../common/decorators/public.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { AuditService } from '../audit/audit.service.js';
import { ChatService } from './chat.service.js';
import { ChatMessageDto, ChatPageQuery, ChatReplyDto, ChatsQuery, ChatStatusDto, FaqDto, FaqOrderDto, FaqPatchDto } from './dto/chat.dto.js';
import { Permission } from '../../common/decorators/permission.decorator.js';

/** كلّم الدعم (L12 #15): the account's own thread. Customers, and stores ("احصل على مساعدة"). */
@ApiTags('support')
@ApiBearerAuth()
@Roles('customer', 'partner')
@Controller('me/support/chat')
export class ChatController {
  constructor(private readonly chat: ChatService) {}

  @Get()
  @ApiOperation({ summary: 'The thread, newest messages first, 50 a page; empty and open before the first message' })
  thread(@CurrentUser() me: AuthUser, @Query() query: ChatPageQuery): Promise<CustomerChat> {
    return this.chat.customerChat(me.id, query.before);
  }

  @Post('messages')
  @ApiOperation({ summary: "Words, up to 3 photos, or both; optionally one of their orders (a store: one of its store's). Opens a closed thread again" })
  send(@CurrentUser() me: AuthUser, @Body() body: ChatMessageDto): Promise<ChatMessage> {
    return this.chat.send(me, body);
  }

  @Post('read')
  @HttpCode(HttpStatus.NO_CONTENT)
  read(@CurrentUser() me: AuthUser): Promise<void> {
    return this.chat.customerRead(me.id);
  }
}

/** أسئلة بتتكرر as the app shows them: anyone, guests too. */
@GuestAllowed()
@ApiTags('support')
@ApiBearerAuth()
@Controller('support/faqs')
export class FaqsController {
  constructor(private readonly chat: ChatService) {}

  @Get()
  list(): Promise<Faq[]> {
    return this.chat.faqs();
  }
}

/** The support inbox (L12 #15): the dashboard's المحادثات and the admin app's الدعم. */
@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin')
@Controller('admin/support/chats')
export class AdminChatController {
  constructor(private readonly chat: ChatService) {}

  @Get()
  @ApiOperation({ summary: 'Open (default) or closed threads, the latest message first, 50 a page (offset)' })
  @Permission('chats.customers.read')
  inbox(@Query() query: ChatsQuery): Promise<AdminChat[]> {
    return this.chat.inbox(query.status ?? 'open', query.offset ?? 0);
  }

  @Get(':id')
  @Permission('chats.customers.read')
  thread(@Param('id', ParseIntPipe) id: number, @Query() query: ChatPageQuery): Promise<AdminChatThread> {
    return this.chat.thread(id, query.before);
  }

  @Post(':id/messages')
  @ApiOperation({ summary: 'Answer in words; the customer is pushed. Opens a closed thread again' })
  @Permission('chats.customers.reply')
  reply(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() body: ChatReplyDto): Promise<ChatMessage> {
    return this.chat.reply(me.id, id, body.text);
  }

  @Post(':id/read')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Permission('chats.customers.read')
  read(@Param('id', ParseIntPipe) id: number): Promise<void> {
    return this.chat.adminRead(id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Close (solved) or open again' })
  @Permission('chats.status')
  setStatus(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() body: ChatStatusDto): Promise<AdminChat> {
    return this.chat.setStatus(me.id, id, body.status);
  }
}

/** الإعدادات › الأسئلة المتكررة: every change is in سجل التغييرات. */
@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin')
@Controller('admin/faqs')
export class AdminFaqsController {
  constructor(
    private readonly chat: ChatService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @Permission('faqs.read')
  list(): Promise<AdminFaq[]> {
    return this.chat.adminFaqs();
  }

  @Post()
  @Permission('faqs.manage')
  async create(@CurrentUser() me: AuthUser, @Body() body: FaqDto): Promise<AdminFaq> {
    const faq = await this.chat.createFaq(body);
    await this.log(me.id, faq.id, { question: faq.question, answer: faq.answer, active: faq.active });
    return faq;
  }

  @Put('order')
  @Permission('faqs.manage')
  async order(@CurrentUser() me: AuthUser, @Body() body: FaqOrderDto): Promise<AdminFaq[]> {
    const list = await this.chat.orderFaqs(body.ids);
    await this.log(me.id, 0, { order: list.map((f) => f.question) });
    return list;
  }

  @Patch(':id')
  @Permission('faqs.manage')
  async update(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() body: FaqPatchDto): Promise<AdminFaq> {
    const faq = await this.chat.updateFaq(id, body);
    await this.log(me.id, id, { ...body });
    return faq;
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Permission('faqs.manage')
  async remove(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number): Promise<void> {
    const faq = await this.chat.deleteFaq(id);
    await this.log(me.id, id, { question: faq.question, deleted: true });
  }

  private log(actorId: number, id: number, details: Record<string, unknown>): Promise<void> {
    return this.audit.record(actorId, 'settings.faq', { type: 'settings', id, name: 'الأسئلة المتكررة' }, details);
  }
}
