import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseIntPipe, Patch, Post, Put, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type AdminChat, type AdminChatThread, type AdminFaq, CATALOG, type ChatAutoReplies, type ChatAbout, type ChatAboutSent, type ChatMessage, type ChatUnread, type CustomerChat, type Faq, type UploadedImage } from '@tawsela/shared';
import { ApiException } from '../../common/api-exception.js';
import { UploadsService } from '../uploads/uploads.service.js';
import { type AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { GuestAllowed } from '../../common/decorators/public.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { AuditService } from '../audit/audit.service.js';
import { ChatService } from './chat.service.js';
import { ChatAboutDto, ChatAboutQuery, ChatAutoRepliesDto, ChatMessageDto, ChatPageQuery, ChatReplyDto, ChatsQuery, ChatStatusDto, FaqDto, FaqOrderDto, FaqPatchDto } from './dto/chat.dto.js';
import { Permission } from '../../common/decorators/permission.decorator.js';

/** كلّم الدعم (L12 #15): the account's own thread. Customers, stores ("احصل على مساعدة") and drivers (B1). */
@ApiTags('support')
@ApiBearerAuth()
@Roles('customer', 'partner', 'driver')
@Controller('me/support/chat')
export class ChatController {
  constructor(private readonly chat: ChatService) {}

  @Get()
  @ApiOperation({ summary: 'The thread, newest messages first, 50 a page; empty and open before the first message' })
  thread(@CurrentUser() me: AuthUser, @Query() query: ChatPageQuery): Promise<CustomerChat> {
    return this.chat.customerChat(me.id, query.before);
  }

  @Post('messages')
  @ApiOperation({ summary: "Words, up to 3 photos, or both; optionally one of their orders (a store: one of its store's; a driver: one he carries). Opens a closed thread again" })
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

/**
 * The support inbox (L12 #15): the dashboard's المحادثات and the admin app's الدعم. B1: customers'
 * (and stores') threads and drivers' threads are two sides, each opened by its own keys; a thread of
 * the other side answers 403.
 */
@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin')
@Controller('admin/support/chats')
export class AdminChatController {
  constructor(
    private readonly chat: ChatService,
    private readonly uploads: UploadsService,
  ) {}

  @Get()
  @ApiOperation({ summary: "Open (default) or closed threads of one side (party) or of every side the account may read, the latest message first, 50 a page (offset)" })
  @Permission('chats.customers.read', 'chats.drivers.read')
  inbox(@CurrentUser() me: AuthUser, @Query() query: ChatsQuery): Promise<AdminChat[]> {
    return this.chat.inbox(me, query.status ?? 'open', query.offset ?? 0, query.party);
  }

  @Get('unread')
  @ApiOperation({ summary: 'Threads with unread messages, per side the account may read (the tabs\' badges)' })
  @Permission('chats.customers.read', 'chats.drivers.read')
  unread(@CurrentUser() me: AuthUser): Promise<ChatUnread> {
    return this.chat.unread(me);
  }

  /** One photo for an answer (B1), kept private like the customer's: send its path in the answer's photos. */
  @Post('photos')
  @Permission('chats.customers.reply', 'chats.drivers.reply')
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', properties: { image: { type: 'string', format: 'binary' } } } })
  @UseInterceptors(
    FileInterceptor('image', {
      limits: { fileSize: CATALOG.uploadMaxBytes, files: 1 },
      fileFilter: (_req, file, done) => done(null, /^image\/(jpeg|png|webp)$/.test(file.mimetype)),
    }),
  )
  photo(@UploadedFile() file?: { buffer: Buffer }): Promise<UploadedImage> {
    if (!file) throw new ApiException(HttpStatus.BAD_REQUEST, 'IMAGE_INVALID', 'Add a photo (JPEG, PNG or WebP) in the image field');
    return this.uploads.saveImage(file.buffer, 'requests');
  }

  @Get('about')
  @ApiOperation({ summary: "Who and which order, before the team writes first about it: the order's customer, its store's partner or its driver, and their thread (null before any)" })
  @Permission('chats.customers.read', 'chats.drivers.read')
  about(@CurrentUser() me: AuthUser, @Query() query: ChatAboutQuery): Promise<ChatAbout> {
    return this.chat.about(me, query.user, query.order);
  }

  @Post('about')
  @ApiOperation({ summary: "The team writes first about an order, in that person's one thread (made when missing); the message carries the order and the person is pushed" })
  @Permission('chats.customers.reply', 'chats.drivers.reply')
  writeAbout(@CurrentUser() me: AuthUser, @Body() body: ChatAboutDto): Promise<ChatAboutSent> {
    return this.chat.writeAbout(me, body);
  }

  @Get(':id')
  @Permission('chats.customers.read', 'chats.drivers.read')
  thread(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number, @Query() query: ChatPageQuery): Promise<AdminChatThread> {
    return this.chat.thread(me, id, query.before);
  }

  @Post(':id/messages')
  @ApiOperation({ summary: 'Answer in words, up to 3 photos, or both; the account is pushed. Opens a closed thread again' })
  @Permission('chats.customers.reply', 'chats.drivers.reply')
  reply(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() body: ChatReplyDto): Promise<ChatMessage> {
    return this.chat.reply(me, id, body);
  }

  @Post(':id/read')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Permission('chats.customers.read', 'chats.drivers.read')
  read(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number): Promise<void> {
    return this.chat.adminRead(me, id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Close (solved) or open again' })
  @Permission('chats.status')
  setStatus(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() body: ChatStatusDto): Promise<AdminChat> {
    return this.chat.setStatus(me, id, body.status);
  }
}

/** الإعدادات › الرد التلقائي (owner 2026-12-22): every save is in سجل التغييرات. */
@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin')
@Controller('admin/support/auto-replies')
export class AdminChatAutoRepliesController {
  constructor(
    private readonly chat: ChatService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @Permission('chat_auto_reply.read')
  list(): Promise<ChatAutoReplies> {
    return this.chat.autoReplies();
  }

  @Put()
  @ApiOperation({ summary: "Both sides' text and switch; a side switched on answers the first message of each new conversation once" })
  @Permission('chat_auto_reply.update')
  async save(@CurrentUser() me: AuthUser, @Body() body: ChatAutoRepliesDto): Promise<ChatAutoReplies> {
    const before = await this.chat.autoReplies();
    const after = await this.chat.setAutoReplies({ customer: body.customer, driver: body.driver });
    await this.audit.record(me.id, 'settings.chat_auto_reply', { type: 'settings', id: 0, name: 'الرد التلقائي' }, { before, after });
    return after;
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
