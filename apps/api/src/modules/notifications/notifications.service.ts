import { BadRequestException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import { audienceLabel, type CampaignAudience, campaignPath, type CampaignPreview, cairoDayRange, type AppNotification, type Campaign, type CampaignInput, type Locale, type Notice, type NotificationsPage, NEW_ORDER_SOUND, PUSH_CHANNELS, type PushChannel } from '@tawsela/shared';
import { and, count, desc, eq, exists, gt, gte, inArray, isNull, lt, notExists, or, sql, sum, type SQL } from 'drizzle-orm';
import { ApiException } from '../../common/api-exception.js';
import { type Db, InjectDb } from '../../core/db/db.module.js';
import { ExpoPush, type PushMessage } from '../../core/push/expo-push.js';
import { addresses, zones } from '../addresses/addresses.schema.js';
import { nameOf } from '../audit/audit.service.js';
import { drivers, shifts } from '../drivers/drivers.schema.js';
import { products, stores } from '../catalog/catalog.schema.js';
import { orders } from '../orders/orders.schema.js';
import { users } from '../users/users.schema.js';
import { campaigns, notifications, pushTokens } from './notifications.schema.js';

/** Rows per insert when a campaign fills every customer's الإشعارات. */
const INSERT_CHUNK = 1000;

/** What to tell each account, in its language (D13: or its own text); null tells that one nothing. */
export type NoticeFor = (locale: Locale, userId: number) => Notice | null;

interface Send {
  /** Where tapping it goes in the app. */
  path: string | null;
  /** Kept in الإشعارات too (new offers are pushed only). */
  keep: boolean;
  /** A store's new order: its own tone and long vibration ("orders" channel), sent high priority. */
  ring?: boolean;
}

/**
 * الإشعارات and push (contract §8.14, §9, §10, §11). Every notice is sent after the change it tells
 * of is saved, and never fails the request that caused it: a push that cannot go is logged.
 * Disabled and deleted accounts get nothing; "تفعيل الإشعار" off stops the push, not the list.
 */
@Injectable()
export class NotificationsService {
  private readonly log = new Logger(NotificationsService.name);

  constructor(
    @InjectDb() private readonly db: Db,
    private readonly expo: ExpoPush,
  ) {}

  /** Fire and forget: the caller has already answered its own request. */
  tell(userIds: number[], build: NoticeFor, send: Send): void {
    void this.deliver(userIds, build, send).catch((err: unknown) => this.log.warn(`Notice not sent: ${String(err)}`));
  }

  /** Every partner account of a store. */
  async storePartners(storeId: number): Promise<number[]> {
    const rows = await this.db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.role, 'partner'), eq(users.storeId, storeId)));
    return rows.map((r) => r.id);
  }

  /** The delivery men who may take an offer now: a shift running and not blocked. */
  async workingDrivers(): Promise<number[]> {
    const now = new Date();
    const rows = await this.db
      .selectDistinct({ id: shifts.driverId })
      .from(shifts)
      .innerJoin(drivers, eq(drivers.userId, shifts.driverId))
      .where(and(isNull(shifts.endedAt), gt(shifts.endsAt, now), or(isNull(drivers.blockedUntil), lt(drivers.blockedUntil, now))));
    return rows.map((r) => r.id);
  }

  async registerToken(userId: number, token: string, named: PushChannel[] = []): Promise<void> {
    // "default" always: every build made it. The phone says again on each launch, so an update counts.
    const channels = PUSH_CHANNELS.filter((c) => c === 'default' || named.includes(c)).join(',');
    await this.db
      .insert(pushTokens)
      .values({ userId, token, channels })
      .onDuplicateKeyUpdate({ set: { userId, channels, updatedAt: sql`CURRENT_TIMESTAMP` } });
  }

  async removeToken(userId: number, token: string): Promise<void> {
    await this.db.delete(pushTokens).where(and(eq(pushTokens.token, token), eq(pushTokens.userId, userId)));
  }

  async list(userId: number, limit: number, before?: number): Promise<NotificationsPage> {
    const rows = await this.db
      .select()
      .from(notifications)
      .where(and(eq(notifications.userId, userId), before ? lt(notifications.id, before) : undefined))
      .orderBy(desc(notifications.id))
      .limit(limit);
    const [{ unread }] = (await this.db
      .select({ unread: sql<number>`COUNT(*)` })
      .from(notifications)
      .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)))) as [{ unread: number }];
    return {
      items: rows.map(
        (r): AppNotification => ({
          id: r.id,
          kind: r.kind,
          title: r.title,
          body: r.body,
          path: r.path,
          read: r.readAt !== null,
          createdAt: r.createdAt.toISOString(),
        }),
      ),
      unread: Number(unread),
    };
  }

  async markAllRead(userId: number): Promise<void> {
    await this.db
      .update(notifications)
      .set({ readAt: new Date() })
      .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)));
  }

  /**
   * الإشعارات التفاعلية: sent now to an audience (D1: everyone, a zone, picked customers, those who
   * ordered from a store, the inactive, the top customers), only those who turned on "العروض
   * والخصومات" (S8 c, Apple 4.5.4: marketing pushes need the customer's yes). A tap opens the store
   * or its product when one is chosen.
   */
  async sendCampaign(adminId: number, input: CampaignInput): Promise<Campaign> {
    const audience: CampaignAudience = input.audience ?? (input.zoneId != null ? { kind: 'zone', zoneId: input.zoneId } : { kind: 'all' });
    const opens = await this.opens(input.storeId ?? null, input.productId ?? null);
    const ids = await this.audienceIds(audience);
    const path = opens?.path ?? null;
    // The campaign and every customer's الإشعارات entry are saved together before the answer, so
    // "تم الإرسال" never stands for a campaign half kept; only the pushes go after.
    const createdId = await this.db.transaction(async (tx) => {
      const [created] = await tx
        .insert(campaigns)
        .values({
          title: input.title,
          body: input.body,
          zoneId: audience.kind === 'zone' ? audience.zoneId : null,
          audience,
          storeId: opens?.store.id ?? null,
          productId: opens?.product?.id ?? null,
          recipients: ids.length,
          sentById: adminId,
        })
        .$returningId();
      for (let i = 0; i < ids.length; i += INSERT_CHUNK) {
        await tx
          .insert(notifications)
          .values(ids.slice(i, i + INSERT_CHUNK).map((userId) => ({ userId, kind: 'campaign' as const, title: input.title, body: input.body, path })));
      }
      return created!.id;
    });
    this.tell(ids, () => ({ kind: 'campaign', title: input.title, body: input.body }), { path, keep: false });
    const [sent] = await this.campaignRows(eq(campaigns.id, createdId));
    return sent!;
  }

  /** D1: how many an audience reaches now. */
  async previewCampaign(audience: CampaignAudience): Promise<CampaignPreview> {
    return { recipients: (await this.audienceIds(audience)).length };
  }

  /**
   * D1: the page a tap opens, checked: a product needs its store (400) and must be of it (422
   * CAMPAIGN_PRODUCT); an unknown store is 404. Null when nothing is chosen.
   */
  async opens(storeId: number | null, productId: number | null): Promise<{ path: string; store: { id: number; name: string }; product: { id: number; name: string } | null } | null> {
    if (storeId === null) {
      if (productId !== null) throw new BadRequestException('A product opens inside its store: send storeId too');
      return null;
    }
    const [store] = await this.db.select({ id: stores.id, name: stores.name }).from(stores).where(eq(stores.id, storeId));
    if (!store) throw new ApiException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'No store has this id');
    let product: { id: number; name: string } | null = null;
    if (productId !== null) {
      const [row] = await this.db.select({ id: products.id, name: products.name, storeId: products.storeId }).from(products).where(eq(products.id, productId));
      if (!row || row.storeId !== storeId) throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, 'CAMPAIGN_PRODUCT', 'The product is not of this store');
      product = { id: row.id, name: row.name };
    }
    return { path: campaignPath(storeId, productId)!, store, product };
  }

  /** The customers an audience reaches: live, with "العروض والخصومات" on. */
  private async audienceIds(a: CampaignAudience): Promise<number[]> {
    const reachable = and(eq(users.role, 'customer'), isNull(users.deletedAt), isNull(users.disabledAt), eq(users.offersOptIn, true));
    const delivered = (extra?: SQL) =>
      exists(
        this.db
          .select({ one: sql`1` })
          .from(orders)
          .where(and(eq(orders.customerId, users.id), eq(orders.status, 'delivered'), extra)),
      );
    if (a.kind === 'top') {
      const { from, to } = cairoDayRange(a.from, a.to);
      const metric = a.by === 'orders' ? count(orders.id) : sum(orders.total);
      const rows = await this.db
        .select({ id: users.id, metric })
        .from(orders)
        .innerJoin(users, eq(users.id, orders.customerId))
        .where(and(reachable, eq(orders.status, 'delivered'), gte(orders.createdAt, from), lt(orders.createdAt, to)))
        .groupBy(users.id)
        .orderBy(desc(metric), users.id)
        .limit(a.limit);
      return rows.map((r) => r.id);
    }
    let only: SQL | undefined;
    if (a.kind === 'zone') {
      const [zone] = await this.db.select({ id: zones.id }).from(zones).where(eq(zones.id, a.zoneId));
      if (!zone) throw new ApiException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'No zone has this id');
      only = exists(
        this.db
          .select({ one: sql`1` })
          .from(addresses)
          .where(and(eq(addresses.userId, users.id), eq(addresses.zoneId, zone.id))),
      );
    } else if (a.kind === 'picked') {
      only = inArray(users.id, a.userIds);
    } else if (a.kind === 'ordered_from_store') {
      const [store] = await this.db.select({ id: stores.id }).from(stores).where(eq(stores.id, a.storeId));
      if (!store) throw new ApiException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'No store has this id');
      only = delivered(eq(orders.storeId, store.id));
    } else if (a.kind === 'inactive') {
      const since = new Date(Date.now() - a.days * 86_400_000);
      only = and(
        delivered(),
        notExists(
          this.db
            .select({ one: sql`1` })
            .from(orders)
            .where(and(eq(orders.customerId, users.id), gte(orders.createdAt, since))),
        ),
      );
    }
    const rows = await this.db.select({ id: users.id }).from(users).where(and(reachable, only));
    return rows.map((r) => r.id);
  }

  campaigns(): Promise<Campaign[]> {
    return this.campaignRows(undefined);
  }

  private async campaignRows(where: ReturnType<typeof eq> | undefined): Promise<Campaign[]> {
    const rows = await this.db
      .select({ campaign: campaigns, zone: { id: zones.id, name: zones.name }, admin: { firstName: users.firstName, lastName: users.lastName } })
      .from(campaigns)
      .innerJoin(users, eq(users.id, campaigns.sentById))
      .leftJoin(zones, eq(zones.id, campaigns.zoneId))
      .where(where)
      .orderBy(desc(campaigns.id))
      .limit(100);
    // The names of the stores and products the list mentions, in one query each.
    const storeIds = [
      ...new Set(rows.flatMap(({ campaign: c }) => [...(c.storeId !== null ? [c.storeId] : []), ...(c.audience?.kind === 'ordered_from_store' ? [c.audience.storeId] : [])])),
    ];
    const productIds = [...new Set(rows.flatMap(({ campaign: c }) => (c.productId !== null ? [c.productId] : [])))];
    const storeNames = new Map(
      storeIds.length ? (await this.db.select({ id: stores.id, name: stores.name }).from(stores).where(inArray(stores.id, storeIds))).map((r) => [r.id, r.name]) : [],
    );
    const productNames = new Map(
      productIds.length ? (await this.db.select({ id: products.id, name: products.name }).from(products).where(inArray(products.id, productIds))).map((r) => [r.id, r.name]) : [],
    );
    return rows.map(({ campaign: c, zone, admin }) => {
      const audience: CampaignAudience = c.audience ?? (c.zoneId !== null ? { kind: 'zone', zoneId: c.zoneId } : { kind: 'all' });
      return {
        id: c.id,
        title: c.title,
        body: c.body,
        zone: c.zoneId !== null && zone ? { id: zone.id, name: zone.name } : null,
        audience: audienceLabel(audience, { zone: zone?.name, store: audience.kind === 'ordered_from_store' ? storeNames.get(audience.storeId) : undefined }),
        opens:
          c.storeId !== null
            ? {
                store: { id: c.storeId, name: storeNames.get(c.storeId) ?? '' },
                product: c.productId !== null ? { id: c.productId, name: productNames.get(c.productId) ?? '' } : null,
              }
            : null,
        recipients: c.recipients,
        sentBy: nameOf(admin),
        createdAt: c.createdAt.toISOString(),
      };
    });
  }

  private async deliver(userIds: number[], build: NoticeFor, send: Send): Promise<void> {
    if (!userIds.length) return;
    const people = await this.db
      .select({ id: users.id, locale: users.locale, enabled: users.notificationsEnabled, sound: users.notificationSound })
      .from(users)
      .where(and(inArray(users.id, [...new Set(userIds)]), isNull(users.deletedAt), isNull(users.disabledAt)));
    const told = people.flatMap((p) => {
      const n = build(p.locale, p.id);
      return n ? [{ ...p, notice: n }] : [];
    });
    if (!told.length) return;
    if (send.keep) {
      await this.db
        .insert(notifications)
        .values(told.map((p) => ({ userId: p.id, kind: p.notice.kind, title: p.notice.title, body: p.notice.body, path: send.path })));
    }
    const pushed = told.filter((p) => p.enabled);
    if (!pushed.length) return;
    const tokens = await this.db
      .select({ userId: pushTokens.userId, token: pushTokens.token, channels: pushTokens.channels })
      .from(pushTokens)
      .where(
        inArray(
          pushTokens.userId,
          pushed.map((p) => p.id),
        ),
      );
    const byUser = new Map(pushed.map((p) => [p.id, p]));
    const messages: PushMessage[] = tokens.map((t) => {
      const { notice: n, sound } = byUser.get(t.userId)!;
      // "صوت الإشعار" off (L5 #20): no sound on iOS, and Android's channel without one when the phone
      // made it; a phone that never did gets "default", which rings but still shows.
      const has = t.channels.split(',');
      const message: PushMessage = { to: t.token, title: n.title, body: n.body, data: { path: send.path }, sound: sound ? 'default' : null, channelId: !sound && has.includes('silent') ? 'silent' : 'default' };
      if (!send.ring) return message;
      // A new order rings with its tone, on a phone that made the "orders" channel; an older build
      // keeps its usual sound. Its sound switch still wins.
      const ring = sound && has.includes('orders');
      return { ...message, data: { ...message.data, ring: true as const }, ...(ring ? { sound: NEW_ORDER_SOUND, channelId: 'orders' as const } : {}), priority: 'high' as const };
    });
    const tickets = await this.expo.send(messages);
    const gone = messages.filter((_, i) => tickets[i]?.details?.error === 'DeviceNotRegistered').map((m) => m.to);
    if (gone.length) await this.db.delete(pushTokens).where(inArray(pushTokens.token, gone));
  }
}
