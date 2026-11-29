import { Body, Controller, Get, Param, ParseIntPipe, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { StoreReview, StoreReviews } from '@tawsela/shared';
import type { StoreRow } from '../catalog/catalog.schema.js';
import { CurrentStore, PartnerArea } from '../partners/guards/partner-store.guard.js';
import { ReviewReplyDto, StoreReviewsQuery } from './dto/support.dto.js';
import { SupportService } from './support.service.js';

/** آراء العملاء (L10 #23): the partner's own store's reviews, and its reply under one. */
@ApiTags('partner')
@ApiBearerAuth()
@PartnerArea()
@Controller('partner/reviews')
export class PartnerReviewsController {
  constructor(private readonly support: SupportService) {}

  @Get()
  @ApiOperation({ summary: "The store's reviews as its page shows them: the stars per level, then the ones with words, newest first" })
  list(@CurrentStore() store: StoreRow, @Query() query: StoreReviewsQuery): Promise<StoreReviews> {
    return this.support.partnerReviews(store.id, query.before);
  }

  @Put(':id/reply')
  @ApiOperation({ summary: 'The store\'s reply under a review, shown to everyone; a new one replaces the old' })
  reply(@CurrentStore() store: StoreRow, @Param('id', ParseIntPipe) id: number, @Body() body: ReviewReplyDto): Promise<StoreReview> {
    return this.support.reply(store.id, id, body.reply);
  }
}
