import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  type AcceptanceRate,
  acceptanceRate,
  type AdminDriverPin,
  DRIVER_DOCUMENT_KINDS,
  type AssignableDriver,
  distanceKm,
  canStartShift,
  asksCollected,
  CASH_EXTRA_MAX,
  cashDue,
  cashExtra,
  collectedProblem,
  formatMoney,
  HEAT_MINUTES,
  heatZones,
  type HeatZone,
  type CreatedAccount,
  deliveredByOf,
  type DeliveryFeeRule,
  driverEarning,
  minutesPerKm,
  speedPoints,
  type DriverAccount,
  type DriverAction,
  type DriverAnswer,
  type DriverOffer,
  type DriverOrder,
  type DriverOrderDetails,
  type DriverSettings,
  type DriverShiftState,
  DRIVER_SOCKET_EVENTS,
  customerStatusNotice,
  driverStep,
  notice,
  type GeneratedPassword,
  type LatLng,
  type OrderStatus,
  shiftAt,
  type ShiftTime,
  type SkipResult,
  skipOutcome,
  startWindow,
  type WeekSchedule,
} from '@tawsela/shared';
import { and, asc, count, desc, eq, gt, inArray, isNotNull, isNull, like, notInArray, or, type SQL, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/mysql-core';
import { ApiException } from '../../common/api-exception.js';
import { TtlCache } from '../../common/ttl-cache.js';
import type { Env } from '../../core/config/env.js';
import { type Db, InjectDb } from '../../core/db/db.module.js';
import { type Tx, addresses, zones, stores, orderEvents, orderLines, type OrderRow, orders, type UserRow, users, driverAnswers, driverDocuments, type DriverRow, drivers, orderSkips, type ShiftRow, shifts  } from '@tawsela/db';
import { nameOf } from '../audit/audit.service.js';
import { hashPassword } from '../auth/password.js';
import { SessionsRepository } from '../auth/sessions.repository.js';
import { locationOf } from '../catalog/store-view.js';
import { areaOf, listOffers, OFFER_STATUSES, sendOf } from '../orders/driver-offers.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { WalletService } from '../wallet/wallet.service.js';
import { OrdersService } from '../orders/orders.service.js';
import { OrdersGateway } from '../orders/orders.gateway.js';
import { TrackingService } from '../orders/tracking.service.js';
import { generatePassword } from '../users/generated-password.js';
import { toStaffAccount } from '../users/staff-account.js';
import { UsersRepository } from '../users/users.repository.js';
import { DriverSettingsService } from './driver-settings.service.js';
import type { CreateAdminDto } from '../admins/dto/admins.dto.js';
// Last: it reaches the orders schema through its own, which must not load before the catalog's.
import { orderChatUnread } from '../order-chat/order-chat-unread.js';

/** His orders on الطلبات الحالية: taken and not yet delivered. */
const CURRENT_STATUSES: OrderStatus[] = ['preparing', 'ready', 'out_for_delivery'];

const storeZones = alias(zones, 'store_zones');
const customerZones = alias(zones, 'customer_zones');
const codeOf = (id: number) => String(100000 + id);
const iso = (d: Date | null | undefined) => d?.toISOString() ?? null;
const minutesAfter = (d: Date, minutes: number) => new Date(d.getTime() + minutes * 60_000);

const conflict = (code: 'OFFER_TAKEN' | 'SHIFT_NOT_OPEN' | 'NOT_ON_SHIFT' | 'DRIVER_BLOCKED' | 'ORDER_ASSIGNED' | 'EXTEND_LIMIT' | 'ORDER_STATUS' | 'DRIVER_HAS_ORDERS' | 'DRIVER_OFF_SHIFT', message: string) =>
  new ApiException(HttpStatus.CONFLICT, code, message);
const orderNotFound = () => new ApiException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'No order of yours has this id');
const driverNotFound = () => new ApiException(HttpStatus.NOT_FOUND, 'ACCOUNT_NOT_FOUND', 'No delivery man has this id');

const isOffer = (order: Pick<OrderRow, 'status' | 'mode' | 'driverId'>, deliveredBy: string) =>
  OFFER_STATUSES.includes(order.status) && order.mode === 'delivery' && order.driverId === null && deliveredBy === 'platform';

/**
 * The delivery man's side (contract §10, §15.1 #5): shifts from the weekly schedule, offers every
 * working man sees at once (the first to accept takes it), skips in a row with a warning and a
 * block, and his steps to delivered. And the admin's: accounts, schedules, starting a shift for
 * him, and assigning an order (§11 المندوبين, الطلبات).
 */
@Injectable()
export class DriversService {
  private readonly log = new Logger(DriversService.name);
  /** The red zones are the same for every man, and each phone asks once a minute. */
  private readonly heats: TtlCache<HeatZone[]>;

  constructor(
    @InjectDb() private readonly db: Db,
    private readonly settings: DriverSettingsService,
    private readonly users: UsersRepository,
    private readonly sessions: SessionsRepository,
    private readonly live: OrdersGateway,
    private readonly notices: NotificationsService,
    private readonly orders: OrdersService,
    private readonly tracking: TrackingService,
    private readonly wallet: WalletService,
    config: ConfigService<Env, true>,
  ) {
    this.heats = new TtlCache(config.get('CATALOG_CACHE_SECONDS', { infer: true }) * 1000, 1);
  }

  /**
   * المناطق الزحمة (owner, 2026-12-31): the last hour's deliveries for the app's captains, by where their
   * stores are. "ابعت أي حاجة" has no pickup spot, so it is not on the map.
   */
  heat(): Promise<HeatZone[]> {
    return this.heats.get('', async () => {
      const rows = await this.db
        .select({ lat: stores.lat, lng: stores.lng })
        .from(orders)
        .innerJoin(stores, eq(stores.id, orders.storeId))
        .where(
          and(
            gt(orders.createdAt, minutesAfter(new Date(), -HEAT_MINUTES)),
            notInArray(orders.status, ['cancelled', 'rejected']),
            eq(orders.mode, 'delivery'),
            isNull(orders.sendWhat),
            eq(stores.deliveredBy, 'platform'),
            isNotNull(stores.lat),
            isNotNull(stores.lng),
          ),
        );
      return heatZones(rows.map((r) => ({ lat: r.lat!, lng: r.lng! })));
    });
  }

  // Shifts.

  async state(driverId: number): Promise<DriverShiftState> {
    const now = new Date();
    const rules = await this.settings.get();
    const me = await this.driverRow(this.db, driverId);
    const active = await this.activeShift(this.db, driverId, now);
    const blockedUntil = me.blockedUntil && me.blockedUntil > now ? me.blockedUntil : null;
    const common = {
      blockedUntil: iso(blockedUntil),
      skipsInRow: me.skipsInRow,
      acceptance: (await this.acceptance([driverId])).get(driverId) ?? acceptanceRate(0, 0),
      offerSeconds: rules.offerSeconds,
      extendMinutes: rules.extendMinutes,
      week: me.schedule ?? rules.schedule,
    };
    if (active) {
      return {
        ...common,
        status: 'on',
        shift: { startsAt: active.startsAt.toISOString(), endsAt: active.endsAt.toISOString() },
        startFrom: null,
        startTo: null,
        canStart: false,
        endsAt: active.endsAt.toISOString(),
        extensionsLeft: Math.max(0, rules.extendMax - active.extensions),
      };
    }
    const shift = await this.nextShift(this.db, me, rules, now);
    const window = shift && startWindow(shift, rules);
    return {
      ...common,
      status: 'off',
      shift: shift && { startsAt: shift.startsAt.toISOString(), endsAt: shift.endsAt.toISOString() },
      startFrom: iso(window?.from),
      startTo: iso(window?.to),
      canStart: !!shift && canStartShift(shift, now, rules),
      endsAt: null,
      extensionsLeft: 0,
    };
  }

  /**
   * "بدء نوبة العمل": from 30 minutes before the shift until 15 after it starts. After that only the
   * admin starts it for him (`byAdminId`), from the same opening time until the shift ends.
   */
  async start(driverId: number, byAdminId?: number): Promise<DriverShiftState> {
    await this.db.transaction(async (tx) => {
      const me = await this.driverRow(tx, driverId, true);
      const now = new Date();
      if (await this.activeShift(tx, driverId, now)) return;
      const rules = await this.settings.get(tx);
      const shift = await this.nextShift(tx, me, rules, now);
      const open = shift && (byAdminId === undefined ? canStartShift(shift, now, rules) : now >= startWindow(shift, rules).from);
      if (!shift || !open) throw conflict('SHIFT_NOT_OPEN', 'This shift cannot be started now');
      await tx.insert(shifts).values({ driverId, startsAt: shift.startsAt, endsAt: shift.endsAt, startedAt: now, startedById: byAdminId ?? null });
    });
    return this.state(driverId);
  }

  /** "تمديد": +60 minutes, at most 3 times a shift (the admin's numbers). */
  async extend(driverId: number): Promise<DriverShiftState> {
    await this.db.transaction(async (tx) => {
      await this.driverRow(tx, driverId, true);
      const active = await this.activeShift(tx, driverId, new Date());
      if (!active) throw conflict('NOT_ON_SHIFT', 'No shift is running');
      const rules = await this.settings.get(tx);
      if (active.extensions >= rules.extendMax) throw conflict('EXTEND_LIMIT', 'No extensions are left this shift');
      await tx
        .update(shifts)
        .set({ endsAt: minutesAfter(active.endsAt, rules.extendMinutes), extensions: active.extensions + 1 })
        .where(eq(shifts.id, active.id));
    });
    return this.state(driverId);
  }

  /** "إنهاء نوبة العمل": no new offers; the orders he holds stay his. */
  async end(driverId: number): Promise<DriverShiftState> {
    await this.db.transaction(async (tx) => {
      await this.driverRow(tx, driverId, true);
      const active = await this.activeShift(tx, driverId, new Date());
      if (!active) throw conflict('NOT_ON_SHIFT', 'No shift is running');
      await tx.update(shifts).set({ endedAt: new Date() }).where(eq(shifts.id, active.id));
    });
    // His last known spot is saved at the shift's end (live tracking, §10).
    await this.lastSpot(this.tracking.save(driverId));
    return this.state(driverId);
  }

  // Offers.

  /**
   * The offers he sees: none off shift or while blocked; never one he skipped. Oldest first, or with
   * his spot (owner, 2026-12-02) the nearest pickup first, each with its distance. The spot is used for
   * this answer only and never stored.
   */
  async offers(driverId: number, spot: LatLng | null = null): Promise<DriverOffer[]> {
    const now = new Date();
    const me = await this.driverRow(this.db, driverId);
    if (me.blockedUntil && me.blockedUntil > now) return [];
    if (!(await this.activeShift(this.db, driverId, now))) return [];
    return listOffers(this.db, sql`not exists (select 1 from ${orderSkips} where ${orderSkips.orderId} = ${orders.id} and ${orderSkips.driverId} = ${driverId})`, spot);
  }

  /**
   * "قبول": the order row is locked, so of several men tapping at once one takes it and the rest get
   * OFFER_TAKEN. His refusals in a row stay until he delivers one (owner, 2026-12-31).
   */
  async accept(driverId: number, orderId: number): Promise<DriverOrderDetails> {
    const order = await this.db.transaction(async (tx) => {
      const me = await this.driverRow(tx, driverId, true);
      const now = new Date();
      if (me.blockedUntil && me.blockedUntil > now) throw conflict('DRIVER_BLOCKED', 'Blocked for skipping offers');
      if (!(await this.activeShift(tx, driverId, now))) throw conflict('NOT_ON_SHIFT', 'Offers need a shift running now');
      const order = await this.lockOffer(tx, orderId);
      // Read again under a lock, as assign does: while he waited for the order, an admin may have
      // disabled or deleted him (which ends his shift). Disabling or deleting waits for this, or this sees it.
      const [still] = await tx.select({ disabledAt: users.disabledAt, deletedAt: users.deletedAt }).from(users).where(eq(users.id, driverId)).for('update');
      if (!still || still.disabledAt || still.deletedAt) throw conflict('NOT_ON_SHIFT', 'Offers need a shift running now');
      // What he earns on it is fixed now, by his own fee rule if he has one (§8.7).
      await tx.update(orders).set({ driverId, takenAt: now, driverFee: driverEarning(earningOf(order), feeRuleOf(me)) }).where(eq(orders.id, orderId));
      // He may have let its countdown run out before: taking it after all is an accept.
      await tx.insert(driverAnswers).values({ driverId, orderId, answer: 'accepted' }).onDuplicateKeyUpdate({ set: { answer: 'accepted' } });
      return order;
    });
    this.live.toDrivers(DRIVER_SOCKET_EVENTS.offerGone, { id: orderId });
    this.live.orderChanged(order, { id: orderId });
    return this.details(driverId, orderId);
  }

  /** "تخطي": he does not see it again. Refusals in a row bring a warning, then a block that starts the count again. */
  async skip(driverId: number, orderId: number): Promise<SkipResult> {
    const result = await this.db.transaction(async (tx) => {
      const me = await this.driverRow(tx, driverId, true);
      await this.lockOffer(tx, orderId);
      const [already] = await tx
        .select({ at: orderSkips.at })
        .from(orderSkips)
        .where(and(eq(orderSkips.orderId, orderId), eq(orderSkips.driverId, driverId)));
      if (already) return uncounted(me);
      await tx.insert(orderSkips).values({ orderId, driverId });
      // One he ignored before was counted then.
      return (await this.answered(tx, driverId, orderId)) ? uncounted(me) : this.refuse(tx, me, orderId, 'skipped');
    });
    this.tellRefusal(driverId, result);
    return result;
  }

  /**
   * Its countdown ended on his screen with no answer (owner, 2026-12-31): a refusal, once an order, and the
   * offer stays open to him. Nothing counts when someone took it meanwhile, off shift, while blocked or
   * while he carries an order; the phone is then simply answered with where he stands.
   */
  async ignore(driverId: number, orderId: number): Promise<SkipResult> {
    const result = await this.db.transaction(async (tx) => {
      const me = await this.driverRow(tx, driverId, true);
      const now = new Date();
      if (me.blockedUntil && me.blockedUntil > now) return uncounted(me);
      if (!(await this.activeShift(tx, driverId, now)) || (await this.answered(tx, driverId, orderId))) return uncounted(me);
      const [carrying] = await tx
        .select({ id: orders.id })
        .from(orders)
        .where(and(eq(orders.driverId, driverId), inArray(orders.status, CURRENT_STATUSES)))
        .limit(1);
      if (carrying || !(await this.openOffer(tx, orderId))) return uncounted(me);
      return this.refuse(tx, me, orderId, 'ignored');
    });
    this.tellRefusal(driverId, result);
    return result;
  }

  /**
   * He gives back an order he took (owner, 2026-12-31), until he leaves the store with it: a refusal, he
   * does not see it again, and the other men are offered it. One the admin gave him is the admin's to move.
   */
  async giveBack(driverId: number, orderId: number): Promise<SkipResult> {
    const { row, result } = await this.db.transaction(async (tx) => {
      const me = await this.driverRow(tx, driverId, true);
      const [row] = await tx
        .select()
        .from(orders)
        .where(and(eq(orders.id, orderId), eq(orders.driverId, driverId)))
        .for('update');
      if (!row) throw orderNotFound();
      if (!OFFER_STATUSES.includes(row.status)) throw conflict('ORDER_STATUS', `The order is ${row.status}; it cannot be given back now`);
      if ((await this.answered(tx, driverId, orderId)) !== 'accepted') throw conflict('ORDER_ASSIGNED', 'The admin gave him this order; only the admin moves it');
      // The admins' "no captain" alert may come again for it.
      await tx.update(orders).set({ driverId: null, takenAt: null, driverFee: null, atStoreAt: null, noDriverAlertedAt: null }).where(eq(orders.id, orderId));
      await tx.insert(orderSkips).values({ orderId, driverId }).onDuplicateKeyUpdate({ set: { driverId } });
      return { row, result: await this.refuse(tx, me, orderId, 'given_back') };
    });
    this.live.orderChanged(row, { id: orderId });
    void this.orders.offerToDrivers(orderId).catch((err: unknown) => this.log.warn(`Order ${orderId} given back, not offered live: ${String(err)}`));
    this.tellRefusal(driverId, result);
    return result;
  }

  /** What he already answered this offer with. */
  private async answered(tx: Db | Tx, driverId: number, orderId: number): Promise<DriverAnswer | undefined> {
    const [row] = await tx
      .select({ answer: driverAnswers.answer })
      .from(driverAnswers)
      .where(and(eq(driverAnswers.driverId, driverId), eq(driverAnswers.orderId, orderId)));
    return row?.answer;
  }

  /** Counts a refusal on his locked row, with the warning or the block it brings. */
  private async refuse(tx: Tx, me: DriverRow, orderId: number, answer: Exclude<DriverAnswer, 'accepted'>): Promise<SkipResult> {
    const driverId = me.userId;
    const now = new Date();
    await tx.insert(driverAnswers).values({ driverId, orderId, answer }).onDuplicateKeyUpdate({ set: { answer } });
    const rules = await this.settings.get(tx);
    const skipsInRow = me.skipsInRow + 1;
    const outcome = skipOutcome(skipsInRow, rules);
    if (outcome === 'block') {
      // Whole seconds, as the column keeps it.
      const until = minutesAfter(now, rules.blockMinutes);
      until.setMilliseconds(0);
      await tx.update(drivers).set({ skipsInRow: 0, blockedUntil: until }).where(eq(drivers.userId, driverId));
      return { outcome, skipsInRow: 0, blockedUntil: until.toISOString() };
    }
    await tx.update(drivers).set({ skipsInRow }).where(eq(drivers.userId, driverId));
    return { ...uncounted(me), outcome, skipsInRow };
  }

  /** The warning and the block also come by push [Owner, 2026-11-25]. */
  private tellRefusal(driverId: number, result: SkipResult): void {
    if (result.outcome === 'warn') {
      const count = String(result.skipsInRow);
      this.notices.tell([driverId], (locale) => notice('skip_warning', locale, { count }), { path: '/driver', keep: true });
    }
    if (result.outcome === 'block' && result.blockedUntil) {
      const time = new Date(result.blockedUntil).toLocaleTimeString('en-US', { timeZone: 'Africa/Cairo', hour: 'numeric', minute: '2-digit' });
      this.notices.tell([driverId], (locale) => notice('skip_block', locale, { time }), { path: '/driver', keep: true });
    }
  }

  /** نسبة القبول of each of these men. */
  private async acceptance(ids: number[]): Promise<Map<number, AcceptanceRate>> {
    if (!ids.length) return new Map();
    const rows = await this.db
      .select({ id: driverAnswers.driverId, accepted: sql<number>`sum(${driverAnswers.answer} = 'accepted')`, all: count() })
      .from(driverAnswers)
      .where(inArray(driverAnswers.driverId, ids))
      .groupBy(driverAnswers.driverId);
    return new Map(rows.map((r) => [r.id, acceptanceRate(Number(r.accepted), r.all - Number(r.accepted))]));
  }

  // His orders.

  /** الطلبات الحالية: his orders not yet delivered, oldest first. */
  async current(driverId: number): Promise<DriverOrder[]> {
    const rows = await this.db
      .select({ order: orders, store: { name: stores.name }, area: customerZones.name })
      .from(orders)
      .innerJoin(stores, eq(stores.id, orders.storeId))
      .leftJoin(addresses, eq(addresses.id, orders.addressId))
      .leftJoin(customerZones, eq(customerZones.id, addresses.zoneId))
      .where(and(eq(orders.driverId, driverId), inArray(orders.status, CURRENT_STATUSES)))
      .orderBy(asc(orders.id));
    return rows.map(({ order, store, area }) => toDriverOrder(order, store, area));
  }

  /** "تفاصيل الطلب": only his own orders, which is when he may see the customer's phone (§14). */
  async details(driverId: number, orderId: number): Promise<DriverOrderDetails> {
    const [row] = await this.db
      .select({
        order: orders,
        store: { name: stores.name, lat: stores.lat, lng: stores.lng, addressText: stores.addressText },
        storeArea: storeZones.name,
        area: customerZones.name,
        customer: { firstName: users.firstName, lastName: users.lastName, phone: users.phone },
      })
      .from(orders)
      .innerJoin(stores, eq(stores.id, orders.storeId))
      .innerJoin(users, eq(users.id, orders.customerId))
      .leftJoin(storeZones, eq(storeZones.id, stores.zoneId))
      .leftJoin(addresses, eq(addresses.id, orders.addressId))
      .leftJoin(customerZones, eq(customerZones.id, addresses.zoneId))
      .where(and(eq(orders.id, orderId), eq(orders.driverId, driverId)));
    if (!row) throw orderNotFound();
    const { order, store, storeArea, area, customer } = row;
    const lines = await this.db.select().from(orderLines).where(eq(orderLines.orderId, orderId)).orderBy(asc(orderLines.id));
    return {
      ...toDriverOrder(order, store, area),
      chatUnread: await orderChatUnread(this.db, orderId, 'driver'),
      serviceFee: order.serviceFee,
      mode: order.mode,
      scheduledFor: iso(order.scheduledFor),
      note: order.note,
      send: sendOf(order),
      // A send order's pickup is the place the customer wrote, not the store's spot (L7 #18).
      store: { name: store.name, area: order.sendFromZone ?? storeArea, address: order.sendWhat ? null : store.addressText, location: order.sendWhat ? null : locationOf(store) },
      customer: {
        name: nameOf(customer),
        phone: order.phone ?? customer.phone,
        address: order.addressText,
        location: order.lat !== null && order.lng !== null ? { lat: order.lat, lng: order.lng } : null,
      },
      lines: lines.map((l) => ({
        id: l.id,
        name: l.name,
        options: l.options,
        removedIngredients: l.removedIngredients,
        note: l.note,
        image: l.image,
        unitPrice: l.unitPrice,
        quantity: l.quantity,
      })),
      count: lines.reduce((n, l) => n + l.quantity, 0),
      itemsTotal: order.itemsTotal,
      deliveryFee: order.deliveryFee,
      // As طلباتى counts it (earningSql).
      earning: order.driverFee ?? order.deliveryFee + order.deliveryDiscount,
      storeFromDriver: order.storeFromDriver,
      walletPaid: order.walletPaid,
      pointsPaid: order.pointsPaid,
      tip: order.tip,
      canGiveBack: OFFER_STATUSES.includes(order.status) && (await this.answered(this.db, driverId, orderId)) === 'accepted',
      asksCollected: asksCollected({ mode: order.mode, sendWhat: order.sendWhat, due: cashDue(order) }),
    };
  }

  /** وصلت للمتجر, خارج للتوصيل, تم التوصيل on his own order; the row is locked so a double tap moves it once. */
  /**
   * His step on the order. "delivered" may carry what he took (owner, 2026-12-20): more than the cash due,
   * at most CASH_EXTRA_MAX more (400 CASH_NOT_MORE, CASH_TOO_MUCH), only on an order that asks (409
   * CASH_NOT_ASKED); the extra goes to the customer's wallet in the same save and the customer is told.
   */
  async step(driverId: number, orderId: number, action: DriverAction, collected?: number): Promise<DriverOrderDetails> {
    const { row, status, moved, extra } = await this.db.transaction(async (tx) => {
      // His own row first, as accepting and giving back lock it.
      if (action === 'delivered') await this.driverRow(tx, driverId, true);
      const [row] = await tx
        .select()
        .from(orders)
        .where(and(eq(orders.id, orderId), eq(orders.driverId, driverId)))
        .for('update');
      if (!row) throw orderNotFound();
      const change = driverStep({ status: row.status, atStore: row.atStoreAt !== null }, action);
      if (!change) throw conflict('ORDER_STATUS', `The order is ${row.status}; "${action}" cannot happen now`);
      const due = cashDue(row);
      const taking = action === 'delivered' && collected !== undefined;
      if (taking) {
        if (!asksCollected({ mode: row.mode, sendWhat: row.sendWhat, due })) throw new ApiException(HttpStatus.CONFLICT, 'CASH_NOT_ASKED', 'This order has no cash to collect at the door');
        const problem = collectedProblem(collected, due);
        if (problem === 'not_more') throw new ApiException(HttpStatus.BAD_REQUEST, 'CASH_NOT_MORE', `Another amount must be more than the cash due (${due})`);
        if (problem === 'too_much') throw new ApiException(HttpStatus.BAD_REQUEST, 'CASH_TOO_MUCH', `At most ${CASH_EXTRA_MAX} more than the cash due`);
      }
      await tx
        .update(orders)
        .set({ ...(change.status ? { status: change.status } : {}), ...(change.atStore ? { atStoreAt: new Date() } : {}) })
        .where(eq(orders.id, orderId));
      if (change.status) await tx.insert(orderEvents).values({ orderId, status: change.status, byUserId: driverId });
      // Points come once the order is delivered (§8.16), and his speed points with them (§10).
      if (change.status === 'delivered') {
        await this.orders.delivered(tx, row);
        await this.speedPointsFor(tx, row);
        await tx.update(drivers).set({ skipsInRow: 0 }).where(eq(drivers.userId, driverId));
        if (taking) {
          await tx.update(orders).set({ cashCollected: collected }).where(eq(orders.id, orderId));
          await this.wallet.change(tx, row.customerId, orderId, cashExtra(collected, due));
        }
      }
      return { row, status: change.status ?? row.status, moved: change.status !== undefined, extra: taking ? cashExtra(collected, due) : 0 };
    });
    this.live.orderChanged(row, { id: orderId, status });
    // Delivered: its customer's map ends and his last spot is saved (live tracking, §10).
    if (status === 'delivered') await this.lastSpot(this.tracking.ended(driverId));
    if (extra > 0) {
      const code = codeOf(orderId);
      this.notices.tell([row.customerId], (locale) => notice('wallet_change', locale, { code, amount: formatMoney(extra, locale) }), { path: '/wallet', keep: true });
    }
    if (moved) {
      const code = codeOf(orderId);
      this.notices.tell([row.customerId], (locale) => customerStatusNotice(status, row.mode, code, locale), { path: `/order/${orderId}`, keep: true });
      // He left before the store marked it تم التجهيز (B4): the store is told; once ready it handed it over itself.
      if (status === 'out_for_delivery' && row.status === 'preparing') {
        void this.notices
          .storePartners(row.storeId)
          .then((partners) => this.notices.tell(partners, (locale) => notice('order_out_store', locale, { code }), { path: `/partner-order/${orderId}`, keep: true }))
          .catch((err: unknown) => this.log.warn(`Order ${orderId} leaving not told to the store: ${String(err)}`));
      }
    }
    return this.details(driverId, orderId);
  }

  /** Saving his last spot never fails the step that triggered it; it is retried at the next save. */
  private async lastSpot(saving: Promise<void>): Promise<void> {
    await saving.catch((err: unknown) => this.log.warn(`Last known spot not saved: ${String(err)}`));
  }

  // The admin's side.

  /**
   * The drivers' live map (§11): every delivery man not deleted; live while his spot is in memory and he
   * carries an order out for delivery, else his saved last known spot, else neither.
   */
  async map(): Promise<AdminDriverPin[]> {
    const rows = await this.db
      .select({ user: { id: users.id, firstName: users.firstName, lastName: users.lastName, phone: users.phone }, driver: drivers })
      .from(users)
      .leftJoin(drivers, eq(drivers.userId, users.id))
      .where(and(eq(users.role, 'driver'), isNull(users.deletedAt), isNull(users.disabledAt)))
      .orderBy(asc(users.id));
    const ids = rows.map((r) => r.user.id);
    const carried = ids.length
      ? await this.db
          .select({ id: orders.id, driverId: orders.driverId })
          .from(orders)
          .where(and(inArray(orders.driverId, ids), eq(orders.status, 'out_for_delivery'), eq(orders.mode, 'delivery')))
          .orderBy(asc(orders.id))
      : [];
    return rows.map(({ user, driver }) => {
      const spot = this.tracking.spotOf(user.id);
      const mine = carried.filter((o) => o.driverId === user.id).map((o) => ({ id: o.id, code: codeOf(o.id) }));
      const last = driver?.lastLat != null && driver.lastLng != null && driver.lastSeenAt ? { lat: driver.lastLat, lng: driver.lastLng, at: driver.lastSeenAt.toISOString() } : null;
      return { id: user.id, name: nameOf(user), phone: user.phone, live: spot && mine.length ? { ...spot, orders: mine } : null, last };
    });
  }

  async list(meId: number, q?: string): Promise<DriverAccount[]> {
    const where: (SQL | undefined)[] = [eq(users.role, 'driver'), isNull(users.deletedAt)];
    const query = q?.trim();
    if (query) {
      const pattern = `%${query.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
      where.push(or(like(sql`concat(${users.firstName}, ' ', ${users.lastName})`, pattern), like(users.phone, pattern)));
    }
    const rows = await this.db.select({ user: users, driver: drivers }).from(users).leftJoin(drivers, eq(drivers.userId, users.id)).where(and(...where)).orderBy(asc(users.id));
    const ids = rows.map((r) => r.user.id);
    const [working, missing, rates] = await Promise.all([this.workingIds(ids), this.documentsMissing(ids), this.acceptance(ids)]);
    return rows.map((r) => toDriverAccount(r.user, r.driver, working.has(r.user.id), meId, missing.get(r.user.id) ?? DRIVER_DOCUMENT_KINDS.length, rates.get(r.user.id)));
  }

  async create(meId: number, body: CreateAdminDto): Promise<CreatedAccount> {
    if (await this.users.phoneInUse(body.phone)) throw new ApiException(HttpStatus.CONFLICT, 'PHONE_TAKEN', 'This phone already has an account');
    const password = generatePassword();
    const id = await this.users.create({
      role: 'driver',
      phone: body.phone,
      firstName: body.firstName,
      lastName: body.lastName ?? '',
      passwordHash: await hashPassword(password),
    });
    await this.db.insert(drivers).values({ userId: id });
    return { account: await this.account(meId, id), password };
  }

  async resetPassword(id: number): Promise<GeneratedPassword> {
    await this.account(0, id);
    const password = generatePassword();
    await this.users.endSessions(id, { passwordHash: await hashPassword(password) });
    await this.sessions.revokeAllForUser(id);
    return { password };
  }

  /** A disabled delivery man is signed out at once and his shift ends. */
  async setDisabled(meId: number, id: number, disabled: boolean): Promise<DriverAccount> {
    await this.account(meId, id);
    if (disabled) {
      await this.users.endSessions(id, { disabledAt: new Date() });
      await this.sessions.revokeAllForUser(id);
      await this.db
        .update(shifts)
        .set({ endedAt: new Date() })
        .where(and(eq(shifts.driverId, id), isNull(shifts.endedAt), gt(shifts.endsAt, new Date())));
    } else {
      await this.users.update(id, { disabledAt: null });
    }
    return this.account(meId, id);
  }

  /** Before deleting him: 409 while an order not yet delivered is his, nobody else could finish it. */
  async assertNoCurrentOrders(meId: number, id: number): Promise<void> {
    await this.account(meId, id);
    const [row] = await this.db
      .select({ n: sql<number>`count(*)` })
      .from(orders)
      .where(and(eq(orders.driverId, id), inArray(orders.status, CURRENT_STATUSES)));
    if (Number(row?.n ?? 0) > 0) throw conflict('DRIVER_HAS_ORDERS', 'He is on an order not yet delivered');
  }

  /** His own week, or null to follow the global one. */
  async setSchedule(meId: number, id: number, schedule: WeekSchedule | null): Promise<DriverAccount> {
    await this.account(meId, id);
    await this.driverRow(this.db, id);
    await this.db.update(drivers).set({ schedule }).where(eq(drivers.userId, id));
    return this.account(meId, id);
  }

  /** His own delivery fee rule for his earnings (§8.7), or null to earn the customer's fee. Orders he already took keep theirs. */
  async setFee(meId: number, id: number, fee: DeliveryFeeRule | null): Promise<DriverAccount> {
    await this.account(meId, id);
    await this.driverRow(this.db, id);
    await this.db
      .update(drivers)
      .set({ baseFee: fee?.baseFee ?? null, baseKm: fee?.baseKm ?? null, perKm: fee?.perKm ?? null })
      .where(eq(drivers.userId, id));
    return this.account(meId, id);
  }

  /** The admin starts his shift after his own window closed. */
  async startFor(meId: number, id: number): Promise<DriverAccount> {
    const account = await this.account(meId, id);
    if (account.disabled) throw driverNotFound();
    await this.start(id, meId);
    return this.account(meId, id);
  }

  /**
   * The admin gives an order to a delivery man (the 🛵 in الطلبات): an accepted delivery the app's
   * captains bring, before it is delivered (C2: on its way too, a hand-over). Only a captain on shift
   * (409 DRIVER_OFF_SHIFT). It may replace the one who had it; he is pushed with a ring, the one who
   * had it is told, and his map for it ends. His earning is set again for him (the table's or his rule).
   */
  async assign(orderId: number, driverId: number): Promise<void> {
    const driver = await this.users.findLiveById(driverId);
    if (!driver || driver.role !== 'driver' || driver.disabledAt) throw driverNotFound();
    if (!(await this.notices.workingDrivers()).includes(driverId)) throw conflict('DRIVER_OFF_SHIFT', 'The captain is not on shift');
    const before = await this.db.transaction(async (tx) => {
      const [row] = await tx
        .select({ order: orders, deliveredBy: stores.deliveredBy })
        .from(orders)
        .innerJoin(stores, eq(stores.id, orders.storeId))
        .where(eq(orders.id, orderId))
        .for('update');
      if (!row) throw new ApiException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'No order has this id');
      const { order, deliveredBy } = row;
      if (!CURRENT_STATUSES.includes(order.status) || order.mode !== 'delivery' || deliveredByOf(order, { deliveredBy }) !== 'platform') {
        throw conflict('ORDER_STATUS', `The order is ${order.status}; it cannot be given to a delivery man now`);
      }
      if (order.driverId === driverId) return order;
      // Read again under a lock: disabling or deleting him waits for this, or this sees it.
      const [still] = await tx.select({ disabledAt: users.disabledAt, deletedAt: users.deletedAt }).from(users).where(eq(users.id, driverId)).for('update');
      if (!still || still.disabledAt || still.deletedAt) throw driverNotFound();
      const him = await this.driverRow(tx, driverId);
      await tx
        .update(orders)
        .set({ driverId, atStoreAt: null, takenAt: new Date(), driverFee: driverEarning(earningOf(order), feeRuleOf(him)) })
        .where(eq(orders.id, orderId));
      return order;
    });
    this.live.toDrivers(DRIVER_SOCKET_EVENTS.offerGone, { id: orderId });
    this.live.toDriver(driverId, DRIVER_SOCKET_EVENTS.order, { id: orderId });
    this.live.orderChanged(before, { id: orderId });
    if (before.driverId === driverId) return;
    const code = codeOf(orderId);
    this.notices.tell([driverId], (locale) => notice('order_assigned', locale, { code }), { path: `/driver-order/${orderId}`, keep: true, ring: true });
    if (before.driverId !== null) {
      const was = before.driverId;
      this.live.toDriver(was, DRIVER_SOCKET_EVENTS.order, { id: orderId });
      this.notices.tell([was], (locale) => notice('order_moved', locale, { code }), { path: '/driver', keep: true });
      if (before.status === 'out_for_delivery') await this.lastSpot(this.tracking.ended(was));
    }
  }

  /** C2 تعيين مندوب: the captains on shift, nearest to the store first (by their last spot), and what they carry. */
  async assignable(orderId: number): Promise<AssignableDriver[]> {
    const [order] = await this.db
      .select({ lat: stores.lat, lng: stores.lng })
      .from(orders)
      .innerJoin(stores, eq(stores.id, orders.storeId))
      .where(eq(orders.id, orderId));
    if (!order) throw new ApiException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'No order has this id');
    const ids = await this.notices.workingDrivers();
    if (!ids.length) return [];
    const rows = await this.db
      .select({ id: users.id, firstName: users.firstName, lastName: users.lastName, phone: users.phone, lastLat: drivers.lastLat, lastLng: drivers.lastLng })
      .from(users)
      .innerJoin(drivers, eq(drivers.userId, users.id))
      .where(and(inArray(users.id, ids), isNull(users.deletedAt), isNull(users.disabledAt)));
    const loads = await this.db
      .select({ id: orders.driverId, n: count() })
      .from(orders)
      .where(and(inArray(orders.driverId, ids), inArray(orders.status, CURRENT_STATUSES)))
      .groupBy(orders.driverId);
    const loadOf = new Map(loads.map((l) => [l.id, l.n]));
    const store = order.lat !== null && order.lng !== null ? { lat: order.lat, lng: order.lng } : null;
    const list = rows.map((r) => {
      const spot = this.tracking.spotOf(r.id) ?? (r.lastLat !== null && r.lastLng !== null ? { lat: r.lastLat, lng: r.lastLng } : null);
      return { id: r.id, name: nameOf(r), phone: r.phone, km: spot && store ? Math.round(distanceKm(spot, store) * 100) / 100 : null, load: loadOf.get(r.id) ?? 0 };
    });
    return list.sort((a, b) => (a.km ?? Infinity) - (b.km ?? Infinity) || a.load - b.load);
  }

  settingsOf(): Promise<DriverSettings> {
    return this.settings.get();
  }

  updateSettings(change: Partial<DriverSettings>): Promise<DriverSettings> {
    return this.settings.update(change);
  }

  // Helpers.

  private async account(meId: number, id: number): Promise<DriverAccount> {
    const [row] = await this.db
      .select({ user: users, driver: drivers })
      .from(users)
      .leftJoin(drivers, eq(drivers.userId, users.id))
      .where(and(eq(users.id, id), eq(users.role, 'driver'), isNull(users.deletedAt)));
    if (!row) throw driverNotFound();
    const [working, missing, rates] = await Promise.all([this.workingIds([id]), this.documentsMissing([id]), this.acceptance([id])]);
    return toDriverAccount(row.user, row.driver, working.has(id), meId, missing.get(id) ?? DRIVER_DOCUMENT_KINDS.length, rates.get(id));
  }

  /** Item 14: how many of the four documents each delivery man still lacks. */
  private async documentsMissing(ids: number[]): Promise<Map<number, number>> {
    if (!ids.length) return new Map();
    const rows = await this.db
      .select({ id: driverDocuments.driverId, n: sql<number>`count(*)` })
      .from(driverDocuments)
      .where(inArray(driverDocuments.driverId, ids))
      .groupBy(driverDocuments.driverId);
    return new Map(rows.map((r) => [r.id, DRIVER_DOCUMENT_KINDS.length - Number(r.n)]));
  }

  /** Who of these is on a shift now. */
  private async workingIds(ids: number[]): Promise<Set<number>> {
    if (!ids.length) return new Set();
    const rows = await this.db
      .select({ driverId: shifts.driverId })
      .from(shifts)
      .where(and(inArray(shifts.driverId, ids), isNull(shifts.endedAt), gt(shifts.endsAt, new Date())));
    return new Set(rows.map((r) => r.driverId));
  }

  /** His row, made on first use (drivers made before Phase 13 have none). `lock` holds it for the transaction. */
  private async driverRow(tx: Db | Tx, driverId: number, lock = false): Promise<DriverRow> {
    const find = () => {
      const q = tx.select().from(drivers).where(eq(drivers.userId, driverId));
      return lock ? q.for('update') : q;
    };
    const [row] = await find();
    if (row) return row;
    await tx.insert(drivers).values({ userId: driverId }).onDuplicateKeyUpdate({ set: { userId: driverId } });
    const [made] = await find();
    return made!;
  }

  private async activeShift(tx: Db | Tx, driverId: number, now: Date): Promise<ShiftRow | undefined> {
    const [row] = await tx
      .select()
      .from(shifts)
      .where(and(eq(shifts.driverId, driverId), isNull(shifts.endedAt), gt(shifts.endsAt, now)))
      .orderBy(desc(shifts.id))
      .limit(1);
    return row;
  }

  /** His shift running now or the next one, from his own week or the global one; a shift he already worked gives the one after. */
  private async nextShift(tx: Db | Tx, me: DriverRow, rules: DriverSettings, now: Date): Promise<ShiftTime | null> {
    const week = me.schedule ?? rules.schedule;
    const shift = shiftAt(week, now);
    if (!shift) return null;
    const [worked] = await tx
      .select({ id: shifts.id })
      .from(shifts)
      .where(and(eq(shifts.driverId, me.userId), eq(shifts.startsAt, shift.startsAt)))
      .limit(1);
    return worked ? shiftAt(week, shift.endsAt) : shift;
  }

  /** From taking it to delivering it, per km: the admin's levels give his speed points (§10). */
  private async speedPointsFor(tx: Tx, row: OrderRow): Promise<void> {
    if (!row.takenAt) return;
    const speed = minutesPerKm((Date.now() - row.takenAt.getTime()) / 60_000, row.distanceKm);
    const { speedLevels } = await this.settings.get(tx);
    await tx.update(orders).set({ minutesPerKm: speed, driverPoints: speedPoints(speed, speedLevels) }).where(eq(orders.id, row.id));
  }

  /** The order locked, when it is still an offer. */
  private async lockOffer(tx: Tx, orderId: number): Promise<OrderRow> {
    const order = await this.openOffer(tx, orderId);
    if (!order) throw conflict('OFFER_TAKEN', 'This offer is no longer open');
    return order;
  }

  private async openOffer(tx: Tx, orderId: number): Promise<OrderRow | undefined> {
    const [row] = await tx
      .select({ order: orders, deliveredBy: stores.deliveredBy })
      .from(orders)
      .innerJoin(stores, eq(stores.id, orders.storeId))
      .where(eq(orders.id, orderId))
      .for('update');
    return row && isOffer(row.order, row.deliveredBy) ? row.order : undefined;
  }
}

function toDriverOrder(order: OrderRow, store: { name: string }, area: string | null): DriverOrder {
  return {
    id: order.id,
    code: codeOf(order.id),
    status: order.status,
    atStore: order.atStoreAt !== null,
    store: { name: store.name },
    area: areaOf(order, area),
    // تحصيل النقود: what the wallet did not pay.
    total: cashDue(order),
    createdAt: order.createdAt.toISOString(),
  };
}

function toDriverAccount(user: UserRow, driver: DriverRow | null, onShift: boolean, meId: number, documentsMissing: number, acceptance = acceptanceRate(0, 0)): DriverAccount {
  const now = new Date();
  return {
    ...toStaffAccount(user, meId),
    onShift,
    blockedUntil: driver?.blockedUntil && driver.blockedUntil > now ? driver.blockedUntil.toISOString() : null,
    schedule: driver?.schedule ?? null,
    fee: driver ? feeRuleOf(driver) : null,
    documentsMissing,
    acceptance,
  };
}

/** Where he stands, with nothing counted. */
const uncounted = (me: DriverRow): SkipResult => ({ outcome: null, skipsInRow: me.skipsInRow, blockedUntil: iso(me.blockedUntil && me.blockedUntil > new Date() ? me.blockedUntil : null) });

/** His own fee rule, when the admin set all three. */
/** C1: an order priced by the distance table pays its row's captain amount. */
const earningOf = (order: OrderRow) => ({ ...order, tierDriverAmount: order.tierSnapshot?.driverAmount ?? null });

function feeRuleOf(driver: DriverRow): DeliveryFeeRule | null {
  const { baseFee, baseKm, perKm } = driver;
  return baseFee !== null && baseKm !== null && perKm !== null ? { baseFee, baseKm, perKm } : null;
}
