import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseIntPipe, Patch, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AdminBanner, AdminCoupon, CouponCustomer, CouponInput, CouponLinkResult, CouponOrders, Product } from '@tawsela/shared';
import { type AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { AuditService } from '../audit/audit.service.js';
import { CatalogRepository } from '../catalog/catalog.repository.js';
import { BannerDto, CouponDto, LinkCustomersDto, ProductDiscountDto, UpdateBannerDto, UpdateCouponDto } from './dto/offers.dto.js';
import { OffersService } from './offers.service.js';
import { Permission } from '../../common/decorators/permission.decorator.js';

/** Only the fields sent: a PATCH's missing ones are undefined and must not blank the saved ones. */
const sent = <T extends object>(body: T): Partial<T> => Object.fromEntries(Object.entries(body).filter(([, v]) => v !== undefined)) as Partial<T>;

const toInput = (body: CouponDto): CouponInput => ({
  ...body,
  storeId: body.storeId ?? null,
  maxDiscount: body.maxDiscount ?? null,
  startsAt: body.startsAt ?? null,
  endsAt: body.endsAt ?? null,
  totalLimit: body.totalLimit ?? null,
  audience: body.audience ?? 'all',
});

/** التسويق والعروض › الكوبونات والعروض (contract §11 A15). The admin's only [Owner, 2026-11-26]. */
@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin')
@Controller('admin')
export class AdminOffersController {
  constructor(
    private readonly offers: OffersService,
    private readonly catalog: CatalogRepository,
    private readonly audit: AuditService,
  ) {}

  @Get('coupons')
  @Permission('coupons.read')
  coupons(): Promise<AdminCoupon[]> {
    return this.offers.listCoupons();
  }

  @Post('coupons')
  @Permission('coupons.create')
  async createCoupon(@CurrentUser() me: AuthUser, @Body() body: CouponDto): Promise<AdminCoupon> {
    const made = await this.offers.createCoupon(toInput(body));
    await this.audit.record(me.id, 'coupon.create', { type: 'coupon', id: made.id, name: made.title }, { ...toInput(body) });
    return made;
  }

  @Patch('coupons/:id')
  @Permission('coupons.update')
  async updateCoupon(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() body: UpdateCouponDto): Promise<AdminCoupon> {
    const change = sent(body);
    const saved = await this.offers.updateCoupon(id, change);
    await this.audit.record(me.id, 'coupon.update', { type: 'coupon', id, name: saved.title }, change);
    return saved;
  }

  /** Orders placed with it keep its code and discount. */
  @Delete('coupons/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Permission('coupons.delete')
  async deleteCoupon(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number): Promise<void> {
    const gone = await this.offers.deleteCoupon(id);
    await this.audit.record(me.id, 'coupon.delete', { type: 'coupon', id, name: gone.title }, { code: gone.code });
  }

  @Get('coupons/:id/customers')
  @ApiOperation({ summary: 'D12: the customers linked to a code, with the 🔔 and their uses' })
  @Permission('coupons.read')
  couponCustomers(@Param('id', ParseIntPipe) id: number): Promise<CouponCustomer[]> {
    return this.offers.couponCustomers(id);
  }

  @Post('coupons/:id/customers')
  @ApiOperation({ summary: 'D12: links the customers whose numbers are pasted (Excel, WhatsApp); unknown and invalid numbers are listed; 422 COUPON_PHONES_MAX over 2,000' })
  @Permission('coupons.update')
  async linkCustomers(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() body: LinkCustomersDto): Promise<CouponLinkResult> {
    const result = await this.offers.linkCustomers(id, body.text);
    const coupon = await this.offers.coupon(id);
    await this.audit.record(me.id, 'coupon.link', { type: 'coupon', id, name: coupon.title }, { added: result.added, already: result.already, unknown: result.unknown.length });
    return result;
  }

  @Delete('coupons/:id/customers/:userId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Permission('coupons.update')
  async unlinkCustomer(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number, @Param('userId', ParseIntPipe) userId: number): Promise<void> {
    const coupon = await this.offers.unlinkCustomer(id, userId);
    await this.audit.record(me.id, 'coupon.unlink', { type: 'coupon', id, name: coupon.title }, { userId });
  }

  @Get('coupons/:id/orders')
  @ApiOperation({ summary: 'D12 طلبات الكوبون: every order placed with the code; the totals count the ones that still stand' })
  @Permission('coupons.read')
  couponOrders(@Param('id', ParseIntPipe) id: number): Promise<CouponOrders> {
    return this.offers.couponOrders(id);
  }

  @Put('products/:id/discount')
  @ApiOperation({ summary: 'A product discount (§8.10): the old price struck through, and who pays it' })
  @Permission('discounts.manage')
  async setDiscount(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() body: ProductDiscountDto): Promise<Product> {
    const oldPrice = body.oldPrice ?? null;
    const row = await this.offers.setDiscount(id, oldPrice, body.paidBy);
    await this.audit.record(me.id, 'product.discount', { type: 'product', id, name: row.name }, { oldPrice, paidBy: body.paidBy });
    const [product] = await this.catalog.withChoices([row]);
    return product!;
  }

  @Get('banners')
  @Permission('home.read')
  banners(): Promise<AdminBanner[]> {
    return this.offers.listBanners();
  }

  @Post('banners')
  @Permission('home.manage')
  async createBanner(@CurrentUser() me: AuthUser, @Body() body: BannerDto): Promise<AdminBanner> {
    const made = await this.offers.createBanner(body);
    await this.audit.record(me.id, 'banner.create', { type: 'banner', id: made.id, name: made.storeName }, { ...body });
    return made;
  }

  @Patch('banners/:id')
  @Permission('home.manage')
  async updateBanner(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() body: UpdateBannerDto): Promise<AdminBanner> {
    const change = sent(body);
    const saved = await this.offers.updateBanner(id, change);
    await this.audit.record(me.id, 'banner.update', { type: 'banner', id, name: saved.storeName }, change);
    return saved;
  }

  @Delete('banners/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Permission('home.manage')
  async deleteBanner(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number): Promise<void> {
    const gone = await this.offers.deleteBanner(id);
    await this.audit.record(me.id, 'banner.delete', { type: 'banner', id, name: gone.storeName });
  }
}
