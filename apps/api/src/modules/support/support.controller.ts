import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseIntPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AdminRating, AdminTicket, RatePrompt, StoreReviews, SupportPhone } from '@tawsela/shared';
import { type AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { GuestAllowed, Public } from '../../common/decorators/public.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { AuditService } from '../audit/audit.service.js';
import {
  AdminRatingsQuery,
  RatingDto,
  RatingVisibilityDto,
  ReviewReplyDto,
  ReviewReportDto,
  StoreReviewsQuery,
  SupportPhonesDto,
  TicketDto,
  TicketStatusDto,
  TicketsQuery,
} from './dto/support.dto.js';
import { SupportService } from './support.service.js';
import { Permission } from '../../common/decorators/permission.decorator.js';

/** قيّم طلبك, تقديم شكوى, تقديم مقترح and تواصل معنا (contract §8.8, §8.14). Customers only. */
@ApiTags('support')
@ApiBearerAuth()
@Roles('customer')
@Controller()
export class SupportController {
  constructor(private readonly support: SupportService) {}

  @Post('me/orders/:id/rating')
  @ApiOperation({ summary: 'Rate a delivered order once (409 ALREADY_RATED, ORDER_STATUS); 1-3 stars need a problem chip' })
  rate(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() body: RatingDto): Promise<void> {
    return this.support.rate(me.id, id, body);
  }

  @Get('me/rate-prompt')
  @ApiOperation({ summary: 'The delivered order the app asks to rate when it opens ({ order: null } for none)' })
  async prompt(@CurrentUser() me: AuthUser): Promise<{ order: RatePrompt | null }> {
    return { order: await this.support.prompt(me.id) };
  }

  @Post('me/orders/:id/rating/skip')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: '✕ on the rating popup: not asked again for this order' })
  skip(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number): Promise<void> {
    return this.support.skipPrompt(me.id, id);
  }

  @Post('catalog/reviews/:id/report')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: '"إبلاغ" on a store review (S4): once per customer, a second report changes the reason; 404 for a review not shown' })
  report(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() body: ReviewReportDto): Promise<void> {
    return this.support.report(id, me.id, body.reason);
  }

  @Post('catalog/reviews/:id/block')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: '"حظر" (S8 g): the customer stops seeing the reviews of this review\'s author; 404 for a review not shown' })
  block(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number): Promise<void> {
    return this.support.block(id, me.id);
  }

  @Post('me/tickets')
  @Roles('customer', 'driver')
  @ApiOperation({ summary: 'A complaint (general or about a past order of theirs) or a suggestion; delivery men too (§10)' })
  ticket(@CurrentUser() me: AuthUser, @Body() body: TicketDto): Promise<void> {
    return this.support.createTicket(me, body);
  }

}

/** تواصل معنا: the admin's contact numbers, open to anyone; the app and the website's support page show them (store review S2). */
@ApiTags('support')
@Public()
@Controller()
export class SupportPhonesController {
  constructor(private readonly support: SupportService) {}

  @Get('support/phones')
  @ApiOperation({ summary: "The admin's contact numbers; no sign-in needed" })
  phones(): Promise<SupportPhone[]> {
    return this.support.phones();
  }
}

/**
 * The store page's reviews (L2 #5): read by anyone the store page is open to, guests too (L8 #17), as
 * the rest of the catalog is; customers-only would turn a guest's reviews sheet into an error.
 */
@GuestAllowed()
@ApiTags('catalog')
@ApiBearerAuth()
@Controller()
export class StoreReviewsController {
  constructor(private readonly support: SupportService) {}

  @Get('catalog/stores/:id/reviews')
  @ApiOperation({ summary: "The store page's reviews (L2 #5): the stars per level, then the ones with words, newest first, 20 a page" })
  reviews(@CurrentUser() me: AuthUser | undefined, @Param('id', ParseIntPipe) id: number, @Query() query: StoreReviewsQuery): Promise<StoreReviews> {
    // A signed-in customer does not see the reviews of people they blocked (S8 g).
    return this.support.storeReviews(id, query.before, me?.id);
  }
}

/** الشكاوى والاقتراحات, the ratings and the "تواصل معنا" numbers (contract §11). */
@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin')
@Controller('admin')
export class AdminSupportController {
  constructor(
    private readonly support: SupportService,
    private readonly audit: AuditService,
  ) {}

  @Get('tickets')
  @Permission('tickets.read')
  tickets(@Query() query: TicketsQuery): Promise<AdminTicket[]> {
    return this.support.adminTickets(query);
  }

  @Post('tickets/:id/take')
  @ApiOperation({ summary: 'B2 "استلام": the ticket becomes this admin\'s; 409 TICKET_TAKEN when another has it or it is closed; logged' })
  @Permission('tickets.take')
  async take(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number): Promise<AdminTicket> {
    const before = await this.support.adminTickets({ id });
    const ticket = await this.support.takeTicket(me.id, id);
    if (before[0]?.status === 'open') await this.audit.record(me.id, 'ticket.take', { type: 'ticket', id, name: ticket.customer.name });
    return ticket;
  }

  @Post('tickets/:id/done')
  @ApiOperation({ summary: 'B2 "تم": closes a taken ticket; 409 TICKET_NOT_TAKEN for a new one; logged' })
  @Permission('tickets.done')
  async close(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number): Promise<AdminTicket> {
    const ticket = await this.support.closeTicket(me.id, id);
    await this.audit.record(me.id, 'ticket.done', { type: 'ticket', id, name: ticket.customer.name }, { status: 'done' });
    return ticket;
  }

  @Patch('tickets/:id')
  @ApiOperation({ summary: 'Mark a complaint or suggestion done (taking a new one first) or open again; the route before B2' })
  @Permission('tickets.done')
  async setStatus(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() body: TicketStatusDto): Promise<AdminTicket> {
    const ticket = await this.support.setTicketStatus(me.id, id, body.status);
    await this.audit.record(me.id, 'ticket.done', { type: 'ticket', id, name: ticket.customer.name }, { status: body.status });
    return ticket;
  }

  @Get('ratings')
  @ApiOperation({ summary: 'التقييمات, newest first, each with its reports and whether it is hidden; reported=true for the reported ones only (S4)' })
  @Permission('ratings.read')
  ratings(@Query() query: AdminRatingsQuery): Promise<AdminRating[]> {
    return this.support.adminRatings({ reported: query.reported });
  }

  @Patch('ratings/:id')
  @ApiOperation({ summary: 'Hide a review from the store page, or show it again (S4); logged' })
  @Permission('ratings.manage')
  async setHidden(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() body: RatingVisibilityDto): Promise<AdminRating> {
    const rating = await this.support.setHidden(id, body.hidden);
    await this.audit.record(me.id, body.hidden ? 'rating.hide' : 'rating.show', { type: 'rating', id, name: `${rating.store.name} #${rating.order.code}` }, { stars: rating.stars, text: rating.text });
    return rating;
  }

  @Put('ratings/:id/reply')
  @ApiOperation({ summary: '"رد وصّل": the admin reply under a review, shown to everyone; a new one replaces the old; logged' })
  @Permission('ratings.manage')
  async reply(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() body: ReviewReplyDto): Promise<AdminRating> {
    const rating = await this.support.setReply(id, body.reply);
    await this.audit.record(me.id, 'rating.reply', { type: 'rating', id, name: `${rating.store.name} #${rating.order.code}` }, { reply: rating.reply });
    return rating;
  }

  @Delete('ratings/:id/reply')
  @ApiOperation({ summary: "Removes the admin's reply under a review; logged" })
  @Permission('ratings.manage')
  async removeReply(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number): Promise<AdminRating> {
    const rating = await this.support.setReply(id, null);
    await this.audit.record(me.id, 'rating.reply', { type: 'rating', id, name: `${rating.store.name} #${rating.order.code}` }, { reply: null });
    return rating;
  }

  @Get('settings/support-phones')
  @Permission('support_phones.read')
  phones(): Promise<SupportPhone[]> {
    return this.support.phones();
  }

  @Put('settings/support-phones')
  @Permission('support_phones.update')
  async setPhones(@CurrentUser() me: AuthUser, @Body() body: SupportPhonesDto): Promise<SupportPhone[]> {
    const saved = await this.support.setPhones(body.phones);
    await this.audit.record(me.id, 'settings.support', { type: 'settings', id: 1, name: 'أرقام التواصل' }, { phones: saved });
    return saved;
  }
}
