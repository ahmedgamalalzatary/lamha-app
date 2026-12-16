import { Body, Controller, Get, HttpCode, HttpStatus, Patch, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { DeliverySettings, DeliveryTiersSettings } from '@tawsela/shared';
import { type AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { AuditService } from '../audit/audit.service.js';
import { DeliverySettingsDto, DeliveryTiersDto, DeliveryTiersStoresDto } from './dto/settings.dto.js';
import { SettingsService } from './settings.service.js';
import { Permission } from '../../common/decorators/permission.decorator.js';

@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin')
@Controller('admin/settings')
export class AdminSettingsController {
  constructor(
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
  ) {}

  @Get('delivery')
  @ApiOperation({ summary: 'The delivery fee rule and the global payment option' })
  @Permission('delivery.read')
  delivery(): Promise<DeliverySettings> {
    return this.settings.delivery();
  }

  @Patch('delivery')
  @Permission('delivery.update')
  async update(@CurrentUser() me: AuthUser, @Body() body: DeliverySettingsDto): Promise<DeliverySettings> {
    const saved = await this.settings.updateDelivery(body);
    await this.audit.record(me.id, 'settings.delivery', { type: 'settings', id: 1, name: 'رسوم التوصيل والدفع' }, { ...body });
    return saved;
  }

  @Get('delivery-tiers')
  @ApiOperation({ summary: 'C1: the delivery distance table and how many stores use it' })
  @Permission('pricing.tiers.read')
  tiers(): Promise<DeliveryTiersSettings> {
    return this.settings.tiersSettings();
  }

  @Put('delivery-tiers')
  @ApiOperation({ summary: 'C1: the whole table, in order; 400 DELIVERY_TIERS names a row with a gap, an overlap or a discount over the fee' })
  @Permission('pricing.tiers.manage')
  async saveTiers(@CurrentUser() me: AuthUser, @Body() body: DeliveryTiersDto): Promise<DeliveryTiersSettings> {
    const saved = await this.settings.saveTiers(body.tiers);
    await this.audit.record(me.id, 'settings.delivery_tiers', { type: 'settings', id: 2, name: 'جدول مسافات التوصيل' }, { tiers: body.tiers });
    return saved;
  }

  @Post('delivery-tiers/stores')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'C1: every store on the table (on) or off it' })
  @Permission('pricing.tiers.stores')
  async allStores(@CurrentUser() me: AuthUser, @Body() body: DeliveryTiersStoresDto): Promise<DeliveryTiersSettings> {
    const saved = await this.settings.tiersForAllStores(body.on);
    await this.audit.record(me.id, 'settings.delivery_tiers_stores', { type: 'settings', id: 2, name: 'جدول مسافات التوصيل' }, { on: body.on });
    return saved;
  }
}
