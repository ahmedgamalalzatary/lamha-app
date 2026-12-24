import { BadRequestException, HttpStatus, Injectable } from '@nestjs/common';
import {
  type AdminRating,
  type AdminTicket,
  hasBannedWords,
  type RatePrompt,
  type RatingInput,
  ratingProblem,
  type ReviewReportReason,
  type Role,
  STORE_REVIEWS_PAGE,
  type StoreReview,
  type StoreReviews,
  type SupportPhone,
  type TicketInput,
  type TicketStatus,
  type TicketType,
} from '@tawsela/shared';
import { and, asc, count, desc, eq, gte, inArray, isNull, lt, ne, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/mysql-core';
import { ApiException } from '../../common/api-exception.js';
import { type Db, InjectDb } from '../../core/db/db.module.js';
import { prepared } from '../../core/db/prepared.js';
import type { AuthUser } from '../../common/decorators/current-user.decorator.js';
import { nameOf } from '../audit/audit.service.js';
import { stores, orderLines, orders, users, ratings, reviewBlocks, reviewReports, supportPhones, type TicketRow, tickets } from '@tawsela/db';
import { AdminAlertsService } from '../alerts/alerts.service.js';
import { signedFiles } from '../uploads/private-files.js';

const codeOf = (id: number) => String(100000 + id);

/** The word filter (S8 g): a review's words or the admin's reply with an insult are refused. */
function refuseInsults(text: string): void {
  if (hasBannedWords(text)) throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, 'TEXT_NOT_ALLOWED', 'The text holds words that are not allowed');
}
const orderNotFound = () => new ApiException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'You have no order with this id');
const noTicket = () => new ApiException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'No ticket has this id');
/** B2: the admin who took a ticket (or, before tracking, closed it). */
const handlers = alias(users, 'handlers');
/** The popup asks only about orders from the last few days [Derived]. */
const PROMPT_DAYS = 3;

/** Ratings, complaints, suggestions and "تواصل معنا" (contract §8.8, §8.14, §11 الشكاوى والاقتراحات). */
@Injectable()
export class SupportService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly alerts: AdminAlertsService,
  ) {}

  // The customer's side.

  /**
   * One rating per delivered order. The order row is locked, so a double tap rates once; the store's
   * sum and count move in the same transaction, so its average never drifts.
   */
  async rate(userId: number, orderId: number, input: RatingInput): Promise<void> {
    const problem = ratingProblem(input);
    if (problem) throw new BadRequestException(problem === 'reason' ? 'Pick at least one reason for a low rating' : `Invalid rating ${problem}`);
    refuseInsults(input.text);
    await this.db.transaction(async (tx) => {
      const [order] = await tx
        .select()
        .from(orders)
        .where(and(eq(orders.id, orderId), eq(orders.customerId, userId)))
        .for('update');
      if (!order) throw orderNotFound();
      if (order.status !== 'delivered') throw new ApiException(HttpStatus.CONFLICT, 'ORDER_STATUS', 'Only a delivered order can be rated');
      const [already] = await tx.select({ id: ratings.id }).from(ratings).where(eq(ratings.orderId, orderId));
      if (already) throw new ApiException(HttpStatus.CONFLICT, 'ALREADY_RATED', 'This order is rated already');
      await tx.insert(ratings).values({ orderId, customerId: userId, storeId: order.storeId, stars: input.stars, tags: input.tags, text: input.text.trim() });
      await tx
        .update(stores)
        .set({ ratingSum: sql`${stores.ratingSum} + ${input.stars}`, ratingCount: sql`${stores.ratingCount} + 1` })
        .where(eq(stores.id, order.storeId));
    });
  }

  /**
   * The store page's reviews (L2 #5): how many ratings gave each number of stars, then the ones with words,
   * newest first, with the customer's first name only and the store's reply.
   */
  async storeReviews(storeId: number, before?: number, viewerId?: number): Promise<StoreReviews> {
    const [store] = await this.db.select({ active: stores.active }).from(stores).where(eq(stores.id, storeId));
    if (!store?.active) throw new ApiException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'No store has this id');
    return this.reviewsOf(storeId, before, viewerId);
  }

  /**
   * "حظر" (store review S8 g): the customer stops seeing the reviews of that review's author. 404 for
   * a review not shown; blocking twice, or one's own review, changes nothing.
   */
  async block(ratingId: number, blockerId: number): Promise<void> {
    const [row] = await this.db
      .select({ author: ratings.customerId })
      .from(ratings)
      .innerJoin(stores, eq(stores.id, ratings.storeId))
      .where(and(eq(ratings.id, ratingId), isNull(ratings.hiddenAt), eq(stores.active, true)));
    if (!row) throw new ApiException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'No shown review has this id');
    if (row.author === blockerId) return;
    await this.db.insert(reviewBlocks).values({ blockerId, blockedId: row.author }).onDuplicateKeyUpdate({ set: { blockedId: row.author } });
  }

  /** آراء العملاء (L10 #23): the partner's own store's reviews, as the store page shows them, even while switched off. */
  partnerReviews(storeId: number, before?: number): Promise<StoreReviews> {
    return this.reviewsOf(storeId, before);
  }

  private async reviewsOf(storeId: number, before?: number, viewerId?: number): Promise<StoreReviews> {
    // Reviews by people this customer blocked (S8 g) are left out for them.
    const unblocked =
      viewerId === undefined
        ? undefined
        : sql`not exists (select 1 from ${reviewBlocks} where ${reviewBlocks.blockerId} = ${viewerId} and ${reviewBlocks.blockedId} = ${ratings.customerId})`;
    const levels = await this.db.select({ stars: ratings.stars, n: count() }).from(ratings).where(eq(ratings.storeId, storeId)).groupBy(ratings.stars);
    const bars = [5, 4, 3, 2, 1].map((stars) => levels.find((l) => l.stars === stars)?.n ?? 0) as StoreReviews['bars'];
    const rows = await this.db
      .select({ rating: ratings, name: users.firstName })
      .from(ratings)
      .innerJoin(users, eq(users.id, ratings.customerId))
      // A review the admin hid (S4) leaves the list; its stars stay in the bars.
      .where(and(eq(ratings.storeId, storeId), ne(ratings.text, ''), isNull(ratings.hiddenAt), unblocked, before === undefined ? undefined : lt(ratings.id, before)))
      .orderBy(desc(ratings.id))
      .limit(STORE_REVIEWS_PAGE + 1);
    const page = rows.slice(0, STORE_REVIEWS_PAGE);
    return {
      bars,
      reviews: page.map(({ rating, name }) => toStoreReview(rating, name)),
      next: rows.length > STORE_REVIEWS_PAGE ? page[page.length - 1]!.rating.id : null,
    };
  }

  private readonly unrated = prepared(() =>
    this.db
      .select({ id: orders.id, store: { name: stores.name, logo: stores.logo } })
      .from(orders)
      .innerJoin(stores, eq(stores.id, orders.storeId))
      .leftJoin(ratings, eq(ratings.orderId, orders.id))
      .where(
        and(
          eq(orders.customerId, sql.placeholder('userId')),
          eq(orders.status, 'delivered'),
          gte(orders.createdAt, sql.placeholder('since')),
          isNull(orders.ratingSkippedAt),
          isNull(ratings.id),
        ),
      )
      .orderBy(desc(orders.id))
      .limit(1)
      .prepare(),
  );

  /** The popup when the app opens: the newest delivered order of the last days, not rated or closed. */
  async prompt(userId: number): Promise<RatePrompt | null> {
    const since = orders.createdAt.mapToDriverValue(new Date(Date.now() - PROMPT_DAYS * 24 * 3600_000));
    const [row] = await this.unrated().execute({ userId, since });
    return row ? { id: row.id, code: codeOf(row.id), store: row.store } : null;
  }

  /** ✕ on the popup: it does not come back for this order; the details keep "قيّم طلبك". */
  async skipPrompt(userId: number, orderId: number): Promise<void> {
    const [res] = await this.db
      .update(orders)
      .set({ ratingSkippedAt: new Date() })
      .where(and(eq(orders.id, orderId), eq(orders.customerId, userId)));
    if (res.affectedRows === 0) throw orderNotFound();
  }

  /** A delivery man's complaint names one of the orders he carried; a customer's, one of theirs. */
  async createTicket(me: AuthUser, input: TicketInput): Promise<void> {
    const userId = me.id;
    const lineIds = input.lineIds ?? [];
    let items: string[] = [];
    if (input.orderId !== undefined) {
      if (input.type !== 'complaint') throw new BadRequestException('Only a complaint is about an order');
      const [order] = await this.db
        .select({ id: orders.id })
        .from(orders)
        .where(and(eq(orders.id, input.orderId), eq(me.role === 'driver' ? orders.driverId : orders.customerId, userId)));
      if (!order) throw orderNotFound();
      if (lineIds.length) {
        // The problem items (L4 #13), kept as the order had them.
        const lines = await this.db
          .select({ name: orderLines.name, quantity: orderLines.quantity })
          .from(orderLines)
          .where(and(eq(orderLines.orderId, order.id), inArray(orderLines.id, lineIds)))
          .orderBy(asc(orderLines.id));
        if (lines.length !== lineIds.length) throw new BadRequestException('lineIds must be lines of this order');
        items = lines.map((l) => `${l.quantity} × ${l.name}`);
      }
    } else if (lineIds.length) {
      throw new BadRequestException('Problem items need the order');
    }
    const text = input.text.trim();
    const [saved] = await this.db.insert(tickets).values({ customerId: userId, type: input.type, orderId: input.orderId ?? null, text, items, photos: input.photos ?? [] });
    // The dashboard bell (A2).
    const [from] = await this.db.select({ firstName: users.firstName, lastName: users.lastName }).from(users).where(eq(users.id, userId));
    this.alerts.ticketCreated(saved.insertId, input.type, from ? nameOf(from) : '', text);
  }

  async phones(): Promise<SupportPhone[]> {
    const rows = await this.db.select().from(supportPhones).orderBy(asc(supportPhones.sortOrder));
    return rows.map(({ label, phone }) => ({ label, phone }));
  }

  // The admin's side.

  async adminTickets(filter: { type?: TicketType; status?: TicketStatus; id?: number }): Promise<AdminTicket[]> {
    const rows = await this.ticketRows(
      and(filter.type ? eq(tickets.type, filter.type) : undefined, filter.status ? eq(tickets.status, filter.status) : undefined, filter.id ? eq(tickets.id, filter.id) : undefined),
    );
    return rows;
  }

  /**
   * "استلام" (B2): the ticket becomes this admin's. 409 TICKET_TAKEN when another admin has it or it
   * is closed; taking one's own again changes nothing.
   */
  async takeTicket(adminId: number, id: number): Promise<AdminTicket> {
    const [res] = await this.db.update(tickets).set({ status: 'taken', takenAt: new Date(), takenById: adminId }).where(and(eq(tickets.id, id), eq(tickets.status, 'open')));
    if (res.affectedRows === 0) {
      const ticket = await this.ticket(id);
      if (ticket.status === 'done' || ticket.takenById !== adminId) {
        throw new ApiException(HttpStatus.CONFLICT, 'TICKET_TAKEN', ticket.status === 'done' ? 'This ticket is closed' : 'Another admin took this ticket');
      }
    }
    return this.adminTicket(id);
  }

  /** "تم" (B2): closes a taken ticket, by anyone with tickets.done. 409 TICKET_NOT_TAKEN for a new one. */
  async closeTicket(adminId: number, id: number): Promise<AdminTicket> {
    const [res] = await this.db.update(tickets).set({ status: 'done', doneAt: new Date(), doneById: adminId }).where(and(eq(tickets.id, id), eq(tickets.status, 'taken')));
    if (res.affectedRows === 0) {
      const ticket = await this.ticket(id);
      if (ticket.status === 'open') throw new ApiException(HttpStatus.CONFLICT, 'TICKET_NOT_TAKEN', 'Take the ticket first');
    }
    return this.adminTicket(id);
  }

  /**
   * The route before B2 (the admin app, older dashboards): closing a new ticket takes it for this
   * admin first; opening a closed one again gives it back to whoever took it (new again if nobody did).
   */
  async setTicketStatus(adminId: number, id: number, status: 'open' | 'done'): Promise<AdminTicket> {
    const ticket = await this.ticket(id);
    if (status === 'done') {
      // Only while still new: someone who took it meanwhile keeps it.
      if (ticket.status === 'open') {
        await this.db.update(tickets).set({ status: 'taken', takenAt: new Date(), takenById: adminId }).where(and(eq(tickets.id, id), eq(tickets.status, 'open')));
      }
      if (ticket.status !== 'done') return this.closeTicket(adminId, id);
      return this.adminTicket(id);
    }
    if (ticket.status === 'done') {
      await this.db
        .update(tickets)
        .set(ticket.takenAt ? { status: 'taken', doneAt: null, doneById: null } : { status: 'open', doneAt: null, doneById: null, takenById: null })
        .where(eq(tickets.id, id));
    }
    return this.adminTicket(id);
  }

  private async ticket(id: number): Promise<TicketRow> {
    const [row] = await this.db.select().from(tickets).where(eq(tickets.id, id));
    if (!row) throw noTicket();
    return row;
  }

  private async adminTicket(id: number): Promise<AdminTicket> {
    const [row] = await this.ticketRows(eq(tickets.id, id));
    if (!row) throw noTicket();
    return row;
  }

  /**
   * "إبلاغ" (store review S4): a signed-in customer reports a shown review; once each, a second report
   * changes the reason. 404 for a review that is gone, hidden or on a switched-off store.
   */
  async report(ratingId: number, reporterId: number, reason: ReviewReportReason): Promise<void> {
    const [row] = await this.db
      .select({ id: ratings.id })
      .from(ratings)
      .innerJoin(stores, eq(stores.id, ratings.storeId))
      .where(and(eq(ratings.id, ratingId), ne(ratings.text, ''), isNull(ratings.hiddenAt), eq(stores.active, true)));
    if (!row) throw new ApiException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'No shown review has this id');
    await this.db.insert(reviewReports).values({ ratingId, reporterId, reason }).onDuplicateKeyUpdate({ set: { reason } });
  }

  /** التقييمات: newest first, with each one's reports; `reported` keeps only the reported ones (S4). */
  async adminRatings(filter: { reported?: boolean; id?: number } = {}): Promise<AdminRating[]> {
    const rows = await this.db
      .select({ rating: ratings, store: { id: stores.id, name: stores.name }, customer: { id: users.id, firstName: users.firstName, lastName: users.lastName, phone: users.phone } })
      .from(ratings)
      .innerJoin(stores, eq(stores.id, ratings.storeId))
      .innerJoin(users, eq(users.id, ratings.customerId))
      .where(
        and(
          filter.id === undefined ? undefined : eq(ratings.id, filter.id),
          filter.reported ? sql`exists (select 1 from ${reviewReports} where ${reviewReports.ratingId} = ${ratings.id})` : undefined,
        ),
      )
      .orderBy(desc(ratings.id))
      .limit(300);
    const ids = rows.map((r) => r.rating.id);
    const reports = new Map<number, ReviewReportReason[]>();
    if (ids.length) {
      const found = await this.db
        .select({ ratingId: reviewReports.ratingId, reason: reviewReports.reason })
        .from(reviewReports)
        .where(inArray(reviewReports.ratingId, ids))
        .orderBy(desc(reviewReports.createdAt), desc(reviewReports.id));
      for (const r of found) reports.set(r.ratingId, [...(reports.get(r.ratingId) ?? []), r.reason]);
    }
    return rows.map(({ rating, store, customer }) => {
      const reasons = reports.get(rating.id) ?? [];
      return {
        id: rating.id,
        stars: rating.stars,
        tags: rating.tags,
        text: rating.text,
        customer: { id: customer.id, name: nameOf(customer), phone: customer.phone },
        order: { id: rating.orderId, code: codeOf(rating.orderId) },
        store,
        createdAt: rating.createdAt.toISOString(),
        hidden: rating.hiddenAt !== null,
        reports: { count: reasons.length, reasons },
        reply: rating.reply,
      };
    });
  }

  /** Hides a review from the store page, or shows it again (S4). */
  async setHidden(id: number, hidden: boolean): Promise<AdminRating> {
    const [row] = await this.db.select({ id: ratings.id }).from(ratings).where(eq(ratings.id, id));
    if (!row) throw new ApiException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'No rating has this id');
    await this.db
      .update(ratings)
      .set({ hiddenAt: hidden ? new Date() : null })
      .where(eq(ratings.id, id));
    const [rating] = await this.adminRatings({ id });
    return rating!;
  }

  /**
   * "رد وصّل": the admin's public reply under a review; a new one replaces the old, null removes it.
   * Only the admin replies; the store owner only reads [Owner, 2026-12-03].
   */
  async setReply(id: number, text: string | null): Promise<AdminRating> {
    const reply = text === null ? null : text.trim();
    if (reply !== null) refuseInsults(reply);
    const [row] = await this.db.select({ id: ratings.id }).from(ratings).where(eq(ratings.id, id));
    if (!row) throw new ApiException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'No rating has this id');
    await this.db
      .update(ratings)
      .set({ reply, repliedAt: reply === null ? null : new Date() })
      .where(eq(ratings.id, id));
    const [rating] = await this.adminRatings({ id });
    // The words this call saved, not another admin's saved meanwhile (the audit logs them).
    return { ...rating!, reply };
  }

  /** Replaces the whole list, in the order given. */
  async setPhones(phones: SupportPhone[]): Promise<SupportPhone[]> {
    const saved = phones.map(({ label, phone }) => ({ label, phone }));
    await this.db.transaction(async (tx) => {
      await tx.delete(supportPhones);
      if (saved.length) await tx.insert(supportPhones).values(saved.map((p, i) => ({ ...p, sortOrder: i })));
    });
    // What this call saved, not a later read another admin's save may have replaced (the audit uses it).
    return saved;
  }

  private async ticketRows(where: ReturnType<typeof and>): Promise<AdminTicket[]> {
    const rows = await this.db
      .select({
        ticket: tickets,
        customer: { id: users.id, firstName: users.firstName, lastName: users.lastName, phone: users.phone, role: users.role },
        handler: { id: handlers.id, firstName: handlers.firstName, lastName: handlers.lastName },
        storeName: stores.name,
      })
      .from(tickets)
      .innerJoin(users, eq(users.id, tickets.customerId))
      .leftJoin(handlers, eq(handlers.id, tickets.takenById))
      .leftJoin(orders, eq(orders.id, tickets.orderId))
      .leftJoin(stores, eq(stores.id, orders.storeId))
      .where(where)
      .orderBy(desc(tickets.id))
      .limit(300);
    return rows.map(({ ticket, customer, handler, storeName }) => toAdminTicket(ticket, customer, storeName, handler));
  }
}

/** A review as the store page and آراء العملاء show it: the customer's first name only, and the admin's reply. */
function toStoreReview(rating: typeof ratings.$inferSelect, name: string): StoreReview {
  return { id: rating.id, name, stars: rating.stars, text: rating.text, createdAt: rating.createdAt.toISOString(), reply: rating.reply };
}

type Handler = { id: number | null; firstName: string | null; lastName: string | null } | null;

function toAdminTicket(t: TicketRow, customer: { id: number; firstName: string; lastName: string; phone: string; role: Role }, storeName: string | null, handler: Handler): AdminTicket {
  return {
    id: t.id,
    type: t.type,
    status: t.status,
    text: t.text,
    customer: { id: customer.id, name: nameOf(customer), phone: customer.phone, role: customer.role === 'driver' ? 'driver' : 'customer' },
    order: t.orderId !== null ? { id: t.orderId, code: codeOf(t.orderId), store: storeName ?? '' } : null,
    items: t.items,
    // S8 a: signed links for the admin, never the stored paths.
    photos: signedFiles(t.photos),
    createdAt: t.createdAt.toISOString(),
    doneAt: t.doneAt?.toISOString() ?? null,
    takenAt: t.takenAt?.toISOString() ?? null,
    handler: handler?.id ? { id: handler.id, name: nameOf({ firstName: handler.firstName ?? '', lastName: handler.lastName ?? '' }) } : null,
  };
}
