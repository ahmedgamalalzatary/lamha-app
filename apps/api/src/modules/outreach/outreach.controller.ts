import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { OutreachPreview, OutreachSent } from '@tawsela/shared';
import { type AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { AuditService } from '../audit/audit.service.js';
import { OutreachDto } from './outreach.dto.js';
import { OutreachService } from './outreach.service.js';
import { Permission } from '../../common/decorators/permission.decorator.js';

/** The unified send window (D13): from the customer reports, and the coupon reminders. */
@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin')
@Controller('admin/outreach')
@Permission('outreach.send')
export class AdminOutreachController {
  constructor(
    private readonly outreach: OutreachService,
    private readonly audit: AuditService,
  ) {}

  @Post('preview')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'How many will get it, who is left out and why, and whether it was already sent today' })
  preview(@Body() body: OutreachDto): Promise<OutreachPreview> {
    return this.outreach.preview(body);
  }

  @Post()
  @ApiOperation({ summary: 'Send it now: a push and a الإشعارات entry to each customer reached (409 OUTREACH_DUPLICATE, REMINDER_TODAY; 422 OUTREACH_CONFIRM, OUTREACH_EMPTY, OUTREACH_COUPON)' })
  async send(@CurrentUser() me: AuthUser, @Body() body: OutreachDto): Promise<OutreachSent> {
    const { sent, plan } = await this.outreach.send(me.id, body);
    const details = { recipients: sent.sent, skipped: sent.skipped };
    if (plan.kind === 'reminder') await this.audit.record(me.id, 'coupon.remind', { type: 'coupon', id: plan.coupon!.id, name: plan.coupon!.code }, details);
    else await this.audit.record(me.id, 'outreach.send', { type: 'campaign', id: sent.id, name: plan.title }, { ...details, coupon: plan.coupon?.code ?? null, linked: sent.linked });
    return sent;
  }
}
