import { BadRequestException, HttpStatus, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import {
  FINISHED_ORDER_STATUSES,
  type AdminCancelInput,
  ADMIN_CANCEL_REASONS,
  type CancelParty,
  type CancelReason,
  cancelProblem,
  cancelReasonLabel,
  canAdminCancel,
  canCustomerCancel,
  type CustomerCancelInput,
  CUSTOMER_CANCEL_REASONS,
  type OrderCancel,
  STORE_REJECT_REASONS,
  linesPayout,
  resolvePercent,
  ADMIN_ORDERS_PAGE,
  cashDue,
  cashExtra,
  takeBackPlan,
  type AdminOrder,
  type AdminOrderCounts,
  type AdminOrderReceipt,
  canReorder,
  isTracked,
  type CustomerOrderDetails,
  type MyOrder,
  customerStatusNotice,
  orderEta,
  type OrderStatusInput,
  statusJump,
  type EditLine,
  formatMoney,
  type OrderEditForm,
  type OrderEditInput,
  type OrderEditLineInput,
  type OrderEditMoney,
  type OrderEditResult,
  orderEditProblem,
  recalculateOrder,
  unitPrice,
  driverEarning,
  type DeliveredBy,
  deliveredByOf,
  type DeliveryFeeRule,
  notice,
  type OrderLine,
  type ReorderResult,
  type CheckoutQuote,
  type CheckoutQuoteInput,
  type CustomerCart,
  type CustomerOrder,
  deliveryPrice,
  type DeliveryTier,
  deliverySlots,
  distanceKm,
  DRIVER_SOCKET_EVENTS,
  type LatLng,
  nextStatus,
  ORDER_SOCKET_EVENTS,
  ORDER_STATUSES,
  type OrderStatus,
  type PartnerAction,
  type PartnerOrder,
  type PartnerOrderCounts,
  type PartnerOrderDetails,
  type PartnerOrderStatusEvent,
  payout,
  type PlacedOrder,
  type PlaceOrderInput,
  pointsPay,
  pointsEarned,
  earnBase,
  deliveryDiscount,
  tipAllowed,
  productSaving,
  storeItemsBase,
  type OrderRequest,
  type PharmacyRequest,
  prescriptionCheckNeeded,
  requestComplete,
  requestPricedNotice,
  RING_AGAIN_SECONDS,
  APPROVAL_MINUTES,
  approvalExpired,
  approveBy,
  type SendInput,
  sendSizeExtra,
} from '@tawsela/shared';
import { Cron, CronExpression } from '@nestjs/schedule';
import { and, asc, count as countRows, desc, eq, inArray, isNull, like, lt, lte, ne, notInArray, or, type SQL, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/mysql-core';
import { ApiException } from '../../common/api-exception.js';
import { type Db, InjectDb } from '../../core/db/db.module.js';
import { prepared } from '../../core/db/prepared.js';
import { type Tx, addresses, type AddressRow, carts, supportChats, products, storeCategories, type StoreRow, stores, ratings, users, drivers, coupons, orderEvents, orderLines, type OrderLineRow, type OrderRow, orders  } from '@tawsela/db';
import { AddressesService } from '../addresses/addresses.service.js';
import { CartService } from '../cart/cart.service.js';
import { StoreDeliverySwitch } from '../catalog/store-delivery.js';
import { cairoMinuteOfDay, locationOf, storeIsOpen } from '../catalog/store-view.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { WalletService } from '../wallet/wallet.service.js';
import { PointsService } from '../points/points.service.js';
import { InvitesService } from '../invites/invites.service.js';
import { type AppliedCoupon, OffersService } from '../offers/offers.service.js';
import { nameOf } from '../audit/audit.service.js';
import { signedFile } from '../uploads/private-files.js';
import { areaOf, customerZones, offerEvent, OFFER_STATUSES, sendOf, storeZones } from './driver-offers.js';
import { OrdersGateway } from './orders.gateway.js';
import { noSendPrice, sendOff, SendService } from './send.service.js';
import { TrackingService } from './tracking.service.js';
import { AdminAlertsService } from '../alerts/alerts.service.js';
// Last: it reaches the orders schema through its own, which must not load before the catalog's.
import { orderChatUnread } from '../order-chat/order-chat-unread.js';

/** The delivery man, joined beside the customer (both are users). */
const driverUsers = alias(users, 'driver_users');
/** LIKE '%…%' with the search's own % and _ taken as written. */
const containing = (q: string) => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

/**
 * الطلبات' search (owner, 2026-12-20): the code (#101508 or 1508), the customer's name or phone (the
 * account's or the order's), the store's name, the driver's name or phone. Needs users, stores and
 * driverUsers joined.
 */
function adminSearch(raw: string | undefined): SQL | undefined {
  const q = (raw ?? '').replace(/^#/, '').trim();
  if (!q) return undefined;
  const pattern = containing(q);
  const n = /^\d+$/.test(q) ? Number(q) : null;
  return or(
    ...(n !== null && Number.isSafeInteger(n) ? [eq(orders.id, n >= 100000 ? n - 100000 : n)] : []),
    sql`concat(${users.firstName}, ' ', ${users.lastName}) like ${pattern}`,
    like(users.phone, pattern),
    like(orders.phone, pattern),
    like(stores.name, pattern),
    sql`concat(${driverUsers.firstName}, ' ', ${driverUsers.lastName}) like ${pattern}`,
    like(driverUsers.phone, pattern),
  );
}

/** A sub-category's main category, joined beside it (D3). */
const mainCategories = alias(storeCategories, 'main_categories');

const cents = (n: number) => Math.round(n * 100) / 100;
const hhmm = (time: string) => time.slice(0, 5);
const badAddress = () => new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, 'CHECKOUT_ADDRESS', 'Delivery to this spot is not available from this store');

/** C2: an edit's preview runs the whole edit, then rolls it back by throwing this. */
const PREVIEW = Symbol('preview');
const OVER_STATUSES: readonly OrderStatus[] = ['delivered', 'cancelled', 'rejected'];
const editRefused = (status: HttpStatus, code: 'ORDER_EDIT_CLOSED' | 'ORDER_EDIT_DISCOUNT' | 'ORDER_EDIT_LINES' | 'ORDER_EDIT_PRODUCT' | 'ORDER_EDIT_ADDRESS', message: string) =>
  new ApiException(status, code, message);

/** "#506898": six digits, like Tawsilty's order numbers. */
const codeOf = (id: number) => String(100000 + id);

/** Everything the bill depends on, worked out in one place for the quote and the order. */
interface Bill extends CheckoutQuote {
  /** The cart paid for; null for a pharmacy request. */
  cart: CustomerCart | null;
  request: PharmacyRequest | null;
  store: StoreRow;
  address: AddressRow | null;
  spot: LatLng | null;
  /** A store's free delivery: what it took off the fee (who pays it is the offer's). */
  freeDeliveryWaived: number;
  /** C1: the distance table's row the bill used, kept on the order; null off the table. */
  tier: DeliveryTier | null;
  /** The code typed, once it passed its checks. */
  applied: AppliedCoupon | null;
}

/** Checkout and orders (contract §8.7, §11 الطلبات). Cash on delivery only (§15.1 #2). */
@Injectable()
export class OrdersService implements OnModuleInit {
  private readonly log = new Logger(OrdersService.name);

  constructor(
    @InjectDb() private readonly db: Db,
    private readonly carts: CartService,
    private readonly addresses: AddressesService,
    private readonly settings: SettingsService,
    private readonly live: OrdersGateway,
    private readonly notices: NotificationsService,
    private readonly wallet: WalletService,
    private readonly points: PointsService,
    private readonly invites: InvitesService,
    private readonly offers: OffersService,
    private readonly send: SendService,
    private readonly tracking: TrackingService,
    private readonly alerts: AdminAlertsService,
    private readonly delivery: StoreDeliverySwitch,
  ) {}

  onModuleInit(): void {
    this.delivery.listen((storeId, now) => this.storeDeliverySwitched(storeId, now));
  }

  /**
   * The admin switched who delivers for a store: its orders nobody took yet leave every delivery man's
   * phone at once, or are offered to them. One already taken stays with its captain (deliveredByOf).
   */
  private async storeDeliverySwitched(storeId: number, now: DeliveredBy): Promise<void> {
    const waiting = await this.db
      .select({ id: orders.id })
      .from(orders)
      .where(and(eq(orders.storeId, storeId), inArray(orders.status, OFFER_STATUSES), eq(orders.mode, 'delivery'), isNull(orders.driverId)))
      .orderBy(asc(orders.id));
    for (const { id } of waiting) {
      if (now === 'platform') await this.offerToDrivers(id);
      else this.live.toDrivers(DRIVER_SOCKET_EVENTS.offerGone, { id });
      // The store's own screens change their buttons with it.
      this.live.toStore(storeId, ORDER_SOCKET_EVENTS.status, { id } satisfies PartnerOrderStatusEvent);
    }
  }

  quote(userId: number, input: CheckoutQuoteInput): Promise<CheckoutQuote> {
    return this.db.transaction(async (tx) => {
      const { cart: _cart, request: _request, store: _store, address: _address, spot: _spot, applied: _applied, ...quote } = await this.bill(tx, userId, input);
      return quote;
    });
  }

  /**
   * Places the order at the bill the customer saw, then empties the cart. The customer's row is
   * locked first, so racing taps and cart edits run one after another; a repeated request id gives
   * back the order it already placed.
   */
  async place(userId: number, input: PlaceOrderInput): Promise<PlacedOrder> {
    let newId: number | undefined;
    const placed = await this.db.transaction(async (tx) => {
      const [user] = await tx.select({ id: users.id }).from(users).where(and(eq(users.id, userId), isNull(users.deletedAt))).for('update');
      if (!user) throw new ApiException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Cart or item not found');
      const [placed] = await tx
        .select({ id: orders.id, mode: orders.mode, addressId: orders.addressId, scheduledFor: orders.scheduledFor })
        .from(orders)
        .where(and(eq(orders.customerId, userId), eq(orders.requestId, input.requestId)));
      if (placed) {
        // The same tap again gives the order back; a retry that changed the time or the address
        // would otherwise be told the order went as asked.
        const slot = placed.scheduledFor === null ? null : cairoMinuteOfDay(placed.scheduledFor);
        const sameSlot = input.slot === null ? slot === null : slot !== null && slot === input.slot % 1440;
        // A pickup never used an address, so one sent with it does not count.
        const sameAddress = placed.mode === 'pickup' || (placed.addressId ?? undefined) === input.addressId;
        if (!sameSlot || !sameAddress) {
          throw new ApiException(HttpStatus.CONFLICT, 'CHECKOUT_ALREADY_PLACED', 'This order was already placed with another time or address; see طلباتي');
        }
        return { order: await this.customerOrder(tx, placed.id) };
      }

      // The cart was emptied, or ordered from another phone, since the checkout screen loaded.
      if (input.cartId !== undefined) {
        const [cart] = await tx.select({ id: carts.id }).from(carts).where(and(eq(carts.id, input.cartId), eq(carts.userId, userId)));
        if (!cart) {
          throw new ApiException(HttpStatus.CONFLICT, 'CHECKOUT_CART_CHANGED', 'The cart changed since the checkout screen loaded');
        }
      }
      // A pharmacy request has no items price yet, so points are not offered on it [Owner, 2026-11-26].
      if (input.request && (input.expectedPointsSpent ?? 0) > 0) throw new BadRequestException('Points do not pay a pharmacy request');
      const bill = await this.bill(tx, userId, input, true);
      if (bill.total !== input.expectedTotal) {
        throw new ApiException(HttpStatus.CONFLICT, 'CHECKOUT_TOTAL_CHANGED', 'The bill changed; check it again');
      }
      if (input.slot !== null && !bill.slots.includes(input.slot)) {
        throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, 'CHECKOUT_SLOT', 'This delivery time is no longer offered');
      }
      // "رصيد المحفظة" pays what it holds, up to the total; a balance that moved since the screen
      // loaded is a changed bill. The customer's row is locked, so nothing spends it meanwhile.
      const expectedWalletPaid = input.expectedWalletPaid ?? 0;
      const plan = expectedWalletPaid > 0 ? await this.wallet.plan(tx, userId, bill.store.vertical, bill.total, bill.itemsTotal) : undefined;
      const walletPaid = plan?.paid ?? 0;
      if (walletPaid !== expectedWalletPaid) {
        throw new ApiException(HttpStatus.CONFLICT, 'CHECKOUT_TOTAL_CHANGED', 'The wallet balance changed; check the bill again');
      }
      // Then "نقاطي" on what the wallet left [Owner, 2026-11-26: wallet first], with the same check.
      const expectedPointsSpent = input.expectedPointsSpent ?? 0;
      const spent = expectedPointsSpent > 0 ? pointsPay(bill.pointsBalance, cents(bill.total - walletPaid), bill.points) : { points: 0, value: 0 };
      if (spent.points !== expectedPointsSpent) {
        throw new ApiException(HttpStatus.CONFLICT, 'CHECKOUT_TOTAL_CHANGED', 'The points or their rules changed; check the bill again');
      }

      const now = new Date();
      now.setSeconds(0, 0);
      const scheduledFor = input.slot === null ? null : new Date(now.getTime() + (input.slot - cairoMinuteOfDay(now)) * 60_000);
      const rule = await this.settings.delivery(tx);
      const payoutOption = bill.store.payoutOption ?? rule.payoutOption;
      const appPercent = bill.store.appPercent ?? rule.appPercent;
      const { address, spot, applied } = bill;
      // Who pays each discount [Owner, 2026-11-26: set per offer]: the store is paid on its full prices
      // less what it pays itself. A store bringing its own orders keeps no fee to waive.
      const appProductSaving = (bill.cart?.lines ?? []).reduce((n, l) => (l.product.discountPaidBy === 'app' ? n + productSaving(l.product) * l.quantity : n), 0);
      // Only a store's free delivery: the distance table's own discount is the app's (C1).
      const waived = bill.freeDeliveryWaived;
      const delivery = waived > 0 ? { discount: waived, paidBy: bill.store.freeDeliveryPaidBy } : null;
      const coupon = applied ? { discount: applied.discount, paidBy: applied.row.paidBy } : null;
      const base = storeItemsBase({
        itemsTotal: bill.itemsTotal,
        appProductSaving: cents(appProductSaving),
        coupon,
        delivery: bill.store.deliveredBy === 'platform' ? delivery : null,
      });
      // D3: each line pays its own percent (product, category, main category, store, global), fixed now.
      const cartLines = bill.cart?.lines ?? [];
      const percents = await this.linePercents(tx, cartLines.map((l) => l.product.id), bill.store.appPercent, rule.appPercent);
      const split = cartLines.length
        ? linesPayout(
            cartLines.map((l) => ({
              gross: l.unitPrice * l.quantity + (l.product.discountPaidBy === 'app' ? productSaving(l.product) * l.quantity : 0),
              percent: percents.get(l.product.id) ?? appPercent,
            })),
            base,
            payoutOption,
          )
        : null;
      // "اطلب دليفري" has nothing to prepare: its order goes straight to the delivery men [Owner, 2026-11-26].
      // Only when the app's delivery men carry it: a store delivering itself is never announced to them.
      const straightToDrivers = bill.store.vertical === 'courier' && bill.mode === 'delivery' && bill.store.deliveredBy === 'platform';
      const status: OrderStatus = straightToDrivers ? 'ready' : 'pending_review';
      const [created] = await tx
        .insert(orders)
        .values({
          customerId: userId,
          status,
          storeId: bill.store.id,
          requestId: input.requestId,
          mode: bill.mode,
          addressId: address?.id ?? null,
          addressText: address ? addressText(address) : null,
          phone: address?.phone ?? null,
          lat: spot?.lat ?? null,
          lng: spot?.lng ?? null,
          distanceKm: bill.distanceKm === null ? null : Math.round(bill.distanceKm * 1000) / 1000,
          scheduledFor,
          note: bill.cart?.note ?? '',
          requestKind: bill.request?.kind ?? null,
          requestImage: bill.request?.image ?? null,
          requestText: bill.request ? bill.request.text.trim() : null,
          itemsTotal: bill.itemsTotal,
          deliveryFee: bill.deliveryFee,
          serviceFee: bill.serviceFee,
          tierSnapshot: bill.tier,
          deliveryDiscount: waived,
          deliveryPaidBy: delivery?.paidBy ?? null,
          couponId: applied?.row.id ?? null,
          couponCode: applied?.row.code ?? null,
          couponDiscount: coupon?.discount ?? 0,
          couponPaidBy: coupon?.paidBy ?? null,
          appProductSaving: cents(appProductSaving),
          total: bill.total,
          tip: bill.tip,
          walletPaid,
          invitePaid: cents((plan?.credits ?? []).reduce((n, c) => n + c.amount, 0)),
          pointsSpent: spent.points,
          pointsPaid: spent.value,
          // Points are earned on what the items cost the customer (§8.16): less the code and the points.
          pointsEarned: pointsEarned(earnBase(cents(bill.itemsTotal - (coupon?.discount ?? 0)), spent.value), bill.points.earnEvery),
          payoutOption,
          appPercent,
          ...(split ? split.payout : payout(base, payoutOption, appPercent)),
        })
        .$returningId();
      const orderId = created!.id;
      await this.wallet.pay(tx, userId, orderId, plan);
      await this.points.spend(tx, userId, orderId, spent.points);
      if (applied) await this.offers.use(tx, applied.row.id, userId, orderId);
      if (bill.cart) await tx.insert(orderLines).values(
        bill.cart.lines.map((line, i) => {
          const options = line.product.optionGroups.flatMap((g) => g.options.filter((o) => line.optionIds.includes(o.id)).map((o) => o.name));
          const removed = line.product.ingredients.filter((i) => line.removedIngredientIds.includes(i.id)).map((i) => i.name);
          return {
            orderId,
            productId: line.product.id,
            name: line.product.name,
            options,
            removedIngredients: removed,
            optionIds: line.optionIds,
            removedIngredientIds: line.removedIngredientIds,
            image: line.product.image,
            note: line.note,
            unitPrice: line.unitPrice,
            quantity: line.quantity,
            appPercent: percents.get(line.product.id) ?? appPercent,
            appShare: split?.lines[i]?.appShare ?? 0,
          };
        }),
      );
      await tx.insert(orderEvents).values({ orderId, status, byUserId: userId });
      if (bill.cartId !== null) await this.carts.clear(tx, bill.cartId);
      newId = orderId;
      return { order: await this.customerOrder(tx, orderId) };
    });
    // Only once it is saved, and only the first time: the store's phones ring for it (§9). The order
    // stands either way, so a failure here is logged, never answered as a failed order (the store's
    // lists still show it).
    if (newId !== undefined) {
      const id = newId;
      this.alerts.orderPlaced(id);
      const told = placed.order.status === 'ready' ? this.offerToDrivers(id) : this.announce(placed.order, id);
      await told.catch((err: unknown) => this.log.warn(`New order ${id} not announced: ${String(err)}`));
    }
    return placed;
  }

  /**
   * "اطلب طيار" (L7 #18): the pair's price plus the size's extra, as the customer saw it. Nothing to
   * prepare, so it goes straight to the riders; the sender pays it in cash at pickup (no wallet,
   * points, code or tip). A repeated request id gives back the order it already placed.
   */
  async placeSend(userId: number, input: SendInput): Promise<PlacedOrder> {
    let newId: number | undefined;
    const placed = await this.db.transaction(async (tx) => {
      const [user] = await tx.select({ id: users.id, phone: users.phone }).from(users).where(and(eq(users.id, userId), isNull(users.deletedAt))).for('update');
      if (!user) throw myOrderNotFound();
      const [again] = await tx.select({ id: orders.id }).from(orders).where(and(eq(orders.customerId, userId), eq(orders.requestId, input.requestId)));
      if (again) return { order: await this.customerOrder(tx, again.id) };

      const store = await this.send.courier(tx);
      if (!store) throw sendOff();
      if (!storeIsOpen(store, new Date())) throw new ApiException(HttpStatus.CONFLICT, 'CART_STORE_CLOSED', 'The store is closed');
      const pair = await this.send.priceOf(tx, input.from.zoneId, input.to.zoneId);
      if (!pair) throw noSendPrice();
      const total = cents(pair.price + sendSizeExtra(input.size));
      if (total !== input.expectedTotal) throw new ApiException(HttpStatus.CONFLICT, 'CHECKOUT_TOTAL_CHANGED', 'The price changed; check it again');

      const rule = await this.settings.delivery(tx);
      const payoutOption = store.payoutOption ?? rule.payoutOption;
      const appPercent = store.appPercent ?? rule.appPercent;
      const to = input.to.text.trim();
      const [created] = await tx
        .insert(orders)
        .values({
          customerId: userId,
          status: 'ready',
          storeId: store.id,
          requestId: input.requestId,
          mode: 'delivery',
          addressText: `${pair.to}، ${to}`,
          phone: user.phone,
          sendWhat: input.what,
          sendSize: input.size,
          sendFromZoneId: input.from.zoneId,
          sendFromZone: pair.from,
          sendFromText: input.from.text.trim(),
          sendToZoneId: input.to.zoneId,
          sendToZone: pair.to,
          sendToText: to,
          itemsTotal: 0,
          deliveryFee: total,
          total,
          payoutOption,
          appPercent,
          ...payout(0, payoutOption, appPercent),
        })
        .$returningId();
      const orderId = created!.id;
      await tx.insert(orderEvents).values({ orderId, status: 'ready', byUserId: userId });
      newId = orderId;
      return { order: await this.customerOrder(tx, orderId) };
    });
    if (newId !== undefined) {
      const id = newId;
      this.alerts.orderPlaced(id);
      await this.offerToDrivers(id).catch((err: unknown) => this.log.warn(`Send order ${id} not announced: ${String(err)}`));
    }
    return placed;
  }

  /**
   * "موافق" on a priced pharmacy request (L7 #19): it goes to the pharmacy to prepare, and to the
   * riders when they deliver it. After the 30 minutes it is cancelled instead (ORDER_APPROVAL_EXPIRED).
   */
  async approve(userId: number, id: number): Promise<CustomerOrderDetails> {
    const { row, expired } = await this.db.transaction(async (tx) => {
      const row = await this.awaiting(tx, userId, id);
      if (approvalExpired(row.pricedAt!, new Date())) {
        await this.stop(tx, row, { status: 'cancelled', party: 'customer', reason: 'approval_expired', byUserId: null });
        return { row, expired: true };
      }
      await tx.update(orders).set({ status: 'preparing' }).where(eq(orders.id, id));
      await tx.insert(orderEvents).values({ orderId: id, status: 'preparing', byUserId: userId });
      return { row, expired: false };
    });
    if (expired) {
      this.afterCancel(row, true);
      throw new ApiException(HttpStatus.CONFLICT, 'ORDER_APPROVAL_EXPIRED', `The ${APPROVAL_MINUTES} minutes to approve the price are over`);
    }
    this.live.orderChanged(row, { id, status: 'preparing' });
    // The approval is saved: telling the pharmacy and the riders may fail on its own, as placing an
    // order allows, without failing the answer or keeping the riders from their offer.
    const code = codeOf(id);
    await this.notices
      .storePartners(row.storeId)
      .then((partners) => this.notices.tell(partners, (locale) => notice('order_approved', locale, { code }), { path: `/partner-order/${id}`, keep: true }))
      .catch((err: unknown) => this.log.warn(`Approved order ${id}: pharmacy not told: ${String(err)}`));
    await (async () => {
      const [store] = await this.db.select({ deliveredBy: stores.deliveredBy }).from(stores).where(eq(stores.id, row.storeId));
      if (row.mode === 'delivery' && store?.deliveredBy === 'platform') await this.offerToDrivers(id);
    })().catch((err: unknown) => this.log.warn(`Approved order ${id} not offered to riders: ${String(err)}`));
    return this.details(userId, id);
  }

  /** "مش موافق" on a priced pharmacy request (L7 #19): cancelled, with the wallet's money back. */
  async decline(userId: number, id: number): Promise<CustomerOrderDetails> {
    const row = await this.db.transaction(async (tx) => {
      const row = await this.awaiting(tx, userId, id);
      await this.stop(tx, row, { status: 'cancelled', party: 'customer', reason: 'price_declined', byUserId: userId });
      return row;
    });
    this.afterCancel(row, false);
    return this.details(userId, id);
  }

  /**
   * Every minute: a priced request the customer did not approve within the 30 minutes is cancelled
   * (L7 #19). The customer is told they can send it to another pharmacy, and the pharmacy is told.
   */
  @Cron(CronExpression.EVERY_MINUTE)
  async expireApprovals(): Promise<void> {
    const due = new Date(Date.now() - APPROVAL_MINUTES * 60_000);
    const rows = await this.db
      .select({ id: orders.id })
      .from(orders)
      .where(and(eq(orders.status, 'awaiting_approval'), lte(orders.pricedAt, due)))
      .limit(200);
    for (const { id } of rows) {
      const row = await this.db.transaction(async (tx) => {
        const [found] = await tx.select().from(orders).where(eq(orders.id, id)).for('update');
        if (found?.status !== 'awaiting_approval' || !approvalExpired(found.pricedAt!, new Date())) return null;
        await this.stop(tx, found, { status: 'cancelled', party: 'customer', reason: 'approval_expired', byUserId: null });
        return found;
      });
      if (row) this.afterCancel(row, true);
    }
  }

  /** When each store with an order waiting last rang again. One API process runs this; two would ring twice. */
  private readonly rangAgain = new Map<number, Date>();

  /**
   * A new order rings until the store accepts or rejects it, or it is cancelled (owner, 2026-12-21):
   * with the app closed the phone plays one push's tone, so it is sent again every RING_AGAIN_SECONDS.
   * One per store, for the oldest waiting. Looking every 5 seconds keeps the quiet between tones short.
   */
  @Cron(CronExpression.EVERY_5_SECONDS)
  async ringAgain(at = new Date()): Promise<void> {
    const waiting = await this.db
      .select({ id: orders.id, storeId: orders.storeId, createdAt: orders.createdAt })
      .from(orders)
      .where(eq(orders.status, 'pending_review'))
      .orderBy(asc(orders.id));
    const oldest = new Map<number, (typeof waiting)[number]>();
    for (const o of waiting) if (!oldest.has(o.storeId)) oldest.set(o.storeId, o);
    for (const storeId of this.rangAgain.keys()) if (!oldest.has(storeId)) this.rangAgain.delete(storeId);
    for (const [storeId, o] of oldest) {
      const last = Math.max(o.createdAt.getTime(), this.rangAgain.get(storeId)?.getTime() ?? 0);
      if (at.getTime() - last < RING_AGAIN_SECONDS * 1000) continue;
      this.rangAgain.set(storeId, at);
      const code = codeOf(o.id);
      this.notices.tell(await this.notices.storePartners(storeId), (locale) => notice('new_order', locale, { code }), { path: `/partner-order/${o.id}`, keep: false, ring: 'again' });
    }
  }

  /** One of the customer's own orders, locked, while it waits for their OK. */
  private async awaiting(tx: Tx, userId: number, id: number): Promise<OrderRow> {
    const [row] = await tx.select().from(orders).where(and(eq(orders.id, id), eq(orders.customerId, userId))).for('update');
    if (!row) throw myOrderNotFound();
    if (row.status !== 'awaiting_approval' || row.pricedAt === null) {
      throw new ApiException(HttpStatus.CONFLICT, 'ORDER_STATUS', `The order is ${row.status}; it is not waiting for your approval`);
    }
    return row;
  }

  /**
   * Stops an order, cancelled or rejected, in the caller's save: who is responsible, why, the stage it
   * had and when (D1); the wallet money, points and code come back [Owner, 2026-11-26].
   */
  private async stop(
    tx: Tx,
    row: OrderRow,
    end: { status: 'cancelled' | 'rejected'; party: CancelParty; reason: CancelReason | null; note?: string | null; byUserId: number | null },
  ): Promise<void> {
    const note = end.note?.trim() || null;
    await tx
      .update(orders)
      .set({ status: end.status, cancelParty: end.party, cancelReason: end.reason, cancelNote: note, cancelStage: row.status, cancelledAt: new Date() })
      .where(eq(orders.id, row.id));
    await tx.insert(orderEvents).values({ orderId: row.id, status: end.status, byUserId: end.byUserId });
    await this.wallet.refund(tx, row.customerId, row.id, row.walletPaid);
    await this.points.refund(tx, row.customerId, row.id, row.pointsSpent);
    await this.offers.release(tx, row.id);
  }

  /** "إلغاء الطلب" in the app (D1): only while قيد المراجعة, with a reason from the customer's list. */
  async customerCancel(userId: number, id: number, input: CustomerCancelInput): Promise<CustomerOrderDetails> {
    checkReason(CUSTOMER_CANCEL_REASONS, input);
    const row = await this.db.transaction(async (tx) => {
      const [found] = await tx.select().from(orders).where(and(eq(orders.id, id), eq(orders.customerId, userId))).for('update');
      if (!found) throw myOrderNotFound();
      if (!canCustomerCancel(found.status)) throw new ApiException(HttpStatus.CONFLICT, 'ORDER_STATUS', `The order is ${found.status}; it can be cancelled only while under review`);
      await this.stop(tx, found, { status: 'cancelled', party: 'customer', reason: input.reason, note: input.note, byUserId: userId });
      return found;
    });
    this.afterStop(row, input.reason, input.note, { customer: false }, null);
    return this.details(userId, id);
  }

  /** الطلبات › إلغاء الطلب (D1): any order not over yet, with who is responsible, a reason and a note. */
  async adminCancel(adminId: number, id: number, input: AdminCancelInput): Promise<AdminOrder> {
    checkReason(ADMIN_CANCEL_REASONS, input);
    const row = await this.db.transaction(async (tx) => {
      const [found] = await tx.select().from(orders).where(eq(orders.id, id)).for('update');
      if (!found) throw new ApiException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'No order has this id');
      if (!canAdminCancel(found.status)) throw new ApiException(HttpStatus.CONFLICT, 'ORDER_STATUS', `The order is ${found.status}; it is over`);
      await this.stop(tx, found, { status: 'cancelled', party: input.party, reason: input.reason, note: input.note, byUserId: adminId });
      return found;
    });
    this.afterStop(row, input.reason, input.note, { customer: true }, adminId);
    const [shown] = await this.adminRows(eq(orders.id, id));
    return shown!;
  }

  /**
   * C2 تغيير الحالة: any status, in one save with every effect of the jump (statusJump): delivering
   * gives the points and the inviter's reward, stopping gives back the wallet money, points and code,
   * and going back undoes them, or is refused (409 POINTS_SPENT, INVITE_REWARD_SPENT, DRIVER_SETTLED,
   * WALLET_SPENT, COUPON_USED_UP) with nothing changed [Owner, 2026-12-15]. A stop through here is the
   * operations' with the admin's note; the cancel dialog keeps the full party and reason.
   */
  async adminStatus(adminId: number, id: number, input: OrderStatusInput): Promise<{ order: AdminOrder; from: OrderStatus }> {
    const to = input.status;
    const note = input.note?.trim() || null;
    const row = await this.db.transaction(async (tx) => {
      const [found] = await tx.select().from(orders).where(eq(orders.id, id)).for('update');
      if (!found) throw new ApiException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'No order has this id');
      const steps = statusJump(found.status, to);
      if (!steps) throw new ApiException(HttpStatus.CONFLICT, 'ORDER_STATUS', `The order is already ${to}`);
      for (const step of steps) {
        if (step === 'undeliver') {
          if (found.driverSettlementId !== null) throw new ApiException(HttpStatus.CONFLICT, 'DRIVER_SETTLED', "The captain's account was settled with this order in it");
          // The extra the driver took leaves the wallet (owner, 2026-12-20); spent, only on the admin's say-so.
          const extra = cashExtra(found.cashCollected, cashDue(found));
          if (extra > 0) {
            const back = takeBackPlan(extra, await this.wallet.balanceOf(tx, found.customerId), input.force === true);
            if (back === 'spent') throw new ApiException(HttpStatus.CONFLICT, 'CASH_EXTRA_SPENT', 'The customer already spent the change the driver added to the wallet');
            await this.wallet.takeBackChange(tx, found.customerId, id, back.take, back.writtenOff);
          }
          if (found.cashCollected !== null) await tx.update(orders).set({ cashCollected: null }).where(eq(orders.id, id));
          await this.points.takeBack(tx, found.customerId, id, found.pointsEarned, 'earned');
          const [others] = await tx
            .select({ n: countRows() })
            .from(orders)
            .where(and(eq(orders.customerId, found.customerId), eq(orders.status, 'delivered'), ne(orders.id, id)));
          await this.invites.undoDelivered(tx, found.customerId, (others?.n ?? 0) > 0);
        } else if (step === 'restart') {
          const [store] = await tx.select({ vertical: stores.vertical }).from(stores).where(eq(stores.id, found.storeId));
          await this.wallet.payAgain(tx, found.customerId, id, store!.vertical, found.walletPaid, found.itemsTotal);
          await this.points.takeBack(tx, found.customerId, id, found.pointsSpent, 'spent');
          if (found.couponId !== null) await this.offers.useAgain(tx, found.couponId, found.customerId, id);
        } else if (step === 'stop') {
          await this.stop(tx, found, { status: to as 'cancelled' | 'rejected', party: 'operations', reason: null, note, byUserId: adminId });
        } else {
          await this.delivered(tx, found);
        }
      }
      if (!steps.includes('stop')) {
        const live = !['cancelled', 'rejected'].includes(to);
        await tx
          .update(orders)
          .set({ status: to, ...(steps.includes('undeliver') ? { cashCollected: null } : {}), ...(live ? { cancelParty: null, cancelReason: null, cancelNote: null, cancelStage: null, cancelledAt: null } : {}) })
          .where(eq(orders.id, id));
        await tx.insert(orderEvents).values({ orderId: id, status: to, byUserId: adminId });
      }
      return found;
    });
    this.afterAdminStatus(row, to, note, adminId);
    const [shown] = await this.adminRows(eq(orders.id, id));
    return { order: shown!, from: row.status };
  }

  /** Everyone who follows the order hears the new status; a stop tells them as a cancel does. */
  private afterAdminStatus(row: OrderRow, to: OrderStatus, note: string | null, adminId: number): void {
    const id = row.id;
    if (to === 'cancelled' || to === 'rejected') {
      this.afterStop(row, 'other', note ?? undefined, { customer: true }, adminId, to);
      return;
    }
    this.live.orderChanged(row, { id, status: to });
    // Only the statuses the customer is pushed for anyway.
    if (customerStatusNotice(to, row.mode, codeOf(id), 'ar')) this.notices.tell([row.customerId], (locale) => customerStatusNotice(to, row.mode, codeOf(id), locale)!, { path: `/order/${id}`, keep: true });
    if (row.driverId !== null) {
      this.live.toDriver(row.driverId, DRIVER_SOCKET_EVENTS.order, { id });
      // Off the road: his map for this order ends.
      if (row.status === 'out_for_delivery') {
        const driverId = row.driverId;
        void this.tracking.ended(driverId).catch((err: unknown) => this.log.warn(`Driver ${driverId} last spot not saved: ${String(err)}`));
      }
    }
  }

  /**
   * After a cancel by the customer or the admin is saved: the lists, live, and the store's phones; the
   * customer when someone else cancelled; its delivery man, who must not carry on with it.
   */
  private afterStop(row: OrderRow, reason: CancelReason, note: string | undefined, tell: { customer: boolean }, byAdmin: number | null, status: 'cancelled' | 'rejected' = 'cancelled'): void {
    const id = row.id;
    const code = codeOf(id);
    this.live.orderChanged(row, { id, status });
    const why = (locale: 'ar' | 'en') => (reason === 'other' && note?.trim() ? note.trim() : cancelReasonLabel(reason, locale));
    // The admin bell (A2); the admin who cancelled it has it read already.
    this.alerts.orderStopped(id, 'cancelled', why('ar'), byAdmin);
    void this.notices
      .storePartners(row.storeId)
      .then((partners) => this.notices.tell(partners, (locale) => notice('order_cancelled_store', locale, { code, reason: why(locale) }), { path: `/partner-order/${id}`, keep: true }))
      .catch((err: unknown) => this.log.warn(`Order ${id} cancel not told to the store: ${String(err)}`));
    if (tell.customer) this.notices.tell([row.customerId], (locale) => notice('order_cancelled', locale, { code }), { path: `/order/${id}`, keep: true });
    if (row.driverId !== null) {
      // His map for this order ends; his last spot is saved (live tracking, §10).
      const driverId = row.driverId;
      void this.tracking.ended(driverId).catch((err: unknown) => this.log.warn(`Driver ${driverId} last spot not saved: ${String(err)}`));
      this.live.toDriver(row.driverId, DRIVER_SOCKET_EVENTS.order, { id });
      this.notices.tell([row.driverId], (locale) => notice('order_cancelled_driver', locale, { code }), { path: `/driver-order/${id}`, keep: true });
    } else if (row.mode === 'delivery' && OFFER_STATUSES.includes(row.status)) {
      // Nobody took it yet: the offer leaves the men's lists.
      this.live.toDrivers(DRIVER_SOCKET_EVENTS.offerGone, { id });
    }
  }

  /** After a cancelled request is saved: the pharmacy's lists, its phones, and (on a lapse) the customer. */
  private afterCancel(row: OrderRow, lapsed: boolean): void {
    const id = row.id;
    const code = codeOf(id);
    this.live.orderChanged(row, { id, status: 'cancelled' });
    this.alerts.orderStopped(id, lapsed ? 'expired' : 'cancelled', lapsed ? null : cancelReasonLabel('price_declined'));
    void this.notices
      .storePartners(row.storeId)
      .then((partners) => this.notices.tell(partners, (locale) => notice('order_declined', locale, { code }), { path: `/partner-order/${id}`, keep: true }))
      .catch((err: unknown) => this.log.warn(`Order ${id} cancel not told: ${String(err)}`));
    if (lapsed) this.notices.tell([row.customerId], (locale) => notice('order_expired', locale, { code }), { path: `/order/${id}`, keep: true });
  }

  /**
   * What follows an order's delivery, by the store or its delivery man, in the same save: the points it
   * earns (§8.16) and, for a friend's first order, the inviter's reward (§8.17).
   */
  async delivered(tx: Tx, row: Pick<OrderRow, 'id' | 'customerId' | 'pointsEarned' | 'itemsTotal'>): Promise<void> {
    await this.points.earn(tx, row.customerId, row.id, row.pointsEarned);
    await this.invites.onDelivered(tx, row.customerId, row.itemsTotal);
  }

  /**
   * Every working delivery man is offered the order at once (§10). The live event carries the offer,
   * and only to them, so no phone has to ask for it (load test 11).
   */
  private async offerToDrivers(id: number): Promise<void> {
    const event = await offerEvent(this.db, id);
    // Taken or cancelled meanwhile: nothing to offer.
    if (!event) return;
    const working = await this.notices.workingDrivers();
    this.live.toEachDriver(working, DRIVER_SOCKET_EVENTS.offer, event);
    this.notices.tell(working, (locale) => notice('offer', locale, { code: event.offer.code, store: event.offer.store.name }), { path: '/driver', keep: false });
  }

  private async announce(order: CustomerOrder, id: number): Promise<void> {
    const [card] = await this.partnerCards(eq(orders.id, id));
    this.live.toStore(order.store.id, ORDER_SOCKET_EVENTS.placed, { order: card });
    const code = order.code;
    this.notices.tell(await this.notices.storePartners(order.store.id), (locale) => notice('new_order', locale, { code }), { path: `/partner-order/${id}`, keep: true, ring: true });
  }

  // The store's side (contract §9, §11.1). Every query is limited to the partner's own store.

  /** الطلبات الجديده and طلباتى: the store's orders, newest first, optionally one status. */
  partnerList(storeId: number, status?: OrderStatus): Promise<PartnerOrder[]> {
    return this.partnerCards(and(eq(orders.storeId, storeId), status ? eq(orders.status, status) : undefined));
  }

  private readonly countsOf = prepared(() =>
    this.db
      .select({ status: orders.status, n: countRows() })
      .from(orders)
      .where(eq(orders.storeId, sql.placeholder('storeId')))
      .groupBy(orders.status)
      .prepare(),
  );

  async partnerCounts(storeId: number): Promise<PartnerOrderCounts> {
    const rows = await this.countsOf().execute({ storeId });
    const counts = Object.fromEntries(ORDER_STATUSES.map((s) => [s, 0])) as PartnerOrderCounts;
    for (const { status, n } of rows) counts[status] = n;
    return counts;
  }

  async partnerDetails(storeId: number, id: number): Promise<PartnerOrderDetails> {
    const [row] = await this.db
      .select({
        order: orders,
        customer: { firstName: users.firstName, lastName: users.lastName, phone: users.phone },
        driver: { firstName: driverUsers.firstName, lastName: driverUsers.lastName, phone: driverUsers.phone },
        deliveredBy: stores.deliveredBy,
      })
      .from(orders)
      .innerJoin(users, eq(users.id, orders.customerId))
      .innerJoin(stores, eq(stores.id, orders.storeId))
      .leftJoin(driverUsers, eq(driverUsers.id, orders.driverId))
      .where(and(eq(orders.id, id), eq(orders.storeId, storeId)));
    if (!row) throw orderNotFound();
    const lines = await this.db.select().from(orderLines).where(eq(orderLines.orderId, id)).orderBy(asc(orderLines.id));
    const { order, customer, driver } = row;
    return {
      ...toPartnerOrder(order, lines.reduce((n, l) => n + l.quantity, 0)),
      customer: { name: `${customer.firstName} ${customer.lastName}`.trim(), phone: order.phone ?? customer.phone },
      addressText: order.addressText,
      deliveryFee: order.deliveryFee,
      serviceFee: order.serviceFee,
      lines: lines.map(toOrderLine),
      payoutOption: order.payoutOption,
      storeFromDriver: order.storeFromDriver,
      driver: driver ? { name: nameOf(driver), phone: driver.phone } : null,
      deliveredBy: deliveredByOf(order, row),
    };
  }

  /**
   * قبول, رفض, تم التجهيز, تم الاستلام, and خارج للتوصيل and تم التوصيل for a store delivering with its
   * own people. The order row is locked, so two phones tapping at once move it once; the loser gets
   * ORDER_STATUS and sees the order as it is now. Accepting a delivery the app's captains bring
   * offers it to every delivery man (§10); marking it ready tells its delivery man.
   */
  async partnerStep(
    store: Pick<StoreRow, 'id' | 'deliveredBy'>,
    userId: number,
    id: number,
    action: PartnerAction,
    price?: number,
    why: { reason?: string; note?: string } = {},
    prescriptionChecked?: boolean,
  ): Promise<PartnerOrderDetails> {
    // D1: "رفض" asks why. An app built before D1 sends none: kept as uncategorized.
    if (action === 'reject' && why.reason !== undefined) checkReason(STORE_REJECT_REASONS, { reason: why.reason, note: why.note });
    if (action !== 'reject' && (why.reason !== undefined || why.note !== undefined)) throw new BadRequestException('A reason goes only with "reject"');
    const { status, row } = await this.db.transaction(async (tx) => {
      const [found] = await tx.select().from(orders).where(and(eq(orders.id, id), eq(orders.storeId, store.id))).for('update');
      if (!found) throw orderNotFound();
      let row = found;
      const moved = nextStatus(row.status, action, row.mode, deliveredByOf(row, store));
      if (!moved) throw new ApiException(HttpStatus.CONFLICT, 'ORDER_STATUS', `The order is ${row.status}; it cannot be moved by "${action}"`);
      const pricing = moved === 'preparing' && row.requestKind !== null;
      // A priced request waits for the customer's OK before it is prepared (L7 #19).
      const next: OrderStatus = pricing ? 'awaiting_approval' : moved;
      if (price !== undefined && !pricing) throw new BadRequestException('A price is set only when accepting a pharmacy request');
      if (pricing) {
        if (price === undefined) throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, 'ORDER_PRICE_REQUIRED', 'Accepting a pharmacy request needs its price');
        // S8 f: a prescription is priced only once the pharmacy confirms it checked it.
        if (prescriptionCheckNeeded(row.requestKind, prescriptionChecked)) {
          throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, 'PRESCRIPTION_CHECK', 'Confirm the prescription was checked before pricing it');
        }
        row = { ...row, ...(await this.priced(tx, row, price)) };
      }
      if (next === 'rejected') {
        // A rejected order's wallet money goes back at once [Owner, 2026-11-26]; the store is responsible (D1).
        await this.stop(tx, row, { status: 'rejected', party: 'supplier', reason: (why.reason as CancelReason | undefined) ?? null, note: why.note, byUserId: userId });
      } else {
        await tx.update(orders).set({ status: next }).where(eq(orders.id, id));
        await tx.insert(orderEvents).values({ orderId: id, status: next, byUserId: userId });
      }
      // Points come once the order is delivered (§8.16).
      if (next === 'delivered') await this.delivered(tx, row);
      return { status: next, row };
    });
    this.live.orderChanged(row, { id, status });
    if (status === 'rejected') {
      const reason = (why.reason as CancelReason | undefined) ?? null;
      this.alerts.orderStopped(id, 'rejected', reason === 'other' && why.note?.trim() ? why.note.trim() : reason ? cancelReasonLabel(reason) : null);
    }
    const code = codeOf(id);
    const pricedNow = status === 'awaiting_approval';
    this.notices.tell(
      [row.customerId],
      (locale) => (pricedNow ? requestPricedNotice(code, row.itemsTotal, row.total, locale) : customerStatusNotice(status, row.mode, code, locale)),
      { path: `/order/${id}`, keep: true },
    );
    if (status === 'preparing' && row.mode === 'delivery' && store.deliveredBy === 'platform') await this.offerToDrivers(id);
    if (row.driverId !== null) {
      this.live.toDriver(row.driverId, DRIVER_SOCKET_EVENTS.order, { id });
      if (status === 'ready') this.notices.tell([row.driverId], (locale) => notice('order_ready', locale, { code }), { path: `/driver-order/${id}`, keep: true });
    }
    return this.partnerDetails(store.id, id);
  }

  /**
   * A pharmacy request's items price, set by the pharmacy on "قبول" (§8.11): the total, who gets what
   * and the points it earns follow from it, as for an order of products. The wallet keeps what it
   * paid; the rest is cash. The customer's 30 minutes to approve it start now (L7 #19).
   */
  private async priced(tx: Tx, row: OrderRow, price: number) {
    const delivery = row.deliveryDiscount > 0 && row.deliveryPaidBy ? { discount: row.deliveryDiscount, paidBy: row.deliveryPaidBy } : null;
    const [store] = await tx.select({ deliveredBy: stores.deliveredBy }).from(stores).where(eq(stores.id, row.storeId));
    const base = storeItemsBase({ itemsTotal: price, appProductSaving: 0, coupon: null, delivery: store?.deliveredBy === 'platform' ? delivery : null });
    const { earnEvery } = await this.points.settings(tx);
    const values = {
      itemsTotal: price,
      total: cents(price + row.deliveryFee + row.serviceFee),
      pointsEarned: pointsEarned(earnBase(price, 0), earnEvery),
      pricedAt: new Date(),
      ...payout(base, row.payoutOption, row.appPercent),
    };
    await tx.update(orders).set(values).where(eq(orders.id, row.id));
    return values;
  }

  private async partnerCards(where: SQL | undefined): Promise<PartnerOrder[]> {
    const rows = await this.db.select().from(orders).where(where).orderBy(desc(orders.id)).limit(200);
    const counts = await this.counts(this.db, rows.map((r) => r.id));
    return rows.map((row) => toPartnerOrder(row, counts.get(row.id) ?? 0));
  }

  /** طلباتي: the customer's orders, newest first. */
  async mine(userId: number): Promise<MyOrder[]> {
    const rows = await this.db
      .select({ order: orders, store: { id: stores.id, name: stores.name, logo: stores.logo } })
      .from(orders)
      .innerJoin(stores, eq(stores.id, orders.storeId))
      .where(eq(orders.customerId, userId))
      .orderBy(desc(orders.id))
      .limit(100);
    const ids = rows.map((r) => r.order.id);
    const counts = await this.counts(this.db, ids);
    // The items' names for the row (L4), in the order's own order.
    const names = new Map<number, string[]>();
    if (ids.length) {
      const lines = await this.db.select({ orderId: orderLines.orderId, name: orderLines.name }).from(orderLines).where(inArray(orderLines.orderId, ids)).orderBy(asc(orderLines.id));
      for (const { orderId, name } of lines) names.set(orderId, [...(names.get(orderId) ?? []), name]);
    }
    return rows.map(({ order, store }) => ({ ...toCustomerOrder(order, store, counts.get(order.id) ?? 0), names: names.get(order.id) ?? [] }));
  }

  private readonly mineById = prepared(() =>
    this.db
      .select({
        order: orders,
        store: { id: stores.id, name: stores.name, logo: stores.logo },
        storeLat: stores.lat,
        storeLng: stores.lng,
        driver: { firstName: driverUsers.firstName, lastName: driverUsers.lastName, phone: driverUsers.phone },
        stars: ratings.stars,
      })
      .from(orders)
      .innerJoin(stores, eq(stores.id, orders.storeId))
      .leftJoin(driverUsers, eq(driverUsers.id, orders.driverId))
      .leftJoin(ratings, eq(ratings.orderId, orders.id))
      .where(and(eq(orders.id, sql.placeholder('id')), eq(orders.customerId, sql.placeholder('userId'))))
      .prepare(),
  );

  private readonly linesOf = prepared(() =>
    this.db.select().from(orderLines).where(eq(orderLines.orderId, sql.placeholder('id'))).orderBy(asc(orderLines.id)).prepare(),
  );

  /** "تفاصيل الطلب" (§8.8): one of the customer's own orders. */
  async details(userId: number, id: number): Promise<CustomerOrderDetails> {
    const [row] = await this.mineById().execute({ id, userId });
    if (!row) throw myOrderNotFound();
    const lines = await this.linesOf().execute({ id });
    const { order, store, driver } = row;
    return {
      ...toCustomerOrder(order, store, lines.reduce((n, l) => n + l.quantity, 0)),
      chatUnread: await orderChatUnread(this.db, id, 'customer'),
      addressText: order.addressText,
      driver: order.driverId !== null && driver ? { name: nameOf(driver), phone: driver.phone } : null,
      lines: lines.map(toOrderLine),
      paymentMethod: 'cash',
      rating: row.stars === null ? null : { stars: row.stars },
      // The live map while it is on the way (§8.8): the store, the home and his latest spot.
      tracking:
        isTracked(order.status, order.mode) && order.driverId !== null
          ? {
              // A send order's pickup is the place the customer wrote, not the courier store's spot (as for the driver).
              store: order.sendWhat !== null || row.storeLat === null || row.storeLng === null ? null : { lat: row.storeLat, lng: row.storeLng },
              home: order.lat === null || order.lng === null ? null : { lat: order.lat, lng: order.lng },
              spot: this.tracking.spotOf(order.driverId),
            }
          : null,
    };
  }

  /** C2 وقت الوصول: on its way, from the captain's live spot when there is one. */
  private etaOf(order: OrderRow, promised: number, now: Date) {
    const spot = order.status === 'out_for_delivery' && order.driverId !== null ? this.tracking.spotOf(order.driverId) : null;
    const home = order.lat !== null && order.lng !== null ? { lat: order.lat, lng: order.lng } : null;
    return orderEta(
      {
        status: order.status,
        mode: order.mode,
        placedAt: order.createdAt,
        scheduledFor: order.scheduledFor,
        promisedMinutes: promised,
        km: order.distanceKm,
        spotKm: spot && home ? distanceKm(spot, home) : null,
      },
      now,
    );
  }

  /**
   * مساعد وصّل's "فين طلبي؟" (item 1): one of the customer's orders, or with no id their newest one
   * not yet over, with its arrival time as the dashboard counts it. null when there is none.
   */
  async forBot(userId: number, id?: number): Promise<(CustomerOrderDetails & { eta: string | null; late: boolean }) | null> {
    const where = id === undefined ? and(eq(orders.customerId, userId), notInArray(orders.status, [...FINISHED_ORDER_STATUSES])) : and(eq(orders.id, id), eq(orders.customerId, userId));
    const [row] = await this.db.select({ order: orders, promised: stores.deliveryMinutes }).from(orders).innerJoin(stores, eq(stores.id, orders.storeId)).where(where).orderBy(desc(orders.id)).limit(1);
    if (!row) return null;
    const { eta, late } = this.etaOf(row.order, row.promised, new Date());
    return { ...(await this.details(userId, row.order.id)), eta, late };
  }

  /** "اطلب تاني" (§8.8): a finished order's lines back in that store's cart, with the same choices. */
  async reorder(userId: number, id: number): Promise<ReorderResult> {
    const [order] = await this.db.select().from(orders).where(and(eq(orders.id, id), eq(orders.customerId, userId)));
    if (!order) throw myOrderNotFound();
    if (!canReorder(order.status)) {
      throw new ApiException(HttpStatus.CONFLICT, 'ORDER_STATUS', `The order is ${order.status}; it can be ordered again once it is over`);
    }
    const lines = await this.db.select().from(orderLines).where(eq(orderLines.orderId, id)).orderBy(asc(orderLines.id));
    // A line placed before choices were kept by id (migration 0013) that had choices is left out:
    // added plain, it would come back without them.
    const lostChoices = (l: (typeof lines)[number]) => (l.optionIds === null || l.removedIngredientIds === null) && (l.options.length > 0 || l.removedIngredients.length > 0);
    const items = lines.flatMap((l) =>
      l.productId === null || lostChoices(l)
        ? []
        : [{ productId: l.productId, quantity: l.quantity, optionIds: l.optionIds ?? [], removedIngredientIds: l.removedIngredientIds ?? [], note: l.note }],
    );
    if (!items.length) throw new ApiException(HttpStatus.CONFLICT, 'CART_ITEM_UNAVAILABLE', 'An item or its choices are unavailable');
    const { cart, skipped } = await this.carts.reorder(userId, order.storeId, items);
    return { cart, skipped: skipped + lines.length - items.length };
  }

  /**
   * The dashboard's الطلبات, one table (owner, 2026-12-20): newest first, 50 a page (`before`), any of the
   * chosen statuses, a search, one customer (D14) or one order (A2).
   */
  adminList(find: { status?: OrderStatus[]; q?: string; customerId?: number; id?: number; before?: number }): Promise<AdminOrder[]> {
    return this.adminRows(
      and(
        find.status?.length ? inArray(orders.status, find.status) : undefined,
        adminSearch(find.q),
        find.customerId === undefined ? undefined : eq(orders.customerId, find.customerId),
        find.id === undefined ? undefined : eq(orders.id, find.id),
        find.before === undefined ? undefined : lt(orders.id, find.before),
      ),
      this.db,
      ADMIN_ORDERS_PAGE,
    );
  }

  /** Each status's orders for the search (and customer) shown, whatever statuses are picked: the filter's numbers. */
  async adminCounts(find: { q?: string; customerId?: number }): Promise<AdminOrderCounts> {
    const rows = await this.db
      .select({ status: orders.status, n: countRows() })
      .from(orders)
      .innerJoin(stores, eq(stores.id, orders.storeId))
      .innerJoin(users, eq(users.id, orders.customerId))
      .leftJoin(driverUsers, eq(driverUsers.id, orders.driverId))
      .where(and(adminSearch(find.q), find.customerId === undefined ? undefined : eq(orders.customerId, find.customerId)))
      .groupBy(orders.status);
    const counts = Object.fromEntries(ORDER_STATUSES.map((s) => [s, 0])) as AdminOrderCounts;
    for (const { status, n } of rows) counts[status] = n;
    return counts;
  }

  /** الفاتورة: the order and its items in one snapshot, so an edit meanwhile never mixes new items with an old bill. */
  adminReceipt(id: number): Promise<AdminOrderReceipt> {
    return this.db.transaction(async (tx) => {
      const [order] = await this.adminRows(eq(orders.id, id), tx);
      if (!order) throw orderNotFound();
      const lines = await tx.select().from(orderLines).where(eq(orderLines.orderId, id)).orderBy(asc(orderLines.id));
      return { order, lines: lines.map(toOrderLine) };
    });
  }

  private async adminRows(where: SQL | undefined, db: Db | Tx = this.db, limit = 200): Promise<AdminOrder[]> {
    const rows = await db
      .select({
        order: orders,
        store: { id: stores.id, name: stores.name, logo: stores.logo },
        storeSpot: { lat: stores.lat, lng: stores.lng, address: stores.addressText },
        storeArea: storeZones.name,
        area: customerZones.name,
        customerChat: supportChats.id,
        deliveredBy: stores.deliveredBy,
        customer: { id: users.id, firstName: users.firstName, lastName: users.lastName, phone: users.phone },
        driver: { firstName: driverUsers.firstName, lastName: driverUsers.lastName, phone: driverUsers.phone },
        promised: stores.deliveryMinutes,
      })
      .from(orders)
      .innerJoin(stores, eq(stores.id, orders.storeId))
      .innerJoin(users, eq(users.id, orders.customerId))
      .leftJoin(driverUsers, eq(driverUsers.id, orders.driverId))
      .leftJoin(storeZones, eq(storeZones.id, stores.zoneId))
      .leftJoin(addresses, eq(addresses.id, orders.addressId))
      .leftJoin(customerZones, eq(customerZones.id, addresses.zoneId))
      .leftJoin(supportChats, eq(supportChats.customerId, orders.customerId))
      .where(where)
      .orderBy(desc(orders.id))
      .limit(limit);
    const counts = await this.counts(db, rows.map((r) => r.order.id));
    const deliveredAt = await this.deliveredTimes(db, rows.filter((r) => r.order.status === 'delivered').map((r) => r.order.id));
    const contacts = await this.storeContacts(db, [...new Set(rows.map((r) => r.store.id))]);
    const now = new Date();
    const etaOf = (order: OrderRow, promised: number) => this.etaOf(order, promised, now);
    return rows.map(({ order, store, storeSpot, storeArea, area, customerChat, deliveredBy, customer, driver, promised }) => ({
      ...toCustomerOrder(order, store, counts.get(order.id) ?? 0),
      store: { ...store, area: storeArea, address: storeSpot.address, location: locationOf(storeSpot), partnerId: null, phone: null, chatId: null, ...contacts.get(store.id) },
      customer: {
        id: customer.id,
        name: `${customer.firstName} ${customer.lastName}`.trim(),
        phone: order.phone ?? customer.phone,
        address: order.addressText,
        location: order.lat !== null && order.lng !== null ? { lat: order.lat, lng: order.lng } : null,
        chatId: customerChat,
      },
      area: order.mode === 'pickup' ? storeArea : (areaOf(order, area) ?? (order.movedZone === null ? storeArea : null)),
      deliveredAt: deliveredAt.get(order.id) ?? null,
      note: order.note,
      hasDriver: order.driverId !== null,
      cashCollected: order.cashCollected,
      driver: order.driverId !== null && driver ? { id: order.driverId, name: nameOf(driver), phone: driver.phone } : null,
      deliveredBy: deliveredByOf(order, { deliveredBy }),
      paymentMethod: 'cash',
      payoutOption: order.payoutOption,
      appShare: order.appShare,
      storeFromDriver: order.storeFromDriver,
      cancel: cancelOf(order),
      ...etaOf(order, promised),
    }));
  }

  /** When each was delivered (the last time, if the admin moved it back and forth). */
  private async deliveredTimes(db: Db | Tx, ids: number[]): Promise<Map<number, string>> {
    if (!ids.length) return new Map();
    const rows = await db
      .select({ id: orderEvents.orderId, at: orderEvents.at })
      .from(orderEvents)
      .where(and(inArray(orderEvents.orderId, ids), eq(orderEvents.status, 'delivered')))
      .orderBy(asc(orderEvents.id));
    return new Map(rows.map((r) => [r.id, r.at.toISOString()]));
  }

  /** How to reach each store: its first partner account, its phone and support chat. */
  private async storeContacts(db: Db | Tx, ids: number[]): Promise<Map<number, { partnerId: number; phone: string; chatId: number | null }>> {
    const found = new Map<number, { partnerId: number; phone: string; chatId: number | null }>();
    if (!ids.length) return found;
    const rows = await db
      .select({ storeId: users.storeId, partnerId: users.id, phone: users.phone, chatId: supportChats.id })
      .from(users)
      .leftJoin(supportChats, eq(supportChats.customerId, users.id))
      .where(and(eq(users.role, 'partner'), inArray(users.storeId, ids), isNull(users.deletedAt), isNull(users.disabledAt)))
      .orderBy(asc(users.id));
    for (const { storeId, ...contact } of rows) if (storeId !== null && !found.has(storeId)) found.set(storeId, contact);
    return found;
  }

  /**
   * The bill for the customer's ready cart: the distance fee for a delivery (none for a pickup or a
   * free delivery), less the code [Owner, 2026-11-26: the code first, then the wallet and points].
   * Placing (`lock`) locks the code's row.
   */
  private async bill(tx: Tx, userId: number, input: CheckoutQuoteInput, lock = false): Promise<Bill> {
    if ((input.cartId === undefined) === (input.request === undefined)) throw new BadRequestException('Send either cartId or request');
    const { cart, request, store } = input.request ? await this.requestSource(tx, input.request) : await this.cartSource(tx, userId, input.cartId!);
    if (request && input.couponCode) throw new BadRequestException('A code does not apply to a pharmacy request');
    const itemsTotal = cart?.total ?? 0;
    const mode = cart?.mode ?? 'delivery';
    const slots = deliverySlots(cairoMinuteOfDay(new Date()), { opensAt: hhmm(store.opensAt), closesAt: hhmm(store.closesAt), closedNow: store.closedNow });
    // What the wallet can pay on this order: its regular money and the invite money this store may take.
    const walletBalance = (await this.wallet.plan(tx, userId, store.vertical, Number.POSITIVE_INFINITY, itemsTotal)).paid;
    const pointsBalance = await this.points.balanceOf(tx, userId);
    const points = await this.points.settings(tx);
    const applied = input.couponCode ? await this.offers.apply(tx, userId, store.id, itemsTotal, input.couponCode, lock) : null;
    const couponOff = applied?.discount ?? 0;
    const coupon = applied ? { code: applied.row.code, title: applied.row.title, discount: couponOff } : null;
    // "إكرامية للطيار" (L3 #8): only a delivery by the app's riders takes one.
    const canTip = tipAllowed(mode, store.deliveredBy);
    const tip = input.tip ?? 0;
    if (tip > 0 && !canTip) {
      throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, 'CHECKOUT_TIP', "A tip goes only with a delivery by the app's riders");
    }
    const base = {
      cartId: cart?.id ?? null, mode, count: cart?.count ?? 0, itemsTotal, slots, walletBalance, pointsBalance, points, cart, request, store, applied, coupon,
      tip, tipAllowed: canTip,
    };
    if (mode === 'pickup') {
      return { ...base, deliveryFee: 0, usualDeliveryFee: 0, freeDeliveryWaived: 0, serviceFee: 0, tier: null, total: cents(itemsTotal - couponOff), distanceKm: null, address: null, spot: null };
    }
    if (input.addressId === undefined) throw new BadRequestException('addressId is required for a delivery');
    const address = await this.addresses.findOf(userId, input.addressId, tx);
    if (store.zoneId !== null && store.zoneId !== address.zoneId) throw badAddress();
    const spot = input.location ? { lat: input.location.lat, lng: input.location.lng } : { lat: address.lat, lng: address.lng };
    if (input.location) {
      const { zone } = await this.addresses.check(spot, tx);
      if (!zone || zone.id !== address.zoneId) throw badAddress();
    }
    const from = locationOf(store);
    if (!from) throw new ApiException(HttpStatus.CONFLICT, 'CHECKOUT_NO_STORE_LOCATION', 'The store has no location on the map');
    const km = distanceKm(from, spot);
    // C1: a store on the distance table pays its row (less the row's discount) and its service fee.
    const price = deliveryPrice(km, store.usesTiers, await this.settings.delivery(tx), store.usesTiers ? await this.settings.tiers(tx) : []);
    // A request's items price is unknown, so a free delivery from an items amount never applies to it.
    const waived = request ? 0 : deliveryDiscount(store.freeDeliveryFrom, itemsTotal, price.fee);
    const deliveryFee = cents(price.fee - waived);
    const { serviceFee, tier } = price;
    return {
      ...base,
      deliveryFee,
      usualDeliveryFee: price.usualFee,
      freeDeliveryWaived: waived,
      serviceFee,
      tier,
      total: cents(itemsTotal + deliveryFee + serviceFee - couponOff),
      distanceKm: km,
      address,
      spot,
    };
  }

  /** C2: GET /admin/orders/:id/edit, what the edit form starts from. */
  async editForm(id: number): Promise<OrderEditForm> {
    const [row] = await this.db.select().from(orders).where(eq(orders.id, id));
    if (!row) throw orderNotFound();
    const [store] = await this.db.select({ deliveredBy: stores.deliveredBy }).from(stores).where(eq(stores.id, row.storeId));
    const lines = await this.db.select().from(orderLines).where(eq(orderLines.orderId, id)).orderBy(asc(orderLines.id));
    return {
      id,
      storeId: row.storeId,
      mode: row.mode,
      editable: !OVER_STATUSES.includes(row.status),
      hasLines: row.requestKind === null && row.sendWhat === null,
      lines: lines.map((l) => ({
        lineId: l.id,
        productId: l.productId,
        name: l.name,
        options: l.options,
        removedIngredients: l.removedIngredients,
        note: l.note,
        unitPrice: l.unitPrice,
        quantity: l.quantity,
      })),
      address: row.mode === 'delivery' && row.lat !== null && row.lng !== null ? { text: row.addressText ?? '', phone: row.phone ?? '', lat: row.lat, lng: row.lng } : null,
      deliveryFee: row.deliveryFee,
      adminDiscount: row.adminDiscount,
      tip: row.tip,
      tipAllowed: tipAllowed(row.mode, store ? deliveredByOf(row, store) : 'platform'),
      note: row.note,
      scheduledFor: row.scheduledFor?.toISOString() ?? null,
      money: moneyOf(row),
    };
  }

  /**
   * C2 تعديل الطلب: PATCH saves the edit (`save`), the preview runs the very same edit and rolls it
   * back. Every money figure is worked out again (recalculateOrder); what was paid ahead above the
   * new total goes back. Then the customer, its captain and (for new items) the store are told.
   */
  async edit(id: number, input: OrderEditInput, save: boolean): Promise<OrderEditResult & { code: string }> {
    const problem = orderEditProblem(input);
    if (problem) throw new BadRequestException(`The edit is not valid: ${problem}`);
    let done: Awaited<ReturnType<OrdersService['applyEdit']>> | undefined;
    try {
      await this.db.transaction(async (tx) => {
        done = await this.applyEdit(tx, id, input);
        if (!save) throw PREVIEW;
      });
    } catch (err) {
      if (err !== PREVIEW) throw err;
    }
    const { row, result, itemsChanged } = done!;
    if (save) this.afterEdit(row, result, itemsChanged);
    return { ...result, code: codeOf(id) };
  }

  private async applyEdit(tx: Tx, id: number, input: OrderEditInput) {
    const [row] = await tx.select().from(orders).where(eq(orders.id, id)).for('update');
    if (!row) throw orderNotFound();
    if (OVER_STATUSES.includes(row.status)) throw editRefused(HttpStatus.CONFLICT, 'ORDER_EDIT_CLOSED', `The order is ${row.status}; it is not edited`);
    const hasLines = row.requestKind === null && row.sendWhat === null;
    if (input.lines && !hasLines) throw editRefused(HttpStatus.UNPROCESSABLE_ENTITY, 'ORDER_EDIT_LINES', 'This order has no lines to edit');
    if (input.address && row.mode !== 'delivery') throw editRefused(HttpStatus.UNPROCESSABLE_ENTITY, 'ORDER_EDIT_ADDRESS', 'A pickup has no address');
    const [store] = await tx.select().from(stores).where(eq(stores.id, row.storeId));
    if (!store) throw orderNotFound();
    if ((input.tip ?? 0) > 0 && !tipAllowed(row.mode, deliveredByOf(row, store))) {
      throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, 'CHECKOUT_TIP', "A tip goes only with a delivery by the app's riders");
    }
    const rule = await this.settings.delivery(tx);

    // The lines as they will be: the ones kept keep the price they were ordered at; added products
    // are priced today. The app pays a product's saving only as the order did (D3).
    const old = await tx.select().from(orderLines).where(eq(orderLines.orderId, id)).orderBy(asc(orderLines.id));
    type Next = { keep: OrderLineRow | null; insert: typeof orderLines.$inferInsert | null; line: EditLine };
    let next: Next[] = [];
    if (hasLines) {
      const savings = await this.appSavings(tx, row, old);
      const wanted: OrderEditLineInput[] = input.lines ?? old.map((l) => ({ lineId: l.id, quantity: l.quantity, note: l.note }));
      const added = wanted.filter((l) => l.productId !== undefined);
      const items = added.map((l) => ({ productId: l.productId!, optionIds: l.optionIds ?? [], removedIngredientIds: l.removedIngredientIds ?? [] }));
      const priced = await this.carts.priceFor(tx, row.storeId, items);
      if (!priced) throw editRefused(HttpStatus.UNPROCESSABLE_ENTITY, 'ORDER_EDIT_PRODUCT', "A product is not this store's, or its choices are not offered");
      const percents = await this.linePercents(tx, priced.map((p) => p.id), store.appPercent, rule.appPercent);
      let n = 0;
      next = wanted.map((l) => {
        if (l.lineId !== undefined) {
          const was = old.find((o) => o.id === l.lineId);
          if (!was) throw editRefused(HttpStatus.UNPROCESSABLE_ENTITY, 'ORDER_EDIT_PRODUCT', 'A line is not on this order');
          return {
            keep: { ...was, quantity: l.quantity, note: l.note?.trim() ?? was.note },
            insert: null,
            line: { unitPrice: was.unitPrice, quantity: l.quantity, appSaving: savings.get(was.id) ?? 0, percent: was.appPercent ?? row.appPercent },
          };
        }
        const product = priced[n]!;
        const choice = items[n++]!;
        const price = unitPrice(product, choice.optionIds);
        const percent = percents.get(product.id) ?? row.appPercent;
        return {
          keep: null,
          insert: {
            orderId: id,
            productId: product.id,
            name: product.name,
            options: product.optionGroups.flatMap((g) => g.options.filter((o) => choice.optionIds.includes(o.id)).map((o) => o.name)),
            removedIngredients: product.ingredients.filter((i) => choice.removedIngredientIds.includes(i.id)).map((i) => i.name),
            optionIds: choice.optionIds,
            removedIngredientIds: choice.removedIngredientIds,
            image: product.image,
            note: l.note?.trim() ?? '',
            unitPrice: price,
            quantity: l.quantity,
            appPercent: percent,
          },
          line: { unitPrice: price, quantity: l.quantity, appSaving: product.discountPaidBy === 'app' ? productSaving(product) : 0, percent },
        };
      });
    }

    // The delivery: priced again for a new spot, or when the admin drops his own fee (null).
    const spot = input.address ? { lat: input.address.lat, lng: input.address.lng } : row.lat !== null && row.lng !== null ? { lat: row.lat, lng: row.lng } : null;
    const moved = input.address !== undefined && (input.address.lat !== row.lat || input.address.lng !== row.lng);
    let fee = cents(row.deliveryFee + row.deliveryDiscount);
    let serviceFee = row.serviceFee;
    let tier = row.tierSnapshot;
    let km = row.distanceKm;
    if (row.mode === 'delivery' && spot && (moved || input.deliveryFee === null)) {
      const from = locationOf(store);
      if (!from) throw new ApiException(HttpStatus.CONFLICT, 'CHECKOUT_NO_STORE_LOCATION', 'The store has no location on the map');
      km = Math.round(distanceKm(from, spot) * 1000) / 1000;
      const price = deliveryPrice(km, store.usesTiers, rule, store.usesTiers ? await this.settings.tiers(tx) : []);
      fee = price.fee;
      serviceFee = price.serviceFee;
      tier = price.tier;
    }
    const [coupon] = row.couponId !== null ? await tx.select().from(coupons).where(eq(coupons.id, row.couponId)) : [];
    const { earnEvery } = await this.points.settings(tx);
    const adminDiscount = input.adminDiscount ?? row.adminDiscount;
    const r = recalculateOrder({
      lines: hasLines ? next.map((x) => x.line) : null,
      itemsTotal: row.itemsTotal,
      mode: row.mode,
      deliveredBy: deliveredByOf(row, store),
      fee,
      feeOverride: typeof input.deliveryFee === 'number' ? input.deliveryFee : null,
      serviceFee,
      freeDelivery: { from: hasLines ? store.freeDeliveryFrom : null, paidBy: store.freeDeliveryPaidBy },
      coupon: row.couponPaidBy
        ? { terms: coupon ? { kind: coupon.kind, value: coupon.value, maxDiscount: coupon.maxDiscount } : null, discount: row.couponDiscount, paidBy: row.couponPaidBy }
        : null,
      adminDiscount,
      payoutOption: row.payoutOption,
      appPercent: row.appPercent,
      paid: { wallet: row.walletPaid, pointsSpent: row.pointsSpent, pointsPaid: row.pointsPaid },
      earnEvery,
    });
    if (r.overDiscount) throw editRefused(HttpStatus.UNPROCESSABLE_ENTITY, 'ORDER_EDIT_DISCOUNT', 'The discount is more than the bill');

    // The captain's pay follows the new delivery (his own rule or the table's row), as when he took it.
    let driverFee = row.driverFee;
    if (row.driverId !== null) {
      const [him] = await tx.select().from(drivers).where(eq(drivers.userId, row.driverId));
      const own: DeliveryFeeRule | null = him && him.baseFee !== null && him.baseKm !== null && him.perKm !== null ? { baseFee: him.baseFee, baseKm: him.baseKm, perKm: him.perKm } : null;
      driverFee = driverEarning({ distanceKm: km, deliveryFee: r.deliveryFee, deliveryDiscount: r.deliveryDiscount, tierDriverAmount: tier?.driverAmount ?? null }, own);
    }

    const inviteBack = await this.wallet.refundPart(tx, row.customerId, id, r.back.wallet);
    await this.points.refund(tx, row.customerId, id, r.back.points);
    const values = {
      itemsTotal: r.itemsTotal,
      deliveryFee: r.deliveryFee,
      deliveryDiscount: r.deliveryDiscount,
      deliveryPaidBy: r.deliveryPaidBy,
      serviceFee: r.serviceFee,
      tierSnapshot: tier,
      couponDiscount: r.couponDiscount,
      appProductSaving: r.appProductSaving,
      adminDiscount: r.adminDiscount,
      total: r.total,
      walletPaid: r.walletPaid,
      invitePaid: cents(Math.max(0, row.invitePaid - inviteBack)),
      pointsSpent: r.pointsSpent,
      pointsPaid: r.pointsPaid,
      pointsEarned: r.pointsEarned,
      appShare: r.appShare,
      storeGets: r.storeGets,
      storeFromDriver: r.storeFromDriver,
      driverFee,
      distanceKm: km,
      tip: input.tip ?? row.tip,
      note: input.note?.trim() ?? row.note,
      scheduledFor: input.scheduledFor === undefined ? row.scheduledFor : input.scheduledFor === null ? null : new Date(input.scheduledFor),
      ...(input.address ? { addressText: input.address.text.trim(), phone: input.address.phone.trim(), lat: input.address.lat, lng: input.address.lng } : {}),
      ...(moved ? { movedZone: (await this.addresses.check(input.address!, tx)).zone?.name ?? '' } : {}),
    };
    await tx.update(orders).set(values).where(eq(orders.id, id));

    if (hasLines) {
      const kept = new Set(next.flatMap((x) => (x.keep ? [x.keep.id] : [])));
      const gone = old.filter((l) => !kept.has(l.id)).map((l) => l.id);
      if (gone.length) await tx.delete(orderLines).where(inArray(orderLines.id, gone));
      for (const [i, x] of next.entries()) {
        const appShare = r.lineShares[i] ?? 0;
        if (x.keep) await tx.update(orderLines).set({ quantity: x.keep.quantity, note: x.keep.note, appShare }).where(eq(orderLines.id, x.keep.id));
        else await tx.insert(orderLines).values({ ...x.insert!, appShare });
      }
    }
    const after = { ...row, ...values };
    return { row: after, result: { before: moneyOf(row), after: moneyOf(after), back: r.back }, itemsChanged: input.lines !== undefined };
  }

  /** What the app paid per unit of each line's product saving: only on an order that had one, at today's saving. */
  private async appSavings(tx: Tx, row: OrderRow, lines: OrderLineRow[]): Promise<Map<number, number>> {
    const ids = lines.flatMap((l) => (l.productId !== null ? [l.productId] : []));
    if (row.appProductSaving <= 0 || !ids.length) return new Map();
    const found = await tx.select().from(products).where(inArray(products.id, ids));
    const byId = new Map(found.map((p) => [p.id, p]));
    return new Map(
      lines.map((l) => {
        const p = l.productId !== null ? byId.get(l.productId) : undefined;
        return [l.id, p && p.discountPaidBy === 'app' ? productSaving(p) : 0];
      }),
    );
  }

  /** The edit is told: the customer and the captain hear the new total; the store's phones ring for new items. */
  private afterEdit(row: OrderRow, result: OrderEditResult, itemsChanged: boolean): void {
    const id = row.id;
    const code = codeOf(id);
    this.live.orderChanged(row, { id, status: row.status });
    const total = (locale: 'ar' | 'en') => formatMoney(result.after.total, locale);
    this.notices.tell([row.customerId], (locale) => notice('order_edited', locale, { code, total: total(locale) }), { path: `/order/${id}`, keep: true });
    if (row.driverId !== null) {
      this.live.toDriver(row.driverId, DRIVER_SOCKET_EVENTS.order, { id });
      this.notices.tell([row.driverId], (locale) => notice('order_edited', locale, { code, total: total(locale) }), { path: `/driver-order/${id}`, keep: true });
    }
    if (itemsChanged) {
      void this.notices
        .storePartners(row.storeId)
        .then((partners) => this.notices.tell(partners, (locale) => notice('order_edited_store', locale, { code }), { path: `/partner-order/${id}`, keep: true, ring: true }))
        .catch((err: unknown) => this.log.warn(`Order ${id} edit not told to the store: ${String(err)}`));
    }
  }

  /** D3: each product's percent, the most specific level that has one. */
  private async linePercents(tx: Tx, ids: number[], store: number | null, global: number): Promise<Map<number, number>> {
    if (!ids.length) return new Map();
    const rows = await tx
      .select({ id: products.id, product: products.appPercent, category: storeCategories.appPercent, main: mainCategories.appPercent })
      .from(products)
      .innerJoin(storeCategories, eq(storeCategories.id, products.categoryId))
      .leftJoin(mainCategories, eq(mainCategories.id, storeCategories.parentId))
      .where(inArray(products.id, ids));
    return new Map(rows.map((r) => [r.id, resolvePercent({ product: r.product, category: r.category, mainCategory: r.main, store, global }).percent]));
  }

  /** The customer's ready cart and its store. */
  private async cartSource(tx: Tx, userId: number, cartId: number) {
    const cart = await this.carts.ready(tx, userId, cartId);
    const [store] = await tx.select().from(stores).where(eq(stores.id, cart.store.id));
    if (!store) throw new ApiException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Cart or item not found');
    return { cart, request: null, store };
  }

  /**
   * A pharmacy request (§8.11): an open pharmacy, and a photo or a text. It has no minimum order,
   * since its price comes later.
   */
  private async requestSource(tx: Tx, input: PharmacyRequest & { storeId: number }) {
    if (!requestComplete(input)) throw new BadRequestException(input.kind === 'prescription' ? 'A prescription needs its photo' : 'Add a photo or write the request');
    const [store] = await tx.select().from(stores).where(eq(stores.id, input.storeId));
    if (!store?.active || store.vertical !== 'pharmacy') throw new ApiException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'No pharmacy has this id');
    if (!storeIsOpen(store, new Date())) throw new ApiException(HttpStatus.CONFLICT, 'CART_STORE_CLOSED', 'The store is closed');
    const request: PharmacyRequest = { kind: input.kind, image: input.image, text: input.text };
    return { cart: null, request, store };
  }

  private async customerOrder(tx: Db | Tx, id: number): Promise<CustomerOrder> {
    const [row] = await tx
      .select({ order: orders, store: { id: stores.id, name: stores.name, logo: stores.logo } })
      .from(orders)
      .innerJoin(stores, eq(stores.id, orders.storeId))
      .where(eq(orders.id, id));
    const counts = await this.counts(tx, [id]);
    return toCustomerOrder(row!.order, row!.store, counts.get(id) ?? 0);
  }

  /** How many items each order holds. */
  private async counts(tx: Db | Tx, ids: number[]): Promise<Map<number, number>> {
    if (!ids.length) return new Map();
    const lines = await tx.select({ orderId: orderLines.orderId, quantity: orderLines.quantity }).from(orderLines).where(inArray(orderLines.orderId, ids));
    const counts = new Map<number, number>();
    for (const { orderId, quantity } of lines) counts.set(orderId, (counts.get(orderId) ?? 0) + quantity);
    return counts;
  }
}

/** The address as the store and the delivery man read it: "شارع 2، مبنى 2، الدور 3، شقه 2، temp". */
const addressText = (a: AddressRow) =>
  [a.street, a.building, a.floor && `الدور ${a.floor}`, a.apartment, a.landmark].filter((part) => part?.trim()).join('، ');

/** A reason from its list, and what "غير ذلك" was (D1). */
function checkReason(list: readonly CancelReason[], input: { reason: unknown; note?: string | null }): void {
  const problem = typeof input.reason === 'string' ? cancelProblem(list, { reason: input.reason, note: input.note }) : 'reason';
  if (problem) throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, 'CANCEL_REASON', problem === 'note' ? 'Say what the reason was (200 characters at most)' : 'Pick a reason from the list');
}

/** How a stopped order ended (D1); null while it is going or once delivered. */
function cancelOf(row: OrderRow): OrderCancel | null {
  if (row.status !== 'cancelled' && row.status !== 'rejected') return null;
  return { party: row.cancelParty, reason: row.cancelReason, note: row.cancelNote, stage: row.cancelStage, at: row.cancelledAt?.toISOString() ?? null };
}

const myOrderNotFound = () => new ApiException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'You have no order with this id');

const toOrderLine = (l: OrderLineRow): OrderLine => ({
  id: l.id,
  name: l.name,
  options: l.options,
  removedIngredients: l.removedIngredients,
  note: l.note,
  image: l.image,
  unitPrice: l.unitPrice,
  quantity: l.quantity,
});

const orderNotFound = () => new ApiException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'No order of this store has this id');

function toPartnerOrder(row: OrderRow, count: number): PartnerOrder {
  return {
    id: row.id,
    code: codeOf(row.id),
    status: row.status,
    mode: row.mode,
    scheduledFor: row.scheduledFor?.toISOString() ?? null,
    count,
    itemsTotal: row.itemsTotal,
    couponDiscount: row.couponDiscount,
    total: row.total,
    walletPaid: row.walletPaid,
    invitePaid: row.invitePaid,
    pointsPaid: row.pointsPaid,
    note: row.note,
    paymentMethod: 'cash',
    createdAt: row.createdAt.toISOString(),
    request: requestOf(row),
  };
}

function toCustomerOrder(row: OrderRow, store: CustomerOrder['store'], count: number): CustomerOrder {
  return {
    id: row.id,
    code: codeOf(row.id),
    status: row.status,
    store,
    mode: row.mode,
    scheduledFor: row.scheduledFor?.toISOString() ?? null,
    count,
    itemsTotal: row.itemsTotal,
    deliveryFee: row.deliveryFee,
    serviceFee: row.serviceFee,
    couponDiscount: row.couponDiscount,
    couponCode: row.couponCode,
    adminDiscount: row.adminDiscount,
    total: row.total,
    walletPaid: row.walletPaid,
    invitePaid: row.invitePaid,
    pointsSpent: row.pointsSpent,
    pointsPaid: row.pointsPaid,
    tip: row.tip,
    createdAt: row.createdAt.toISOString(),
    request: requestOf(row),
    send: sendOf(row),
  };
}

/**
 * A pharmacy request's photo and text, whether the pharmacy has priced it (§8.11), and while it waits
 * for the customer's OK, when that ends (L7 #19).
 */
function requestOf(row: OrderRow): OrderRequest | null {
  if (row.requestKind === null) return null;
  const waiting = row.status === 'awaiting_approval' && row.pricedAt !== null;
  return {
    kind: row.requestKind,
    // S8 a: a signed link, never the stored path; only people allowed to see the order get this.
    image: signedFile(row.requestImage),
    text: row.requestText ?? '',
    priced: row.pricedAt !== null,
    approveBy: waiting ? approveBy(row.pricedAt!).toISOString() : null,
  };
}

/** C2: an order's money, as the edit shows it before and after. */
function moneyOf(row: OrderRow): OrderEditMoney {
  return {
    itemsTotal: row.itemsTotal,
    deliveryFee: row.deliveryFee,
    serviceFee: row.serviceFee,
    couponDiscount: row.couponDiscount,
    adminDiscount: row.adminDiscount,
    total: row.total,
    walletPaid: row.walletPaid,
    pointsPaid: row.pointsPaid,
    cashDue: cents(Math.max(0, row.total - row.walletPaid - row.pointsPaid)),
    appShare: row.appShare,
    storeGets: row.storeGets,
    driverFee: row.driverFee,
  };
}
