import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { StoreReviews } from '@tawsela/shared';
import type { StoreRow } from '../catalog/catalog.schema.js';
import { CurrentStore, PartnerArea } from '../partners/guards/partner-store.guard.js';
import { StoreReviewsQuery } from './dto/support.dto.js';
import { SupportService } from './support.service.js';

/** آراء العملاء (L10 #23): the partner's own store's reviews, read only; the admin replies [Owner, 2026-12-03]. */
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
}
