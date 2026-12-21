import { notifications, pushTokens, users, type Db } from '@tawsela/db';
import { NEW_ORDER_RING, NEW_ORDER_SOUND, RING_AGAIN_SECONDS, type Locale, type Notice } from '@tawsela/shared';
import { and, inArray, isNull } from 'drizzle-orm';
import type { PushLog, PushMessage, PushTicket } from './expo-push.js';

/** Accounts per read, insert and send call: no query ever carries 31k ids as one list (load test v5). */
const CHUNK = 1000;

/** What to tell each account, in its language (D13: or its own text); null tells that one nothing. */
export type NoticeFor = (locale: Locale, userId: number) => Notice | null;

export interface Send {
  /** Where tapping it goes in the app. */
  path: string | null;
  /** Kept in الإشعارات too (new offers are pushed only). */
  keep: boolean;
  /**
   * A store's new order: its own tone and long vibration ("ringing" or "orders" channel), sent high
   * priority. "again" is the repeat while it waits: only to accounts with their sound on, and gone if
   * the phone does not get it before the next one.
   */
  ring?: boolean | 'again';
}

/** What the deliverer needs from Expo; ExpoPush, or a test's fake. */
export interface PushSender {
  send(messages: PushMessage[]): Promise<PushTicket[]>;
}

/**
 * الإشعارات and push for a list of accounts (contract §8.14, §9, §10, §11). Disabled and deleted
 * accounts get nothing; "تفعيل الإشعار" off stops the push, not the list; "صوت الإشعار" off sends
 * silently. Every read and insert is chunked, and `push.send` gets one chunk of people at a time.
 */
export class Deliverer {
  constructor(
    private readonly db: Db,
    private readonly push: PushSender,
    private readonly log: PushLog = console,
  ) {}

  async deliver(userIds: number[], build: NoticeFor, send: Send): Promise<void> {
    const ids = [...new Set(userIds)];
    for (let i = 0; i < ids.length; i += CHUNK) {
      await this.deliverChunk(ids.slice(i, i + CHUNK), build, send);
    }
  }

  private async deliverChunk(ids: number[], build: NoticeFor, send: Send): Promise<void> {
    if (!ids.length) return;
    const people = await this.db
      .select({ id: users.id, locale: users.locale, enabled: users.notificationsEnabled, sound: users.notificationSound })
      .from(users)
      .where(and(inArray(users.id, ids), isNull(users.deletedAt), isNull(users.disabledAt)));
    const told = people.flatMap((p) => {
      const n = build(p.locale, p.id);
      return n ? [{ ...p, notice: n }] : [];
    });
    if (!told.length) return;
    if (send.keep) {
      for (let i = 0; i < told.length; i += CHUNK) {
        await this.db
          .insert(notifications)
          .values(told.slice(i, i + CHUNK).map((p) => ({ userId: p.id, kind: p.notice.kind, title: p.notice.title, body: p.notice.body, path: send.path })));
      }
    }
    const pushed = told.filter((p) => p.enabled && (send.ring !== 'again' || p.sound));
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
    if (!tokens.length) return;
    const byUser = new Map(pushed.map((p) => [p.id, p]));
    const messages: PushMessage[] = tokens.map((t) => {
      const { notice: n, sound } = byUser.get(t.userId)!;
      // "صوت الإشعار" off (L5 #20): no sound on iOS, and Android's channel without one when the phone
      // made it; a phone that never did gets "default", which rings but still shows.
      const has = t.channels.split(',');
      const message: PushMessage = { to: t.token, title: n.title, body: n.body, data: { path: send.path }, sound: sound ? 'default' : null, channelId: !sound && has.includes('silent') ? 'silent' : 'default' };
      if (!send.ring) return message;
      // A new order rings with its tone, the long one on a phone that made the "ringing" channel; an
      // older build keeps its usual sound. Its sound switch still wins.
      const tone: Partial<Pick<PushMessage, 'sound' | 'channelId'>> = !sound
        ? {}
        : has.includes('ringing')
          ? { sound: NEW_ORDER_RING, channelId: 'ringing' as const }
          : has.includes('orders')
            ? { sound: NEW_ORDER_SOUND, channelId: 'orders' as const }
            : {};
      return {
        ...message,
        data: { ...message.data, ring: true as const },
        ...tone,
        priority: 'high' as const,
        ...(send.path ? { tag: send.path } : {}),
        ...(send.ring === 'again' ? { ttl: RING_AGAIN_SECONDS } : {}),
      };
    });
    const tickets = await this.push.send(messages);
    const gone = messages.filter((_, i) => tickets[i]?.details?.error === 'DeviceNotRegistered').map((m) => m.to);
    if (gone.length) await this.db.delete(pushTokens).where(inArray(pushTokens.token, gone));
  }
}
