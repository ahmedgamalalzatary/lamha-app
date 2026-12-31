import { Body, Controller, Delete, Get, Headers, HttpCode, HttpStatus, NotFoundException, Param, ParseIntPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  DRIVER_LOCATION_HEADER,
  parseDriverSpot,
  type AdminDriverMoney,
  type AdminDriverPin,
  type AssignableDriver,
  type CreatedAccount,
  type DriverEarnings,
  type HeatZone,
  type DriverHistory,
  type DriverMoney,
  type DriverPoints,
  DRIVER_ACTIONS,
  type DriverAccount,
  type DriverSettlement,
  type SettlementBalance,
  type DriverAction,
  type DriverOffer,
  type DriverOrder,
  type DriverOrderDetails,
  type DriverPositionResult,
  type DriverSettings,
  type DriverShiftState,
  type GeneratedPassword,
  type OrderChat,
  type OrderChatMessage,
  type SkipResult,
} from '@tawsela/shared';
import { type AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { CreateAdminDto, SetDisabledDto } from '../admins/dto/admins.dto.js';
import { AuditService } from '../audit/audit.service.js';
import { UsersService } from '../users/users.service.js';
import { DriverMoneyService } from './driver-money.service.js';
import { AssignDriverDto, DeliveredDto, DriverFeeDto, DriverPositionDto, DriverScheduleDto, DriverSettingsDto, DriversQuery, HistoryQuery, SettleDto } from './dto/drivers.dto.js';
import { TrackingService } from '../orders/tracking.service.js';
import { DriversService } from './drivers.service.js';
import { LookupFor, Permission } from '../../common/decorators/permission.decorator.js';
import { ChatPageQuery } from '../chat/dto/chat.dto.js';
import { OrderChatDto } from '../order-chat/order-chat.dto.js';
import { OrderChatService } from '../order-chat/order-chat.service.js';
import { DriverDocumentsService } from './driver-documents.service.js';

/** The delivery man's app (contract §10): his shift, the offers, and his orders. */
@ApiTags('driver')
@ApiBearerAuth()
@Roles('driver')
@Controller('driver')
export class DriverController {
  constructor(
    private readonly drivers: DriversService,
    private readonly money: DriverMoneyService,
    private readonly tracking: TrackingService,
    private readonly orderChat: OrderChatService,
  ) {}

  @Get('shift')
  @ApiOperation({ summary: 'His shift now or next, whether he can start it, extensions left, a block' })
  shift(@CurrentUser() me: AuthUser): Promise<DriverShiftState> {
    return this.drivers.state(me.id);
  }

  @Post('shift/start')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'From 30 min before the shift to 15 min after it starts; 409 SHIFT_NOT_OPEN otherwise' })
  start(@CurrentUser() me: AuthUser): Promise<DriverShiftState> {
    return this.drivers.start(me.id);
  }

  @Post('shift/extend')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '+60 min, at most 3 times (409 EXTEND_LIMIT)' })
  extend(@CurrentUser() me: AuthUser): Promise<DriverShiftState> {
    return this.drivers.extend(me.id);
  }

  @Post('shift/end')
  @HttpCode(HttpStatus.OK)
  end(@CurrentUser() me: AuthUser): Promise<DriverShiftState> {
    return this.drivers.end(me.id);
  }

  @Get('heat')
  @ApiOperation({ summary: 'The red zones: hexagons where the last hour of orders come from, darker with more; no order is named or counted' })
  heat(): Promise<HeatZone[]> {
    return this.drivers.heat();
  }

  @Get('offers')
  @ApiOperation({ summary: 'Orders waiting for a delivery man; none off shift or while blocked. With his spot, each has pickupKm and the nearest come first' })
  @ApiHeader({ name: DRIVER_LOCATION_HEADER, required: false, description: '"lat,lng" of the phone now; used for this answer only, never stored. Without it (or unreadable): oldest first' })
  offers(@CurrentUser() me: AuthUser, @Headers(DRIVER_LOCATION_HEADER) spot?: string): Promise<DriverOffer[]> {
    return this.drivers.offers(me.id, parseDriverSpot(spot));
  }

  @Post('offers/:id/accept')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'The first to accept takes it; the rest get 409 OFFER_TAKEN' })
  accept(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number): Promise<DriverOrderDetails> {
    return this.drivers.accept(me.id, id);
  }

  @Post('offers/:id/skip')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'A refusal; in a row they bring a warning after 2, a 15 min block after 3' })
  skip(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number): Promise<SkipResult> {
    return this.drivers.skip(me.id, id);
  }

  @Post('offers/:id/ignore')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Its countdown ended on his screen with no answer: a refusal, once an order; nothing when it was taken, or he carries one' })
  ignore(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number): Promise<SkipResult> {
    return this.drivers.ignore(me.id, id);
  }

  @Post('position')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Live tracking (§10): his spot while he has an order out for delivery, every 10 s or 50 m; told live to its customer, kept in memory, never logged. tracking: false when nothing is on the way (the app stops)',
  })
  position(@CurrentUser() me: AuthUser, @Body() body: DriverPositionDto): Promise<DriverPositionResult> {
    return this.tracking.report(me.id, body);
  }

  @Get('orders')
  @ApiOperation({ summary: 'الطلبات الحالية: his orders not yet delivered' })
  current(@CurrentUser() me: AuthUser): Promise<DriverOrder[]> {
    return this.drivers.current(me.id);
  }

  @Get('orders/:id')
  details(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number): Promise<DriverOrderDetails> {
    return this.drivers.details(me.id, id);
  }

  // B3: his side of the order's chat with its customer; declared before orders/:id/:action, which would take "chat".
  @Get('orders/:id/chat')
  @ApiOperation({ summary: 'B3: the thread with the order\'s customer, newest first, 50 a page; only while the order is his' })
  chat(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number, @Query() query: ChatPageQuery): Promise<OrderChat> {
    return this.orderChat.thread('driver', me.id, id, query.before);
  }

  @Post('orders/:id/chat')
  @ApiOperation({ summary: 'B3: words, up to 3 photos or a ready message; 409 ORDER_CHAT_CLOSED once the order ends' })
  sendChat(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() body: OrderChatDto): Promise<OrderChatMessage> {
    return this.orderChat.send('driver', me.id, id, body);
  }

  @Post('orders/:id/chat/read')
  @HttpCode(HttpStatus.NO_CONTENT)
  readChat(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number): Promise<void> {
    return this.orderChat.read('driver', me.id, id);
  }

  // Declared before orders/:id/:action too.
  @Post('orders/:id/give-back')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Gives back an order he took, until he leaves with it: a refusal, and the others are offered it (409 ORDER_STATUS, ORDER_ASSIGNED)' })
  giveBack(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number): Promise<SkipResult> {
    return this.drivers.giveBack(me.id, id);
  }

  @Post('orders/:id/:action')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'arrived (at the store), out (خارج للتوصيل, ready or not: B4), delivered (with `collected` when he took more than the cash due); 409 ORDER_STATUS otherwise' })
  step(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number, @Param('action') action: string, @Body() body: DeliveredDto): Promise<DriverOrderDetails> {
    if (!(DRIVER_ACTIONS as readonly string[]).includes(action)) throw new NotFoundException();
    return this.drivers.step(me.id, id, action as DriverAction, body?.collected);
  }

  @Get('history')
  @ApiOperation({ summary: 'طلباتى: his finished orders placed in the Cairo days, with اجمالى الارباح and عدد الطلبات المكتملة' })
  history(@CurrentUser() me: AuthUser, @Query() query: HistoryQuery): Promise<DriverHistory> {
    return this.money.history(me.id, query.from, query.to);
  }

  @Get('earnings')
  @ApiOperation({ summary: "أرباحي (L9 #26): today's trips, fees and tips, and the last seven days' totals" })
  earnings(@CurrentUser() me: AuthUser): Promise<DriverEarnings> {
    return this.money.earnings(me.id);
  }

  @Get('money')
  @ApiOperation({ summary: 'فواتيري: earnings and speed points cash less fines, and the fines' })
  myMoney(@CurrentUser() me: AuthUser): Promise<DriverMoney> {
    return this.money.money(me.id);
  }

  @Get('points')
  @ApiOperation({ summary: 'نقاطي: speed points not yet paid out, the levels and the movements' })
  points(@CurrentUser() me: AuthUser): Promise<DriverPoints> {
    return this.money.points(me.id);
  }
}

/** المندوبين (contract §11, §11.2): accounts, their own weeks, starting a shift for one. Admins only. */
@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin')
@Controller('admin/drivers')
export class AdminDriversController {
  constructor(
    private readonly drivers: DriversService,
    private readonly money: DriverMoneyService,
    private readonly audit: AuditService,
    private readonly users: UsersService,
    private readonly documents: DriverDocumentsService,
  ) {}

  @Get()
  @LookupFor('drivers')
  list(@CurrentUser() me: AuthUser, @Query() query: DriversQuery): Promise<DriverAccount[]> {
    return this.drivers.list(me.id, query.q);
  }

  @Get('map')
  @ApiOperation({ summary: 'المندوبين › الخريطة (§11): every delivery man, live while on a delivery, else his last known spot (where his last delivery’s tracking stopped)' })
  @Permission('drivers.map')
  map(): Promise<AdminDriverPin[]> {
    return this.drivers.map();
  }

  @Post()
  @Permission('drivers.create')
  async create(@CurrentUser() me: AuthUser, @Body() body: CreateAdminDto): Promise<CreatedAccount> {
    const created = await this.drivers.create(me.id, body);
    await this.audit.recordAccount(me.id, 'driver.create', created.account.id, { phone: created.account.phone });
    return created;
  }

  @Post(':id/password')
  @Permission('drivers.update')
  async resetPassword(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number): Promise<GeneratedPassword> {
    const generated = await this.drivers.resetPassword(id);
    await this.audit.recordAccount(me.id, 'driver.password', id);
    return generated;
  }

  @Patch(':id')
  @Permission('drivers.disable')
  async setDisabled(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() body: SetDisabledDto): Promise<DriverAccount> {
    const account = await this.drivers.setDisabled(me.id, id, body.disabled);
    await this.audit.recordAccount(me.id, body.disabled ? 'driver.disable' : 'driver.enable', id);
    return account;
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a delivery man (S8 b): signed out, shift ended, his details erased; his past orders stay without his name' })
  @Permission('drivers.delete')
  async remove(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number): Promise<void> {
    // Not while he is on an order not yet delivered (409; 404 for anyone who is not a delivery man).
    await this.drivers.assertNoCurrentOrders(me.id, id);
    // Disabling ends his sessions and his shift, and no order is given to him after it (assign).
    await this.drivers.setDisabled(me.id, id, true);
    // Again, for one given to him in between; he then stays disabled, and the admin is told why.
    await this.drivers.assertNoCurrentOrders(me.id, id);
    // Logged while his name is still there.
    await this.audit.recordAccount(me.id, 'driver.delete', id);
    await this.users.deleteStaff(id, 'driver');
    // Item 14: his ID and licence photos go with him.
    await this.documents.removeAll(id);
  }

  @Put(':id/schedule')
  @ApiOperation({ summary: 'His own week, or null to follow the global one' })
  @Permission('drivers.update')
  async schedule(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() body: DriverScheduleDto): Promise<DriverAccount> {
    const account = await this.drivers.setSchedule(me.id, id, body.schedule);
    await this.audit.recordAccount(me.id, 'driver.schedule', id, { schedule: body.schedule });
    return account;
  }

  @Put(':id/fee')
  @ApiOperation({ summary: 'His own fee rule for his earnings (§8.7); null earns the fee the customer pays' })
  @Permission('drivers.update')
  async fee(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() body: DriverFeeDto): Promise<DriverAccount> {
    const account = await this.drivers.setFee(me.id, id, body.fee);
    await this.audit.recordAccount(me.id, 'driver.fee', id, { fee: body.fee });
    return account;
  }

  @Get(':id/money')
  @ApiOperation({ summary: 'His فواتيري: rewards and penalties, speed points, the open balance (D6) and past settlements' })
  @Permission('drivers.read', 'drivers.settlements.read')
  adminMoney(@Param('id', ParseIntPipe) id: number): Promise<AdminDriverMoney> {
    return this.money.adminMoney(id);
  }

  @Get('settlements')
  @ApiOperation({ summary: 'D6 التصفير: the open balance of every courier: what the app owes him, what he holds, and who pays whom' })
  @Permission('drivers.settlements.read')
  balances(): Promise<{ driver: { id: number; name: string; phone: string }; balance: SettlementBalance }[]> {
    return this.money.balances();
  }

  @Post(':id/settlements')
  @ApiOperation({ summary: 'D6 تصفير: settles the balance the admin saw and pays his speed points (409 SETTLEMENT_CHANGED, NOTHING_TO_SETTLE)' })
  @Permission('drivers.settle')
  async settle(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() body: SettleDto): Promise<DriverSettlement> {
    const done = await this.money.settle(me.id, id, { difference: body.difference, payer: body.payer ?? null });
    await this.audit.recordAccount(me.id, 'driver.settle', id, { orders: done.orders, owedToHim: done.owedToHim, heHolds: done.heHolds, difference: done.difference, payer: done.payer });
    return done;
  }

  @Post(':id/shift')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Start his shift after his own window closed (409 SHIFT_NOT_OPEN when there is none to start)' })
  @Permission('drivers.update')
  async startShift(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number): Promise<DriverAccount> {
    const account = await this.drivers.startFor(me.id, id);
    await this.audit.recordAccount(me.id, 'driver.shift', id);
    return account;
  }
}

/** The 🛵 in الطلبات: give an order to a delivery man. */
@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin')
@Controller('admin/orders')
@Permission('orders.assign')
export class AdminOrderDriverController {
  constructor(
    private readonly drivers: DriversService,
    private readonly audit: AuditService,
  ) {}

  @Get(':id/drivers')
  @ApiOperation({ summary: 'C2: the captains on shift, nearest to the store first, with what they carry' })
  assignable(@Param('id', ParseIntPipe) id: number): Promise<AssignableDriver[]> {
    return this.drivers.assignable(id);
  }

  @Post(':id/driver')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'An accepted delivery not yet delivered, to a captain on shift; 409 ORDER_STATUS, DRIVER_OFF_SHIFT' })
  async assign(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() body: AssignDriverDto): Promise<void> {
    await this.drivers.assign(id, body.driverId);
    await this.audit.record(me.id, 'order.assign', { type: 'order', id, name: `#${100000 + id}` }, { driverId: body.driverId });
  }
}

/** الإعدادات of the drivers: the global week and the rules (§15.1 #5). */
@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin')
@Controller('admin/settings/drivers')
export class AdminDriverSettingsController {
  constructor(
    private readonly drivers: DriversService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @LookupFor('driverRules')
  get(): Promise<DriverSettings> {
    return this.drivers.settingsOf();
  }

  @Patch()
  @Permission('drivers.rules.update')
  async update(@CurrentUser() me: AuthUser, @Body() body: DriverSettingsDto): Promise<DriverSettings> {
    const saved = await this.drivers.updateSettings(body);
    await this.audit.record(me.id, 'settings.drivers', { type: 'settings', id: 2, name: 'نوبات العمل وقواعد المندوبين' }, { ...body });
    return saved;
  }
}
