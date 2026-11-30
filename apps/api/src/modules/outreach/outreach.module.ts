import { Module } from '@nestjs/common';
import { OffersModule } from '../offers/offers.module.js';
import { AdminOutreachController } from './outreach.controller.js';
import { OutreachService } from './outreach.service.js';

/** D13: the send window. */
@Module({
  imports: [OffersModule],
  controllers: [AdminOutreachController],
  providers: [OutreachService],
})
export class OutreachModule {}
