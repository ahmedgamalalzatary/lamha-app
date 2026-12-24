import { BadRequestException, HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  type AdminBanner,
  type AdminCoupon,
  type BannerInput,
  COUPON_PHONES_MAX,
  type CouponCustomer,
  type CouponInput,
  type CouponLinkResult,
  type CouponOrders,
  type CouponProblem,
  type CouponReminder,
  couponDiscount,
  couponInputProblem,
  couponProblem,
  type CouponRule,
  couponStatus,
  couponWarnings,
  discountRange,
  normalizeCode,
  parsePhones,
  productSaving,
  type RailPick,
  type StoreOffers,
  type Voucher,
} from '@tawsela/shared';
import { and, asc, count, desc, eq, gt, inArray, isNotNull, isNull, lte, notInArray, or, gte, type SQL, sql } from 'drizzle-orm';
import { ApiException } from '../../common/api-exception.js';
import { TtlCache } from '../../common/ttl-cache.js';
import type { Env } from '../../core/config/env.js';
import { type Db, InjectDb } from '../../core/db/db.module.js';
import { type Tx, type ProductRow, products, storeCategories, type StoreRow, stores, orders, outreachSends, users, banners, type BannerRow, couponCustomers, couponUses, type CouponRow, coupons, railPicks  } from '@tawsela/db';
import { canNotifySql } from '../notifications/can-notify.js';

/** Products on a home rail (§8.2). */
const RAIL_PRODUCTS = 10;

const notFound = (what: string) => new ApiException(HttpStatus.NOT_FOUND, 'NOT_FOUND', `No ${what} has this id`);

/** A stored time as ISO, or null. */
const iso = (d: Date | null) => d?.toISOString() ?? null;
const toDate = (s: string | null) => (s === null ? null : new Date(s));

const toRule = (row: CouponRow): CouponRule => ({
  active: row.active,
  storeId: row.storeId,
  kind: row.kind,
  value: row.value,
  maxDiscount: row.maxDiscount,
  minOrder: row.minOrder,
  startsAt: iso(row.startsAt),
  endsAt: iso(row.endsAt),
  perCustomer: row.perCustomer,
  totalLimit: row.totalLimit,
  audience: row.audience,
});

const toVoucher = (row: CouponRow): Voucher => ({
  id: row.id,
  code: row.code,
  title: row.title,
  storeId: row.storeId,
  kind: row.kind,
  value: row.value,
  maxDiscount: row.maxDiscount,
  minOrder: row.minOrder,
  endsAt: iso(row.endsAt),
});

/** A code that works right now: switched on and in its dates (its use limits are checked apart). */
const liveNow = (now: Date): SQL =>
  and(eq(coupons.active, true), or(isNull(coupons.startsAt), lte(coupons.startsAt, now)), or(isNull(coupons.endsAt), gte(coupons.endsAt, now)))!;

/** The same, for a code already read. */
const isLiveNow = (row: CouponRow, now: Date): boolean => row.active && (row.startsAt === null || row.startsAt <= now) && (row.endsAt === null || row.endsAt >= now);

/** Only a code with a total limit needs its uses counted to be shown (capacity review #9). */
const limitedIds = (rows: CouponRow[]): number[] => rows.filter((r) => r.totalLimit !== null).map((r) => r.id);

/** A code applied at checkout. */
export interface AppliedCoupon {
  row: CouponRow;
  discount: number;
}

/**
 * Offers, codes and banners (contract §8.2, §8.4, §8.7, §8.10; §11 A14–A15). The admin makes all of
 * them [Owner, 2026-11-26]; who pays a discount is set per offer.
 */
@Injectable()
export class OffersService {
  /** The switched-on codes with uses left, newest first: every store page asks for them. */
  private readonly codes: TtlCache<CouponRow[]>;

  constructor(
    @InjectDb() private readonly db: Db,
    config: ConfigService<Env, true>,
  ) {
    this.codes = new TtlCache(config.get('CATALOG_CACHE_SECONDS', { infer: true }) * 1000, 1);
  }

  // Codes: the admin's side

  async listCoupons(): Promise<AdminCoupon[]> {
    const rows = await this.db.select({ coupon: coupons, storeName: stores.name }).from(coupons).leftJoin(stores, eq(stores.id, coupons.storeId)).orderBy(desc(coupons.id));
    return this.withCounts(rows);
  }

  async coupon(id: number): Promise<AdminCoupon> {
    const rows = await this.db.select({ coupon: coupons, storeName: stores.name }).from(coupons).leftJoin(stores, eq(stores.id, coupons.storeId)).where(eq(coupons.id, id));
    if (!rows.length) throw notFound('code');
    return (await this.withCounts(rows))[0]!;
  }

  /** Each code with its uses, linked customers and what it took off orders that still stand (D12). */
  private async withCounts(rows: { coupon: CouponRow; storeName: string | null }[]): Promise<AdminCoupon[]> {
    const ids = rows.map((r) => r.coupon.id);
    if (!ids.length) return [];
    const [used, linked, taken, reminded] = await Promise.all([
      this.usesOf(ids),
      this.db.select({ id: couponCustomers.couponId, n: count() }).from(couponCustomers).where(inArray(couponCustomers.couponId, ids)).groupBy(couponCustomers.couponId),
      this.db
        .select({ id: orders.couponId, discount: sql<string | null>`sum(${orders.couponDiscount})` })
        .from(orders)
        .where(and(inArray(orders.couponId, ids), notInArray(orders.status, ['rejected', 'cancelled'])))
        .groupBy(orders.couponId),
      this.db
        .select({ id: outreachSends.couponId, at: outreachSends.createdAt, count: outreachSends.recipients })
        .from(outreachSends)
        .where(and(inArray(outreachSends.couponId, ids), eq(outreachSends.kind, 'reminder')))
        .orderBy(desc(outreachSends.id)),
    ]);
    // D13: the newest reminder of each code comes first.
    const reminders = new Map<number, CouponReminder>();
    for (const r of reminded) if (!reminders.has(r.id!)) reminders.set(r.id!, { at: r.at.toISOString(), count: r.count });
    const customers = new Map(linked.map((r) => [r.id, r.n]));
    const discounts = new Map(taken.map((r) => [r.id!, Math.round(Number(r.discount ?? 0) * 100) / 100]));
    const now = new Date();
    return rows.map(({ coupon, storeName }) => this.toAdmin(coupon, storeName, used.get(coupon.id) ?? 0, customers.get(coupon.id) ?? 0, discounts.get(coupon.id) ?? 0, now, reminders.get(coupon.id) ?? null));
  }

  async createCoupon(input: CouponInput): Promise<AdminCoupon> {
    await this.checkCoupon(input);
    const [made] = await this.db
      .insert(coupons)
      .values({ ...input, codeKey: normalizeCode(input.code), startsAt: toDate(input.startsAt), endsAt: toDate(input.endsAt) })
      .$returningId();
    this.codes.clear();
    return this.coupon(made!.id);
  }

  async updateCoupon(id: number, change: Partial<CouponInput>): Promise<AdminCoupon> {
    const current = await this.coupon(id);
    const { id: _id, storeName: _s, used: _u, createdAt: _c, customers: _n, discountTotal: _d, status: _st, warnings: _w, lastReminder: _r, ...saved } = current;
    await this.checkCoupon({ ...saved, ...change });
    const { startsAt, endsAt, ...rest } = change;
    const values = {
      ...rest,
      ...(rest.code === undefined ? {} : { codeKey: normalizeCode(rest.code) }),
      ...(startsAt === undefined ? {} : { startsAt: toDate(startsAt) }),
      ...(endsAt === undefined ? {} : { endsAt: toDate(endsAt) }),
    };
    if (Object.keys(values).length) await this.db.update(coupons).set(values).where(eq(coupons.id, id));
    this.codes.clear();
    return this.coupon(id);
  }

  /** Orders keep the code and discount they were placed with. */
  async deleteCoupon(id: number): Promise<AdminCoupon> {
    const current = await this.coupon(id);
    await this.db.delete(coupons).where(eq(coupons.id, id));
    this.codes.clear();
    return current;
  }

  private async checkCoupon(input: CouponInput): Promise<void> {
    const problem = couponInputProblem(input);
    if (problem) throw new BadRequestException(`Invalid ${problem}`);
    if (input.storeId !== null) await this.storeOrThrow(input.storeId);
  }

  private toAdmin(row: CouponRow, storeName: string | null, used: number, customers: number, discountTotal: number, now: Date, lastReminder: CouponReminder | null): AdminCoupon {
    const rule = toRule(row);
    return {
      ...rule,
      id: row.id,
      code: row.code,
      title: row.title,
      paidBy: row.paidBy,
      storeName,
      used,
      createdAt: row.createdAt.toISOString(),
      customers,
      discountTotal,
      status: couponStatus({ ...rule, used }, now),
      warnings: couponWarnings({ ...rule, customers }),
      lastReminder,
    };
  }

  // Codes: the linked customers and the orders (D12)

  /** The customers linked to a code, the latest first, with their uses on orders that still stand. */
  async couponCustomers(id: number): Promise<CouponCustomer[]> {
    await this.coupon(id);
    const rows = await this.db
      .select({
        id: users.id,
        firstName: users.firstName,
        lastName: users.lastName,
        phone: users.phone,
        canNotify: canNotifySql,
        used: sql<string>`(select count(*) from ${couponUses} where ${couponUses.couponId} = ${id} and ${couponUses.userId} = ${users}.id)`,
      })
      .from(couponCustomers)
      .innerJoin(users, eq(users.id, couponCustomers.userId))
      .where(and(eq(couponCustomers.couponId, id), isNull(users.deletedAt)))
      .orderBy(desc(couponCustomers.createdAt), desc(users.id));
    return rows.map((r) => ({ id: r.id, name: `${r.firstName} ${r.lastName}`.trim(), phone: r.phone, canNotify: r.canNotify, used: Number(r.used) }));
  }

  /** Links the customers whose numbers are in the pasted text; up to COUPON_PHONES_MAX numbers (422 COUPON_PHONES_MAX). */
  async linkCustomers(id: number, text: string): Promise<CouponLinkResult> {
    await this.coupon(id);
    const { phones, invalid } = parsePhones(text);
    if (phones.length > COUPON_PHONES_MAX) {
      throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, 'COUPON_PHONES_MAX', `Up to ${COUPON_PHONES_MAX} numbers at once`);
    }
    if (!phones.length) return { added: 0, already: 0, unknown: [], invalid };
    const found = await this.db
      .select({ id: users.id, phone: users.phone })
      .from(users)
      .where(and(inArray(users.phone, phones), eq(users.role, 'customer'), isNull(users.deletedAt)));
    const known = new Set(found.map((u) => u.phone));
    const unknown = phones.filter((p) => !known.has(p));
    if (!found.length) return { added: 0, already: 0, unknown, invalid };
    // Two pastes at once: a link the other one made is skipped, and counted from what was inserted.
    const [res] = await this.db
      .insert(couponCustomers)
      .ignore()
      .values(found.map((u) => ({ couponId: id, userId: u.id })));
    return { added: res.affectedRows, already: found.length - res.affectedRows, unknown, invalid };
  }

  async unlinkCustomer(id: number, userId: number): Promise<AdminCoupon> {
    const current = await this.coupon(id);
    await this.db.delete(couponCustomers).where(and(eq(couponCustomers.couponId, id), eq(couponCustomers.userId, userId)));
    return current;
  }

  /** طلبات الكوبون: every order placed with it, the latest first; the totals count the ones that still stand. */
  async couponOrders(id: number): Promise<CouponOrders> {
    await this.coupon(id);
    const rows = await this.db
      .select({
        id: orders.id,
        at: orders.createdAt,
        firstName: users.firstName,
        lastName: users.lastName,
        phone: users.phone,
        store: stores.name,
        status: orders.status,
        discount: orders.couponDiscount,
        total: orders.total,
      })
      .from(orders)
      .innerJoin(users, eq(users.id, orders.customerId))
      .innerJoin(stores, eq(stores.id, orders.storeId))
      .where(eq(orders.couponId, id))
      .orderBy(desc(orders.id));
    const standing = rows.filter((r) => r.status !== 'rejected' && r.status !== 'cancelled');
    return {
      uses: standing.length,
      discount: Math.round(standing.reduce((n, r) => n + Number(r.discount), 0) * 100) / 100,
      rows: rows.map((r) => ({
        id: r.id,
        code: String(100000 + r.id),
        at: r.at.toISOString(),
        customer: { name: `${r.firstName} ${r.lastName}`.trim(), phone: r.phone },
        store: r.store,
        status: r.status,
        discount: Number(r.discount),
        total: Number(r.total),
      })),
    };
  }

  /** Uses on orders that still stand, per code. */
  private async usesOf(ids: number[], db: Db | Tx = this.db): Promise<Map<number, number>> {
    if (!ids.length) return new Map();
    const rows = await db.select({ id: couponUses.couponId, n: count() }).from(couponUses).where(inArray(couponUses.couponId, ids)).groupBy(couponUses.couponId);
    return new Map(rows.map((r) => [r.id, r.n]));
  }

  // Codes: the customer's side

  /**
   * قسائمي (§8.4): the codes that work at this store now, its own first, newest first; used-up ones
   * left out. D12: a new customers' code shows to a customer with no delivered order (and to a guest),
   * a listed one only to its customers.
   *
   * The codes are kept like the catalog (CATALOG_CACHE_SECONDS), so one just used up may still show
   * that long; the checkout reads it fresh. The admin's changes show at once, and a code's dates and
   * the customer's own part (is he new, is he linked) are looked at on every call.
   */
  async vouchersFor(storeId: number, userId?: number): Promise<Voucher[]> {
    const now = new Date();
    const rows = (await this.codes.get('', () => this.codesWithUsesLeft())).filter((r) => isLiveNow(r, now) && (r.storeId === storeId || r.storeId === null));
    const listed = rows.filter((r) => r.audience === 'listed').map((r) => r.id);
    const [isNew, mine] = await Promise.all([
      userId === undefined || (rows.some((r) => r.audience === 'new') && this.isNewCustomer(this.db, userId)),
      userId === undefined ? new Set<number>() : this.linkedTo(userId, listed),
    ]);
    const shown = rows.filter((r) => r.audience === 'all' || (r.audience === 'new' && isNew) || mine.has(r.id));
    // Both parts stay newest first.
    return [...shown.filter((r) => r.storeId !== null), ...shown.filter((r) => r.storeId === null)].map(toVoucher);
  }

  private async codesWithUsesLeft(): Promise<CouponRow[]> {
    const rows = await this.db.select().from(coupons).where(eq(coupons.active, true)).orderBy(desc(coupons.id));
    const used = await this.usesOf(limitedIds(rows));
    return rows.filter((r) => r.totalLimit === null || (used.get(r.id) ?? 0) < r.totalLimit);
  }

  /** Which of these codes the customer is linked to (D12). */
  private async linkedTo(userId: number, ids: number[]): Promise<Set<number>> {
    if (!ids.length) return new Set();
    const rows = await this.db.select({ id: couponCustomers.couponId }).from(couponCustomers).where(and(eq(couponCustomers.userId, userId), inArray(couponCustomers.couponId, ids)));
    return new Set(rows.map((r) => r.id));
  }

  /**
   * The code typed at checkout (§8.7), or a 422 saying why it cannot be used. At placing (`lock`) the
   * code's row is locked, so the last use of a limited code goes to one order.
   */
  async apply(tx: Tx, userId: number, storeId: number, itemsTotal: number, code: string, lock = false): Promise<AppliedCoupon> {
    const query = tx.select().from(coupons).where(eq(coupons.codeKey, normalizeCode(code)));
    const [row] = lock ? await query.for('update') : await query;
    const fail = (problem: CouponProblem) => new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, problem, 'This code cannot be used on this order');
    if (!row) throw fail('COUPON_NOT_FOUND');
    const [mine] = await tx.select({ n: count() }).from(couponUses).where(and(eq(couponUses.couponId, row.id), eq(couponUses.userId, userId)));
    const all = (await this.usesOf([row.id], tx)).get(row.id) ?? 0;
    const [link] = await tx.select({ n: count() }).from(couponCustomers).where(and(eq(couponCustomers.couponId, row.id), eq(couponCustomers.userId, userId)));
    const problem = couponProblem(toRule(row), {
      now: new Date(),
      storeId,
      itemsTotal,
      usedByMe: mine?.n ?? 0,
      usedByAll: all,
      isNew: await this.isNewCustomer(tx, userId),
      listed: (link?.n ?? 0) > 0,
    });
    if (problem) throw fail(problem);
    return { row, discount: couponDiscount(row, itemsTotal) };
  }

  /** [Owner, 2026-11-30] A new customer has no delivered order yet. */
  private async isNewCustomer(db: Db | Tx, userId: number): Promise<boolean> {
    const [done] = await db.select({ n: count() }).from(orders).where(and(eq(orders.customerId, userId), eq(orders.status, 'delivered')));
    return (done?.n ?? 0) === 0;
  }

  async use(tx: Tx, couponId: number, userId: number, orderId: number): Promise<void> {
    await tx.insert(couponUses).values({ couponId, userId, orderId });
  }

  /** C2: a stopped order moved back takes its code again; 409 COUPON_USED_UP when the code's uses ran out meanwhile. */
  async useAgain(tx: Tx, couponId: number, userId: number, orderId: number): Promise<void> {
    const [coupon] = await tx.select().from(coupons).where(eq(coupons.id, couponId)).for('update');
    if (!coupon) return;
    const [all] = await tx.select({ n: count() }).from(couponUses).where(eq(couponUses.couponId, couponId));
    const [mine] = await tx.select({ n: count() }).from(couponUses).where(and(eq(couponUses.couponId, couponId), eq(couponUses.userId, userId)));
    if ((coupon.totalLimit !== null && (all?.n ?? 0) >= coupon.totalLimit) || (mine?.n ?? 0) >= coupon.perCustomer) {
      throw new ApiException(HttpStatus.CONFLICT, 'COUPON_USED_UP', "The order's code has no uses left");
    }
    await this.use(tx, couponId, userId, orderId);
  }

  /** A rejected or cancelled order gives its code's use back. */
  async release(tx: Tx, orderId: number): Promise<void> {
    await tx.delete(couponUses).where(eq(couponUses.orderId, orderId));
  }

  // Offers on stores

  /** Each store's offers (§8.3, §8.10): its newest own code, its free delivery and its product discounts. */
  async storeOffers(rows: StoreRow[]): Promise<Map<number, StoreOffers>> {
    const ids = rows.map((r) => r.id);
    const map = new Map<number, StoreOffers>(rows.map((r) => [r.id, { voucher: null, freeDeliveryFrom: r.freeDeliveryFrom, discount: null }]));
    if (!ids.length) return map;
    const [own, discounted] = await Promise.all([
      // D12: the store's badge shows a code for everyone only.
      this.db.select().from(coupons).where(and(liveNow(new Date()), inArray(coupons.storeId, ids), eq(coupons.audience, 'all'))).orderBy(desc(coupons.id)),
      this.db
        .select({ storeId: products.storeId, price: products.price, oldPrice: products.oldPrice })
        .from(products)
        .where(and(inArray(products.storeId, ids), eq(products.active, true), isNotNull(products.oldPrice), gt(products.oldPrice, products.price))),
    ]);
    const used = await this.usesOf(limitedIds(own));
    for (const c of own) {
      const offers = map.get(c.storeId!)!;
      if (!offers.voucher && (c.totalLimit === null || (used.get(c.id) ?? 0) < c.totalLimit)) offers.voucher = toVoucher(c);
    }
    for (const id of ids) map.get(id)!.discount = discountRange(discounted.filter((p) => p.storeId === id).map(productSaving));
    return map;
  }

  /** The admin's product discount (§8.10): an old price above the price, or none. */
  async setDiscount(productId: number, oldPrice: number | null, paidBy: 'store' | 'app'): Promise<ProductRow> {
    const [row] = await this.db.select().from(products).where(eq(products.id, productId));
    if (!row) throw notFound('product');
    if (oldPrice !== null && oldPrice <= row.price) throw new BadRequestException('The old price must be above the price');
    await this.db.update(products).set({ oldPrice, discountPaidBy: paidBy }).where(eq(products.id, productId));
    return { ...row, oldPrice, discountPaidBy: paidBy };
  }

  // Banners

  async listBanners(): Promise<AdminBanner[]> {
    const rows = await this.db.select({ banner: banners, storeName: stores.name }).from(banners).innerJoin(stores, eq(stores.id, banners.storeId)).orderBy(asc(banners.place), asc(banners.sortOrder), asc(banners.id));
    const picks = await this.adminPicks(rows.map((r) => r.banner.id));
    return rows.map(({ banner, storeName }) => toAdminBanner(banner, storeName, picks.get(banner.id) ?? []));
  }

  async banner(id: number): Promise<AdminBanner> {
    const [row] = await this.db.select({ banner: banners, storeName: stores.name }).from(banners).innerJoin(stores, eq(stores.id, banners.storeId)).where(eq(banners.id, id));
    if (!row) throw notFound('banner');
    return toAdminBanner(row.banner, row.storeName, (await this.adminPicks([id])).get(id) ?? []);
  }

  async createBanner(input: BannerInput): Promise<AdminBanner> {
    const { picks, ...values } = input;
    await this.storeOrThrow(values.storeId);
    if (picks) await this.picksOrThrow(picks);
    const id = await this.db.transaction(async (tx) => {
      const [made] = await tx.insert(banners).values(values).$returningId();
      if (picks) await writePicks(tx, made!.id, picks);
      return made!.id;
    });
    return this.banner(id);
  }

  async updateBanner(id: number, change: Partial<BannerInput>): Promise<AdminBanner> {
    const { picks, ...values } = change;
    await this.banner(id);
    if (values.storeId !== undefined) await this.storeOrThrow(values.storeId);
    if (picks) await this.picksOrThrow(picks);
    await this.db.transaction(async (tx) => {
      if (Object.keys(values).length) await tx.update(banners).set(values).where(eq(banners.id, id));
      if (picks) {
        await tx.delete(railPicks).where(eq(railPicks.bannerId, id));
        await writePicks(tx, id, picks);
      }
    });
    return this.banner(id);
  }

  /** H4: each rail's picks as the admin sees them, with the product's and its store's names. */
  private async adminPicks(bannerIds: number[]): Promise<Map<number, AdminBanner['picks']>> {
    const out = new Map<number, AdminBanner['picks']>();
    if (!bannerIds.length) return out;
    const rows = await this.db
      .select({ bannerId: railPicks.bannerId, productId: railPicks.productId, sticker: railPicks.sticker, name: products.name, storeName: stores.name })
      .from(railPicks)
      .innerJoin(products, eq(products.id, railPicks.productId))
      .innerJoin(stores, eq(stores.id, products.storeId))
      .where(inArray(railPicks.bannerId, bannerIds))
      .orderBy(asc(railPicks.sortOrder));
    for (const { bannerId, ...pick } of rows) out.set(bannerId, [...(out.get(bannerId) ?? []), pick]);
    return out;
  }

  /** H4: every picked product exists, once. */
  private async picksOrThrow(picks: RailPick[]): Promise<void> {
    const ids = picks.map((p) => p.productId);
    if (new Set(ids).size !== ids.length) throw new BadRequestException('A product may be on a rail only once');
    if (!ids.length) return;
    const found = await this.db.select({ id: products.id }).from(products).where(inArray(products.id, ids));
    if (found.length !== ids.length) throw notFound('product');
  }

  /**
   * H4, home: the picks of these rails customers may order (active products of visible stores), in order,
   * with each one's store.
   */
  async homeRailPicks(bannerIds: number[]): Promise<Map<number, { product: ProductRow; store: { id: number; name: string; logo: string | null }; sticker: string | null }[]>> {
    const out = new Map<number, { product: ProductRow; store: { id: number; name: string; logo: string | null }; sticker: string | null }[]>();
    if (!bannerIds.length) return out;
    // A rail with picks keeps an entry even when none can be shown now, so it never falls back to its store's products.
    const configured = await this.db.selectDistinct({ bannerId: railPicks.bannerId }).from(railPicks).where(inArray(railPicks.bannerId, bannerIds));
    for (const { bannerId } of configured) out.set(bannerId, []);
    const rows = await this.db
      .select({ bannerId: railPicks.bannerId, sticker: railPicks.sticker, product: products, store: { id: stores.id, name: stores.name, logo: stores.logo } })
      .from(railPicks)
      .innerJoin(products, eq(products.id, railPicks.productId))
      .innerJoin(stores, eq(stores.id, products.storeId))
      .where(and(inArray(railPicks.bannerId, bannerIds), eq(products.active, true), eq(stores.active, true)))
      .orderBy(asc(railPicks.sortOrder));
    for (const { bannerId, ...item } of rows) out.set(bannerId, [...(out.get(bannerId) ?? []), item]);
    return out;
  }

  async deleteBanner(id: number): Promise<AdminBanner> {
    const current = await this.banner(id);
    await this.db.delete(banners).where(eq(banners.id, id));
    return current;
  }

  /** Home (§8.2): the active banners of visible stores, the carousel first, each in the admin's order. */
  async homeBanners(): Promise<{ banner: BannerRow; store: Pick<StoreRow, 'id' | 'name' | 'vertical' | 'logo'> }[]> {
    return this.db
      .select({ banner: banners, store: { id: stores.id, name: stores.name, vertical: stores.vertical, logo: stores.logo } })
      .from(banners)
      .innerJoin(stores, eq(stores.id, banners.storeId))
      .where(and(eq(banners.active, true), eq(stores.active, true)))
      .orderBy(asc(banners.place), asc(banners.sortOrder), asc(banners.id));
  }

  /** A rail's products: the store's first ones customers may order, in menu order. */
  async railProducts(storeId: number): Promise<ProductRow[]> {
    const rows = await this.db
      .select({ product: products })
      .from(products)
      .innerJoin(storeCategories, eq(storeCategories.id, products.categoryId))
      .where(and(eq(products.storeId, storeId), eq(products.active, true)))
      .orderBy(asc(storeCategories.sortOrder), asc(storeCategories.id), asc(products.sortOrder), asc(products.id))
      .limit(RAIL_PRODUCTS);
    return rows.map((r) => r.product);
  }

  private async storeOrThrow(id: number): Promise<void> {
    const [row] = await this.db.select({ id: stores.id }).from(stores).where(eq(stores.id, id));
    if (!row) throw notFound('store');
  }
}

const writePicks = async (tx: Tx, bannerId: number, picks: RailPick[]): Promise<void> => {
  if (picks.length) await tx.insert(railPicks).values(picks.map((p, sortOrder) => ({ bannerId, productId: p.productId, sticker: p.sticker ?? null, sortOrder })));
};

const toAdminBanner = (row: BannerRow, storeName: string, picks: AdminBanner['picks']): AdminBanner => ({
  id: row.id,
  image: row.image,
  place: row.place,
  storeId: row.storeId,
  opens: row.opens,
  sortOrder: row.sortOrder,
  active: row.active,
  storeName,
  title: row.title,
  subtitle: row.subtitle,
  picks,
});
