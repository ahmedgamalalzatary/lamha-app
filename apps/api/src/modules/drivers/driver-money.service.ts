import { HttpStatus, Injectable } from '@nestjs/common';
import {
  type AdminDriverMoney,
  cairoDay,
  cairoDayRange,
  type DriverEarnings,
  type DriverHistory,
  type DriverMoney,
  type DriverPoints,
  type DriverPointsEntry,
  cashGap,
  type DriverSettlement,
  earningsStatement,
  netEarnings,
  recordSum,
  type SettleInput,
  settledNotice,
  type SettlementBalance,
  settlementBalance,
  type OrderStatus,
  weekDays,
} from '@tawsela/shared';
import { and, desc, eq, gte, inArray, isNull, lt, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/mysql-core';
import { ApiException } from '../../common/api-exception.js';
import { type Db, InjectDb } from '../../core/db/db.module.js';
import type { Tx } from '../catalog/catalog.repository.js';
import { stores } from '../catalog/catalog.schema.js';
import { addresses, zones } from '../addresses/addresses.schema.js';
import { orderEvents, orderLines, orders } from '../orders/orders.schema.js';
import { users } from '../users/users.schema.js';
import { DriverSettingsService } from './driver-settings.service.js';
import { ownRecords } from '../regulations/records.query.js';
import { rewardRecords } from '../regulations/regulations.schema.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { driverPayouts, driverSettlements, drivers } from './drivers.schema.js';

/** طلباتى shows the orders he finished: delivered, or stopped after he had it. */
const FINISHED: OrderStatus[] = ['delivered', 'cancelled', 'rejected'];
const HISTORY_LIMIT = 500;
const LIST_LIMIT = 200;

const cents = (n: number) => Math.round(n * 100) / 100;
const codeOf = (id: number) => String(100000 + id);
const orderRef = (id: number | null) => (id === null ? null : { id, code: codeOf(id) });
const driverNotFound = () => new ApiException(HttpStatus.NOT_FOUND, 'ACCOUNT_NOT_FOUND', 'No delivery man has this id');
/** His earning on an order taken before Phase 24 had none fixed: the fee the customer was asked for. */
const earningSql = sql<string>`coalesce(${orders.driverFee}, ${orders.deliveryFee} + ${orders.deliveryDiscount})`;
const customerZones = alias(zones, 'customer_zones');

/**
 * The delivery man's money (contract §10, §8.7; owner's answers 2026-11-26): طلباتى with its totals,
 * فواتيري (his delivery earnings, speed points cash and rewards less his penalties; D5 moved the
 * fines to المكافآت والمخالفات), and his speed points until the admin pays them out.
 */
@Injectable()
export class DriverMoneyService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly settings: DriverSettingsService,
    private readonly notices: NotificationsService,
  ) {}

  /** طلباتى: his finished orders placed in the Cairo days, newest first, and the grey panel's totals. */
  async history(driverId: number, from: string, to: string): Promise<DriverHistory> {
    const range = cairoDayRange(from, to);
    const rows = await this.db
      .select({ order: orders, store: stores.name, earning: earningSql })
      .from(orders)
      .innerJoin(stores, eq(stores.id, orders.storeId))
      .where(and(eq(orders.driverId, driverId), inArray(orders.status, FINISHED), gte(orders.createdAt, range.from), lt(orders.createdAt, range.to)))
      .orderBy(desc(orders.id))
      .limit(HISTORY_LIMIT);
    const ids = rows.map((r) => r.order.id);
    const counts = new Map<number, number>();
    if (ids.length) {
      const lines = await this.db.select({ orderId: orderLines.orderId, quantity: orderLines.quantity }).from(orderLines).where(inArray(orderLines.orderId, ids));
      for (const { orderId, quantity } of lines) counts.set(orderId, (counts.get(orderId) ?? 0) + quantity);
    }
    const cards = rows.map(({ order, store, earning }) => ({
      id: order.id,
      code: codeOf(order.id),
      status: order.status,
      store: { name: store },
      count: counts.get(order.id) ?? 0,
      earning: order.status === 'delivered' ? Number(earning) : null,
      createdAt: order.createdAt.toISOString(),
    }));
    // The panel's totals cover the whole range, not only the cards sent.
    const [totals] = await this.db
      .select({ earnings: sql<string | null>`sum(${earningSql})`, delivered: sql<string>`count(*)` })
      .from(orders)
      .where(and(eq(orders.driverId, driverId), eq(orders.status, 'delivered'), gte(orders.createdAt, range.from), lt(orders.createdAt, range.to)));
    return { orders: cards, earnings: cents(Number(totals?.earnings ?? 0)), delivered: Number(totals?.delivered ?? 0) };
  }

  /**
   * أرباحي (L9 #26): his trips delivered in the last seven Cairo days, by when he delivered them;
   * today's statement and the week's bars come from them, and today's trips are listed.
   */
  async earnings(driverId: number): Promise<DriverEarnings> {
    const today = cairoDay(new Date());
    const days = weekDays(today);
    const range = cairoDayRange(days[0]!, today);
    const rows = await this.db
      .select({ order: orders, store: stores.name, area: customerZones.name, earning: earningSql, at: orderEvents.at })
      .from(orders)
      .innerJoin(orderEvents, and(eq(orderEvents.orderId, orders.id), eq(orderEvents.status, 'delivered')))
      .innerJoin(stores, eq(stores.id, orders.storeId))
      .leftJoin(addresses, eq(addresses.id, orders.addressId))
      .leftJoin(customerZones, eq(customerZones.id, addresses.zoneId))
      .where(and(eq(orders.driverId, driverId), eq(orders.status, 'delivered'), gte(orderEvents.at, range.from), lt(orderEvents.at, range.to)))
      .orderBy(desc(orderEvents.at), desc(orders.id))
      .limit(HISTORY_LIMIT);
    const trips = rows.map(({ order, store, area, earning, at }) => ({
      id: order.id,
      code: codeOf(order.id),
      store,
      area: order.sendToZone ?? area,
      km: order.distanceKm,
      fee: Number(earning),
      tip: order.tip,
      deliveredAt: at.toISOString(),
    }));
    return { ...earningsStatement(trips, today), list: trips.filter((t) => cairoDay(new Date(t.deliveredAt)) === today) };
  }

  /** فواتيري. */
  async money(driverId: number): Promise<DriverMoney> {
    const [earned] = await this.db
      .select({ total: sql<string | null>`sum(${earningSql})` })
      .from(orders)
      .where(and(eq(orders.driverId, driverId), eq(orders.status, 'delivered')));
    const points = await this.pointsTotals(this.db, driverId);
    const { pointValue } = await this.settings.get();
    const earnings = cents(Number(earned?.total ?? 0));
    const pointsCash = cents(points.paidValue + points.balance * pointValue);
    // D5: his rewards and penalties; an app built before D5 lists the penalties only.
    const own = await ownRecords(this.db, eq(rewardRecords.driverId, driverId));
    const { rewards, penalties: fines } = own;
    return {
      net: netEarnings({ earnings, pointsCash, rewards, fines }),
      earnings,
      pointsCash,
      rewards,
      fines,
      list: own.list.filter((r) => r.kind === 'penalty'),
      records: own.list,
      balance: (await this.openBalance(this.db, driverId, false)).balance,
      settlements: await this.settlementRows(driverId),
    };
  }

  /** نقاطي: the balance at today's value, the levels, and his points and payouts, newest first. */
  async points(driverId: number): Promise<DriverPoints> {
    const { balance } = await this.pointsTotals(this.db, driverId);
    const { pointValue, speedLevels } = await this.settings.get();
    const earned = await this.db
      .select({ id: orders.id, points: orders.driverPoints, minutesPerKm: orders.minutesPerKm, at: orders.createdAt })
      .from(orders)
      .where(and(eq(orders.driverId, driverId), eq(orders.status, 'delivered'), sql`${orders.driverPoints} > 0`))
      .orderBy(desc(orders.id))
      .limit(LIST_LIMIT);
    const paid = await this.db.select().from(driverPayouts).where(eq(driverPayouts.driverId, driverId)).orderBy(desc(driverPayouts.id)).limit(LIST_LIMIT);
    // Payouts first, so one in the same second as an order's points still shows above it.
    const entries: DriverPointsEntry[] = [
      ...paid.map((p) => ({ kind: 'payout' as const, points: p.points, value: p.value, order: null, minutesPerKm: null, createdAt: p.createdAt.toISOString() })),
      ...earned.map((o) => ({ kind: 'order' as const, points: o.points, value: null, order: orderRef(o.id), minutesPerKm: o.minutesPerKm, createdAt: o.at.toISOString() })),
    ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return { balance, value: cents(balance * pointValue), pointValue, levels: speedLevels, entries };
  }

  // The admin's side.

  async adminMoney(driverId: number): Promise<AdminDriverMoney> {
    await this.driver(driverId);
    const money = await this.money(driverId);
    const { balance, value } = await this.points(driverId);
    return { ...money, points: { balance, value } };
  }

  /**
   * "تصفير" (D6): settles what the admin saw (409 SETTLEMENT_CHANGED when it changed since, 409
   * NOTHING_TO_SETTLE with nothing open). His row is locked and the rows settled are the ones counted,
   * so a delivery meanwhile waits for the next one. His speed points are paid with it ("تم الصرف").
   */
  async settle(adminId: number, driverId: number, seen: SettleInput): Promise<DriverSettlement> {
    await this.driver(driverId);
    const made = await this.db.transaction(async (tx) => {
      await tx.select({ id: drivers.userId }).from(drivers).where(eq(drivers.userId, driverId)).for('update');
      const open = await this.openBalance(tx, driverId, true);
      const { balance } = open;
      if (!open.orderIds.length && !open.recordIds.length && balance.owedToHim.points <= 0) {
        throw new ApiException(HttpStatus.CONFLICT, 'NOTHING_TO_SETTLE', 'Nothing to settle since the last one');
      }
      if (balance.difference !== seen.difference || balance.payer !== seen.payer) {
        throw new ApiException(HttpStatus.CONFLICT, 'SETTLEMENT_CHANGED', 'His balance changed; look again');
      }
      const [row] = await tx
        .insert(driverSettlements)
        .values({ driverId, orders: balance.orders, owedToHim: balance.owedToHim.total, heHolds: balance.heHolds.total, difference: balance.difference, payer: balance.payer, byId: adminId })
        .$returningId();
      const id = row!.id;
      if (open.orderIds.length) await tx.update(orders).set({ driverSettlementId: id }).where(inArray(orders.id, open.orderIds));
      if (open.recordIds.length) await tx.update(rewardRecords).set({ settlementId: id }).where(inArray(rewardRecords.id, open.recordIds));
      if (balance.owedToHim.points > 0) {
        await tx.insert(driverPayouts).values({ driverId, points: balance.owedToHim.points, value: balance.owedToHim.pointsCash, settlementId: id, byId: adminId });
      }
      return id;
    });
    const [settled] = await this.settlementRows(driverId, made);
    this.notices.tell([driverId], (locale) => settledNotice(settled!.payer, settled!.difference, locale), { path: '/driver-money', keep: true });
    return settled!;
  }

  /** التصفير on المندوبين: every courier's open balance. */
  async balances(): Promise<{ driver: { id: number; name: string; phone: string }; balance: SettlementBalance }[]> {
    const list = await this.db
      .select({ id: users.id, first: users.firstName, last: users.lastName, phone: users.phone })
      .from(users)
      .where(and(eq(users.role, 'driver'), isNull(users.deletedAt)))
      .orderBy(users.id);
    const out = [];
    for (const d of list) {
      const { balance } = await this.openBalance(this.db, d.id, false);
      out.push({ driver: { id: d.id, name: `${d.first} ${d.last}`.trim(), phone: d.phone }, balance });
    }
    return out;
  }

  // Helpers.

  /**
   * What is not settled yet: his delivered orders (the cash gap of each, D6), his rewards and penalties,
   * and his speed points balance at today's value. `lock` holds the rows until the settlement is saved.
   */
  private async openBalance(tx: Db | Tx, driverId: number, lock: boolean): Promise<{ balance: SettlementBalance; orderIds: number[]; recordIds: number[] }> {
    const ordersQuery = tx
      .select({ id: orders.id, total: orders.total, walletPaid: orders.walletPaid, pointsPaid: orders.pointsPaid, storeFromDriver: orders.storeFromDriver, earning: earningSql })
      .from(orders)
      .where(and(eq(orders.driverId, driverId), eq(orders.status, 'delivered'), isNull(orders.driverSettlementId)));
    const recordsQuery = tx
      .select({ id: rewardRecords.id, kind: rewardRecords.kind, amount: rewardRecords.amount })
      .from(rewardRecords)
      .where(and(eq(rewardRecords.driverId, driverId), isNull(rewardRecords.settlementId)));
    const open = lock ? await ordersQuery.for('update') : await ordersQuery;
    const records = lock ? await recordsQuery.for('update') : await recordsQuery;
    let held = 0;
    let uncollected = 0;
    for (const o of open) {
      const gap = cashGap({ ...o, earning: Number(o.earning) });
      if (gap > 0) held += gap;
      else uncollected -= gap;
    }
    const { rewards, penalties } = recordSum(records);
    const { balance: points } = await this.pointsTotals(tx, driverId);
    const { pointValue } = await this.settings.get(tx);
    return {
      balance: settlementBalance({ orders: open.length, held, uncollected, points, pointValue, rewards, penalties }),
      orderIds: open.map((o) => o.id),
      recordIds: records.map((r) => r.id),
    };
  }

  private async settlementRows(driverId: number, id?: number): Promise<DriverSettlement[]> {
    const rows = await this.db
      .select({ s: driverSettlements, first: users.firstName, last: users.lastName })
      .from(driverSettlements)
      .leftJoin(users, eq(users.id, driverSettlements.byId))
      .where(and(eq(driverSettlements.driverId, driverId), id === undefined ? undefined : eq(driverSettlements.id, id)))
      .orderBy(desc(driverSettlements.id))
      .limit(LIST_LIMIT);
    return rows.map(({ s, first, last }) => ({
      id: s.id,
      orders: s.orders,
      owedToHim: s.owedToHim,
      heHolds: s.heHolds,
      difference: s.difference,
      payer: s.payer,
      by: s.byId === null ? null : { id: s.byId, name: `${first ?? ''} ${last ?? ''}`.trim() },
      createdAt: s.createdAt.toISOString(),
    }));
  }

  /** One statement, so a delivery or a payout between two reads can't make the balance go negative. */
  private async pointsTotals(tx: Db | Tx, driverId: number): Promise<{ balance: number; paidValue: number }> {
    const [row] = await tx
      .select({
        earned: sql<string | null>`(select sum(${orders.driverPoints}) from ${orders} where ${orders.driverId} = ${driverId} and ${orders.status} = 'delivered')`,
        paid: sql<string | null>`(select sum(${driverPayouts.points}) from ${driverPayouts} where ${driverPayouts.driverId} = ${driverId})`,
        paidValue: sql<string | null>`(select sum(${driverPayouts.value}) from ${driverPayouts} where ${driverPayouts.driverId} = ${driverId})`,
      })
      .from(sql`(select 1) as one`);
    return { balance: Number(row?.earned ?? 0) - Number(row?.paid ?? 0), paidValue: Number(row?.paidValue ?? 0) };
  }

  private async driver(id: number): Promise<void> {
    const [row] = await this.db.select({ id: users.id }).from(users).where(and(eq(users.id, id), eq(users.role, 'driver')));
    if (!row) throw driverNotFound();
  }
}
