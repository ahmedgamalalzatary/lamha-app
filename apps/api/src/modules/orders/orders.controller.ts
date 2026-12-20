import { Body, Controller, Get, HttpCode, HttpStatus, NotFoundException, Param, ParseIntPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type OrderEditForm,
  type OrderEditInput,
  type OrderEditResult,
  type AdminSendPrices,
  pairOf,
  type SendOptions,
  type AdminCancelInput,
  type AdminOrder,
  type AdminOrderCounts,
  type AdminOrderReceipt,
  type CustomerCancelInput,
  type CheckoutQuote,
  type CustomerOrderDetails,
  type MyOrder,
  PARTNER_ACTIONS,
  type PartnerAction,
  type PartnerOrder,
  type PartnerOrderCounts,
  type PartnerOrderDetails,
  type PlacedOrder,
  type ReorderResult,
} from '@tawsela/shared';
import { type AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { type StoreRow } from '@tawsela/db';
import { CurrentStore, PartnerArea } from '../partners/guards/partner-store.guard.js';
import { AuditService } from '../audit/audit.service.js';
import { AdminCancelDto, AdminOrderCountsQuery, AdminOrderSearchQuery, AdminOrdersQuery, OrderEditDto, OrderStatusDto, CheckoutQuoteDto, CustomerCancelDto, PartnerStepDto, PlaceOrderDto, SendDto, SendPriceDto } from './dto/orders.dto.js';
import { OrdersService } from './orders.service.js';
import { SendService } from './send.service.js';
import { Permission } from '../../common/decorators/permission.decorator.js';

/** "إتمام الدفع" and طلباتي (contract §8.7, §8.8). Customers only. */
@ApiTags('orders')
@ApiBearerAuth()
@Roles('customer')
@Controller('me')
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Post('checkout/quote')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "The bill for the cart: items, the distance fee and today's later slots" })
  quote(@CurrentUser() me: AuthUser, @Body() body: CheckoutQuoteDto): Promise<CheckoutQuote> {
    return this.orders.quote(me.id, body);
  }

  @Post('orders')
  @ApiOperation({ summary: 'Place the order at the bill the customer saw (409 CHECKOUT_TOTAL_CHANGED otherwise)' })
  place(@CurrentUser() me: AuthUser, @Body() body: PlaceOrderDto): Promise<PlacedOrder> {
    return this.orders.place(me.id, body);
  }

  @Get('orders')
  mine(@CurrentUser() me: AuthUser): Promise<MyOrder[]> {
    return this.orders.mine(me.id);
  }

  @Get('orders/:id')
  @ApiOperation({ summary: 'تفاصيل الطلب: lines, address, captain and payment' })
  details(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number): Promise<CustomerOrderDetails> {
    return this.orders.details(me.id, id);
  }

  @Post('send')
  @ApiOperation({ summary: '"ابعت أي حاجة" (L7 #18): 409 CHECKOUT_TOTAL_CHANGED, SEND_OFF, CART_STORE_CLOSED; 422 SEND_NO_PRICE' })
  placeSend(@CurrentUser() me: AuthUser, @Body() body: SendDto): Promise<PlacedOrder> {
    return this.orders.placeSend(me.id, body);
  }

  @Post('orders/:id/approve')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'موافق on a priced pharmacy request (L7 #19): 409 ORDER_STATUS, ORDER_APPROVAL_EXPIRED' })
  approve(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number): Promise<CustomerOrderDetails> {
    return this.orders.approve(me.id, id);
  }

  @Post('orders/:id/decline')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'مش موافق on a priced pharmacy request (L7 #19): cancelled; 409 ORDER_STATUS' })
  decline(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number): Promise<CustomerOrderDetails> {
    return this.orders.decline(me.id, id);
  }

  @Post('orders/:id/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'D1 إلغاء الطلب: only while pending_review (409 ORDER_STATUS), with a reason (422 CANCEL_REASON)' })
  cancel(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() body: CustomerCancelDto): Promise<CustomerOrderDetails> {
    return this.orders.customerCancel(me.id, id, body as CustomerCancelInput);
  }

  @Post('orders/:id/reorder')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'اطلب تاني: a finished order back in the cart, skipping lines gone from the menu (409 CART_ITEM_UNAVAILABLE, ORDER_STATUS)',
  })
  reorder(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number): Promise<ReorderResult> {
    return this.orders.reorder(me.id, id);
  }
}

/** The store's orders, in the partner app and /partner (contract §9, §11.1): only the partner's own store. */
@ApiTags('partner')
@ApiBearerAuth()
@PartnerArea()
@Controller('partner/orders')
export class PartnerOrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Get()
  list(@CurrentStore() store: StoreRow, @Query() query: AdminOrdersQuery): Promise<PartnerOrder[]> {
    return this.orders.partnerList(store.id, query.status);
  }

  @Get('counts')
  counts(@CurrentStore() store: StoreRow): Promise<PartnerOrderCounts> {
    return this.orders.partnerCounts(store.id);
  }

  @Get(':id')
  details(@CurrentStore() store: StoreRow, @Param('id', ParseIntPipe) id: number): Promise<PartnerOrderDetails> {
    return this.orders.partnerDetails(store.id, id);
  }

  @Post(':id/:action')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'accept (with { price } for a pharmacy request, 422 ORDER_PRICE_REQUIRED without), reject, ready, collected (a pickup the customer took), out and delivered (a store delivering itself); 409 ORDER_STATUS when it already moved on' })
  step(
    @CurrentUser() me: AuthUser,
    @CurrentStore() store: StoreRow,
    @Param('id', ParseIntPipe) id: number,
    @Param('action') action: string,
    @Body() body: PartnerStepDto,
  ): Promise<PartnerOrderDetails> {
    if (!(PARTNER_ACTIONS as readonly string[]).includes(action)) throw new NotFoundException();
    return this.orders.partnerStep(store, me.id, id, action as PartnerAction, body.price, { reason: body.reason, note: body.note }, body.prescriptionChecked);
  }
}

/** "ابعت أي حاجة"'s form (L7 #18): the zones, the prices and whether it is open. Customers only. */
@ApiTags('orders')
@ApiBearerAuth()
@Roles('customer')
@Controller('send')
export class SendController {
  constructor(private readonly send: SendService) {}

  @Get('options')
  options(): Promise<SendOptions> {
    return this.send.options();
  }
}

/** الإعدادات › أسعار ابعت أي حاجة (L7 #18): one price per pair of zones. Admins only; each change is logged. */
@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin')
@Controller('admin/send-prices')
export class AdminSendPricesController {
  constructor(
    private readonly send: SendService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @Permission('send_prices.read')
  table(): Promise<AdminSendPrices> {
    return this.send.adminTable();
  }

  @Put()
  @ApiOperation({ summary: "Sets one pair's price (null takes it off); gives back the whole table. 404 for an unknown zone" })
  @Permission('send_prices.update')
  async set(@CurrentUser() me: AuthUser, @Body() body: SendPriceDto): Promise<AdminSendPrices> {
    const name = await this.send.setPrice(body);
    const { zoneA, zoneB } = pairOf(body.zoneA, body.zoneB);
    await this.audit.record(me.id, 'settings.send_price', { type: 'settings', id: zoneA * 100_000 + zoneB, name }, { price: body.price });
    return this.send.adminTable();
  }
}

/** The dashboard's الطلبات table (contract §11). */
@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin')
@Controller('admin/orders')
export class AdminOrdersController {
  constructor(
    private readonly orders: OrdersService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @Permission('orders.read')
  @ApiOperation({ summary: 'الطلبات as one table: newest first, 50 a page (before=<last id>), any of the statuses given (status=a,b), a search (q), one customer or one order' })
  list(@Query() query: AdminOrderSearchQuery): Promise<AdminOrder[]> {
    return this.orders.adminList(query);
  }

  @Get('counts')
  @Permission('orders.read')
  @ApiOperation({ summary: "Each status's orders for the search (q) and customer shown: the status filter's numbers" })
  counts(@Query() query: AdminOrderCountsQuery): Promise<AdminOrderCounts> {
    return this.orders.adminCounts(query);
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'D1 إلغاء الطلب: who is responsible, a reason and a note; 409 ORDER_STATUS once it is over, 422 CANCEL_REASON' })
  @Permission('orders.cancel')
  async cancel(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() body: AdminCancelDto): Promise<AdminOrder> {
    const order = await this.orders.adminCancel(me.id, id, body as AdminCancelInput);
    const c = order.cancel!;
    await this.audit.record(me.id, 'order.cancel', { type: 'order', id, name: order.code }, { party: c.party, reason: c.reason, note: c.note, stage: c.stage });
    return order;
  }

  @Post(':id/status')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'C2 تغيير الحالة: any status with all its effects, going back undoes them; 409 ORDER_STATUS (same status), POINTS_SPENT, INVITE_REWARD_SPENT, DRIVER_SETTLED, WALLET_SPENT, COUPON_USED_UP',
  })
  @Permission('orders.status')
  async status(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() body: OrderStatusDto): Promise<AdminOrder> {
    const { order, from } = await this.orders.adminStatus(me.id, id, body);
    await this.audit.record(me.id, 'order.status', { type: 'order', id, name: order.code }, { from, to: order.status, note: body.note?.trim() || null });
    return order;
  }

  @Get(':id/receipt')
  @ApiOperation({ summary: 'الفاتورة: the order as it is now and its items with their choices; no items for a pharmacy request or a send' })
  @Permission('orders.read')
  receipt(@Param('id', ParseIntPipe) id: number): Promise<AdminOrderReceipt> {
    return this.orders.adminReceipt(id);
  }

  @Get(':id/edit')
  @ApiOperation({ summary: 'C2 تعديل الطلب: what the edit form starts from (its lines, address, fees and money)' })
  @Permission('orders.update')
  editForm(@Param('id', ParseIntPipe) id: number): Promise<OrderEditForm> {
    return this.orders.editForm(id);
  }

  @Post(':id/preview')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'C2 تعديل الطلب: the edit worked out and rolled back, for the live total; the same refusals as PATCH' })
  @Permission('orders.update')
  async preview(@Param('id', ParseIntPipe) id: number, @Body() body: OrderEditDto): Promise<OrderEditResult> {
    const { code: _code, ...result } = await this.orders.edit(id, body as OrderEditInput, false);
    return result;
  }

  @Patch(':id')
  @ApiOperation({
    summary:
      'C2 تعديل الطلب: lines, address, fee, discount (the app pays it), tip, note, time; every figure worked out again, what was paid above the new total goes back. 409 ORDER_EDIT_CLOSED, 422 ORDER_EDIT_DISCOUNT, ORDER_EDIT_PRODUCT, ORDER_EDIT_LINES, ORDER_EDIT_ADDRESS',
  })
  @Permission('orders.update')
  async edit(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() body: OrderEditDto): Promise<OrderEditResult> {
    const { code, ...result } = await this.orders.edit(id, body as OrderEditInput, true);
    await this.audit.record(me.id, 'order.edit', { type: 'order', id, name: code }, { before: result.before, after: result.after, back: result.back, change: body });
    return result;
  }
}
