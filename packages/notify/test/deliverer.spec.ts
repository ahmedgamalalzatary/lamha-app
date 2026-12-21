import { createDb, notifications, pushTokens, utcPool, users, type Db } from '@tawsela/db';
import { eq } from 'drizzle-orm';
import type { Pool } from 'mysql2/promise';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Deliverer, type PushMessage, type PushTicket } from '../src/index.js';
import { notifyTestUrl } from './test-db.js';

class FakePush {
  calls: PushMessage[][] = [];
  gone = new Set<string>();
  async send(messages: PushMessage[]): Promise<PushTicket[]> {
    this.calls.push(messages);
    return messages.map((m) =>
      this.gone.has(m.to) ? { status: 'error', details: { error: 'DeviceNotRegistered' } } : { status: 'ok' },
    );
  }
}

let pool: Pool;
let db: Db;

beforeAll(() => {
  pool = utcPool(notifyTestUrl(), 2);
  db = createDb(pool);
});

afterAll(async () => {
  await pool.end();
});

beforeEach(async () => {
  await db.delete(users);
});

/** Accounts with a token each; phones and tokens are made unique by the offset. */
async function seed(count: number, opts: { from?: number; locale?: 'ar' | 'en'; enabled?: boolean; sound?: boolean; disabled?: boolean; deleted?: boolean; channels?: string } = {}): Promise<number[]> {
  const from = opts.from ?? 1;
  const rows = Array.from({ length: count }, (_, i) => {
    const n = from + i;
    return {
      role: 'customer' as const,
      phone: `010${String(n).padStart(8, '0')}`,
      firstName: `Customer ${n}`,
      lastName: '',
      passwordHash: 'x',
      locale: opts.locale ?? ('ar' as const),
      notificationsEnabled: opts.enabled ?? true,
      notificationSound: opts.sound ?? true,
      disabledAt: opts.disabled ? new Date() : null,
      deletedAt: opts.deleted ? new Date() : null,
    };
  });
  const ids: number[] = [];
  for (let i = 0; i < rows.length; i += 500) {
    const out = await db.insert(users).values(rows.slice(i, i + 500)).$returningId();
    ids.push(...out.map((r) => r.id));
  }
  const tokens = ids.map((id) => ({
    userId: id,
    token: `ExponentPushToken[${from}-${id}]`,
    channels: opts.channels ?? 'default',
  }));
  for (let i = 0; i < tokens.length; i += 500) {
    await db.insert(pushTokens).values(tokens.slice(i, i + 500));
  }
  return ids;
}

const notice = (title = 'عنوان', body = 'نص') => ({ kind: 'order_ready' as const, title, body });

describe('Deliverer', () => {
  it('notifies 2,500 people: keeps the rows and calls send once per 1,000 people', async () => {
    const ids = await seed(2500);
    const push = new FakePush();
    const deliverer = new Deliverer(db, push, { warn: () => undefined });
    await deliverer.deliver(ids, () => notice(), { path: '/orders/1', keep: true });

    const rows = await db.select({ userId: notifications.userId, title: notifications.title, path: notifications.path }).from(notifications);
    expect(rows).toHaveLength(2500);
    expect(new Set(rows.map((r) => r.userId)).size).toBe(2500);
    expect(rows.every((r) => r.title === 'عنوان' && r.path === '/orders/1')).toBe(true);
    expect(push.calls.map((c) => c.length)).toEqual([1000, 1000, 500]);
  });

  it('builds each account\'s notice in that account\'s language', async () => {
    const ar = await seed(1, { from: 1, locale: 'ar' });
    const en = await seed(1, { from: 2, locale: 'en' });
    const push = new FakePush();
    const deliverer = new Deliverer(db, push, { warn: () => undefined });
    await deliverer.deliver([...ar, ...en], (locale) => notice(locale === 'en' ? 'Ready' : 'جاهز'), { path: null, keep: true });

    const rows = await db.select({ userId: notifications.userId, title: notifications.title }).from(notifications);
    const titles = new Map(rows.map((r) => [r.userId, r.title]));
    expect(titles.get(ar[0]!)).toBe('جاهز');
    expect(titles.get(en[0]!)).toBe('Ready');
    expect(push.calls.flat().map((m) => m.title).sort()).toEqual(['Ready', 'جاهز']);
  });

  it('skips the account whose build returns null, and disabled or deleted accounts', async () => {
    const live = await seed(1, { from: 1 });
    const skip = await seed(1, { from: 2 });
    const disabled = await seed(1, { from: 3, disabled: true });
    const deleted = await seed(1, { from: 4, deleted: true });
    const push = new FakePush();
    const deliverer = new Deliverer(db, push, { warn: () => undefined });
    await deliverer.deliver([...live, ...skip, ...disabled, ...deleted, 999999], (locale, id) => (id === skip[0]! ? null : notice()), { path: null, keep: true });

    const rows = await db.select({ userId: notifications.userId }).from(notifications);
    expect(rows.map((r) => r.userId)).toEqual(live);
    expect(push.calls.flat().map((m) => m.to)).toEqual([`ExponentPushToken[1-${live[0]}]`]);
  });

  it('keeps no row when keep is false', async () => {
    const ids = await seed(1);
    const push = new FakePush();
    const deliverer = new Deliverer(db, push, { warn: () => undefined });
    await deliverer.deliver(ids, () => notice(), { path: null, keep: false });

    expect(await db.select().from(notifications)).toHaveLength(0);
    expect(push.calls).toHaveLength(1);
  });

  it('turns sound off to null, on the silent channel when the phone made it and default otherwise', async () => {
    const silentUser = await seed(1, { from: 1, sound: false, channels: 'default,silent' });
    const oldPhone = await seed(1, { from: 2, sound: false, channels: 'default' });
    const push = new FakePush();
    const deliverer = new Deliverer(db, push, { warn: () => undefined });
    await deliverer.deliver([...silentUser, ...oldPhone], () => notice(), { path: null, keep: false });

    const byToken = new Map(push.calls.flat().map((m) => [m.to, m]));
    expect(byToken.get(`ExponentPushToken[1-${silentUser[0]}]`)).toMatchObject({ sound: null, channelId: 'silent' });
    expect(byToken.get(`ExponentPushToken[2-${oldPhone[0]}]`)).toMatchObject({ sound: null, channelId: 'default' });
  });

  it('rings a store\'s new order on the orders channel, high priority', async () => {
    const withOrders = await seed(1, { from: 1, channels: 'default,orders' });
    const noOrders = await seed(1, { from: 2, channels: 'default' });
    const push = new FakePush();
    const deliverer = new Deliverer(db, push, { warn: () => undefined });
    await deliverer.deliver([...withOrders, ...noOrders], () => ({ kind: 'new_order', title: 'طلب جديد', body: 'طلب #1' }), { path: '/orders/1', keep: false, ring: true });

    const byToken = new Map(push.calls.flat().map((m) => [m.to, m]));
    expect(byToken.get(`ExponentPushToken[1-${withOrders[0]}]`)).toMatchObject({
      sound: 'new_order.wav',
      channelId: 'orders',
      priority: 'high',
      data: { path: '/orders/1', ring: true },
    });
    expect(byToken.get(`ExponentPushToken[2-${noOrders[0]}]`)).toMatchObject({
      sound: 'default',
      channelId: 'default',
      priority: 'high',
      data: { path: '/orders/1', ring: true },
    });
  });

  it('deletes the tokens Expo says DeviceNotRegistered for and keeps the rest', async () => {
    const [userId] = await seed(1, { from: 1 });
    await db.insert(pushTokens).values({ userId: userId!, token: 'ExponentPushToken[gone-1]', channels: 'default' });
    const push = new FakePush();
    push.gone.add('ExponentPushToken[gone-1]');
    const deliverer = new Deliverer(db, push, { warn: () => undefined });
    await deliverer.deliver([userId!], () => notice(), { path: null, keep: false });

    const left = await db.select({ token: pushTokens.token }).from(pushTokens).where(eq(pushTokens.userId, userId!));
    expect(left.map((r) => r.token)).toEqual([`ExponentPushToken[1-${userId}]`]);
  });

  it('rings with the long tone on a phone that made the "ringing" channel, and names the row so a repeat replaces it', async () => {
    const [id] = await seed(1, { channels: 'default,silent,orders,ringing' });
    const push = new FakePush();
    await new Deliverer(db, push, { warn: () => undefined }).deliver([id!], () => ({ kind: 'new_order', title: 'طلب جديد', body: 'طلب #1' }), { path: '/partner-order/1', keep: false, ring: true });

    expect(push.calls.flat()).toMatchObject([{ sound: 'new_order_ring.wav', channelId: 'ringing', priority: 'high', tag: '/partner-order/1' }]);
    expect(push.calls.flat()[0]).not.toHaveProperty('ttl');
  });

  it('a ring sent again is dropped by a phone that was offline, and skips an account with its sound off', async () => {
    const loud = await seed(1, { from: 1, channels: 'default,silent,orders,ringing' });
    const muted = await seed(1, { from: 2, sound: false, channels: 'default,silent,orders,ringing' });
    const push = new FakePush();
    await new Deliverer(db, push, { warn: () => undefined }).deliver([...loud, ...muted], () => ({ kind: 'new_order', title: 'طلب جديد', body: 'طلب #1' }), { path: '/partner-order/1', keep: false, ring: 'again' });

    expect(push.calls.flat()).toMatchObject([{ to: `ExponentPushToken[1-${loud[0]}]`, channelId: 'ringing', ttl: 30, tag: '/partner-order/1', data: { ring: true } }]);
  });
});
