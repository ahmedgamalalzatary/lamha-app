import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import {
  ADMIN_ALERT_EVENT,
  ADMIN_ALERT_KEYS,
  ADMIN_ALERT_PAGE,
  type AdminAlert,
  type AdminAlertKind,
  type AdminAlertPage,
  type AdminAlertPush,
  alertKindsFor,
  type AlertSettings,
  type ChatParty,
  type TicketType,
} from '@tawsela/shared';
import { and, count, desc, eq, inArray, isNull, lt, sql } from 'drizzle-orm';
import { ApiException } from '../../common/api-exception.js';
import type { AuthUser } from '../../common/decorators/current-user.decorator.js';
import { type Db, InjectDb } from '../../core/db/db.module.js';
import { stores } from '../catalog/catalog.schema.js';
import { OrdersGateway } from '../orders/orders.gateway.js';
import { orders } from '../orders/orders.schema.js';
import { UsersRepository } from '../users/users.repository.js';
import { adminAlertReads, type AdminAlertRow, adminAlerts, alertSettings } from './alerts.schema.js';

const ROW = 1;
const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);
const codeOf = (id: number) => String(100000 + id);
const orderLink = (id: number) => `/orders?id=${id}`;

export interface AlertInput {
  title: string;
  body?: string;
  link?: string | null;
  subjectId?: number | null;
}

/** How an order stopped, for its bell line. */
export type OrderStop = 'cancelled' | 'rejected' | 'expired';

const toAlert = (row: AdminAlertRow, read: boolean): AdminAlert => ({
  id: row.id,
  kind: row.kind,
  title: row.title,
  body: row.body,
  link: row.link,
  read,
  at: row.createdAt.toISOString(),
});

/**
 * The admin bell (A2, items 6 and 6.1). `raise` saves the alert and pushes it live to the admins
 * whose keys can see its kind; the dashboard rings once per push. Each admin has their own read marks.
 * Raising never fails the action that caused it: callers use `tell`, which only logs a failure.
 */
@Injectable()
export class AdminAlertsService {
  private readonly log = new Logger(AdminAlertsService.name);

  constructor(
    @InjectDb() private readonly db: Db,
    private readonly live: OrdersGateway,
    private readonly accounts: UsersRepository,
  ) {}

  /** `readBy`: the admin whose own action this is; it is read for them and does not ring. */
  async raise(kind: AdminAlertKind, input: AlertInput, readBy: number | null = null): Promise<void> {
    const [res] = await this.db.insert(adminAlerts).values({
      kind,
      title: clip(input.title.trim(), 160),
      body: clip((input.body ?? '').trim(), 300),
      link: input.link ?? null,
      subjectId: input.subjectId ?? null,
    });
    const id = res.insertId;
    if (readBy !== null) await this.db.insert(adminAlertReads).ignore().values({ userId: readBy, alertId: id });
    const [row] = await this.db.select().from(adminAlerts).where(eq(adminAlerts.id, id));
    const push: AdminAlertPush = { alert: toAlert(row!, false), readBy };
    this.live.toAdmins(ADMIN_ALERT_KEYS[kind], ADMIN_ALERT_EVENT, push);
  }

  tell(kind: AdminAlertKind, input: AlertInput | Promise<AlertInput | null>, readBy: number | null = null): void {
    void Promise.resolve(input)
      .then((ready) => (ready ? this.raise(kind, ready, readBy) : undefined))
      .catch((err: unknown) => this.log.warn(`Admin alert (${kind}) not raised: ${String(err)}`));
  }

  // The events (§4.2 of the batch plan): every caller goes through one of these.

  orderPlaced(orderId: number): void {
    this.tell(
      'order_new',
      this.orderBits(orderId).then((o) => o && { title: `طلب جديد #${codeOf(orderId)}`, body: `${o.store} · ${o.total} ج.م`, link: orderLink(orderId), subjectId: orderId }),
    );
  }

  orderStopped(orderId: number, how: OrderStop, why: string | null, readBy: number | null = null): void {
    const title = {
      cancelled: `تم إلغاء الطلب #${codeOf(orderId)}`,
      rejected: `رفض المورد الطلب #${codeOf(orderId)}`,
      expired: `انتهت مهلة موافقة العميل على سعر الطلب #${codeOf(orderId)}`,
    }[how];
    this.tell(
      'order_problem',
      this.orderBits(orderId).then((o) => o && { title, body: why ? `${o.store} · ${why}` : o.store, link: orderLink(orderId), subjectId: orderId }),
      readBy,
    );
  }

  storeLate(orderId: number, store: string, minutes: number): Promise<void> {
    return this.raise('order_problem', {
      title: `المورد لم يقبل الطلب #${codeOf(orderId)}`,
      body: `${store} · قيد المراجعة منذ ${minutes} د أو أكثر`,
      link: orderLink(orderId),
      subjectId: orderId,
    });
  }

  noDriver(orderId: number, store: string, minutes: number): Promise<void> {
    return this.raise('order_problem', {
      title: `لا يوجد مندوب للطلب #${codeOf(orderId)}`,
      body: `${store} · بدون مندوب منذ ${minutes} د أو أكثر`,
      link: orderLink(orderId),
      subjectId: orderId,
    });
  }

  /** B1: a driver's message is its own kind, seen only with the drivers' chat key. */
  chatMessage(chatId: number, from: string, preview: string, party: ChatParty = 'customer'): void {
    const driver = party === 'driver';
    this.tell(driver ? 'driver_chat_message' : 'chat_message', {
      title: driver ? `رسالة جديدة من المندوب ${from}`.trim() : `رسالة جديدة من ${from || 'عميل'}`,
      body: preview,
      link: `/customers/chats?chat=${chatId}`,
      subjectId: chatId,
    });
  }

  ticketCreated(ticketId: number, type: TicketType, from: string, text: string): void {
    const what = type === 'complaint' ? 'شكوى جديدة' : 'اقتراح جديد';
    this.tell('ticket_new', { title: from ? `${what} من ${from}` : what, body: text, link: '/customers/complaints', subjectId: ticketId });
  }

  // The dashboard's side.

  async page(me: AuthUser, before?: number): Promise<AdminAlertPage> {
    const kinds = await this.kindsOf(me);
    if (!kinds.length) return { alerts: [], unread: 0, next: null };
    const rows = await this.db
      .select({ alert: adminAlerts, readBy: adminAlertReads.userId })
      .from(adminAlerts)
      .leftJoin(adminAlertReads, and(eq(adminAlertReads.alertId, adminAlerts.id), eq(adminAlertReads.userId, me.id)))
      .where(and(inArray(adminAlerts.kind, kinds), before ? lt(adminAlerts.id, before) : undefined))
      .orderBy(desc(adminAlerts.id))
      .limit(ADMIN_ALERT_PAGE + 1);
    const [unread] = await this.db
      .select({ n: count() })
      .from(adminAlerts)
      .leftJoin(adminAlertReads, and(eq(adminAlertReads.alertId, adminAlerts.id), eq(adminAlertReads.userId, me.id)))
      .where(and(inArray(adminAlerts.kind, kinds), isNull(adminAlertReads.userId)));
    const shown = rows.slice(0, ADMIN_ALERT_PAGE);
    return {
      alerts: shown.map((r) => toAlert(r.alert, r.readBy !== null)),
      unread: unread?.n ?? 0,
      next: rows.length > ADMIN_ALERT_PAGE ? shown[shown.length - 1]!.alert.id : null,
    };
  }

  async read(me: AuthUser, id: number): Promise<void> {
    const kinds = await this.kindsOf(me);
    const [found] = kinds.length ? await this.db.select({ id: adminAlerts.id }).from(adminAlerts).where(and(eq(adminAlerts.id, id), inArray(adminAlerts.kind, kinds))) : [];
    if (!found) throw new ApiException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'No alert has this id');
    await this.db.insert(adminAlertReads).ignore().values({ userId: me.id, alertId: id });
  }

  async readAll(me: AuthUser): Promise<void> {
    const kinds = await this.kindsOf(me);
    if (!kinds.length) return;
    await this.db.execute(
      sql`insert ignore into ${adminAlertReads} (user_id, alert_id) select ${me.id}, ${adminAlerts.id} from ${adminAlerts} where ${inArray(adminAlerts.kind, kinds)}`,
    );
  }

  /** الإعدادات › التنبيهات: the one row the migration made (made again if missing). */
  async settings(): Promise<AlertSettings> {
    const [row] = await this.db.select().from(alertSettings).where(eq(alertSettings.id, ROW));
    if (row) return { storeAcceptMinutes: row.storeAcceptMinutes, driverWaitMinutes: row.driverWaitMinutes };
    await this.db.insert(alertSettings).ignore().values({ id: ROW });
    return this.settings();
  }

  async updateSettings(change: Partial<AlertSettings>): Promise<AlertSettings> {
    await this.settings();
    if (Object.keys(change).length) await this.db.update(alertSettings).set(change).where(eq(alertSettings.id, ROW));
    return this.settings();
  }

  private async kindsOf(me: AuthUser): Promise<AdminAlertKind[]> {
    return alertKindsFor({ owner: !!me.owner, keys: me.owner ? [] : await this.accounts.permissionsOf(me.id) });
  }

  private async orderBits(orderId: number): Promise<{ store: string; total: number } | null> {
    const [row] = await this.db.select({ store: stores.name, total: orders.total }).from(orders).innerJoin(stores, eq(stores.id, orders.storeId)).where(eq(orders.id, orderId));
    return row ?? null;
  }
}
