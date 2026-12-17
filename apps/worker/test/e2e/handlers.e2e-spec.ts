import { createDb, jobChunks, jobs, notifications, pushTokens, users, utcPool, type Db } from '@tawsela/db';
import { MysqlJobStore } from '@tawsela/jobs';
import { ExpoPush, type PushMessage, type PushTicket } from '@tawsela/notify';
import { Test } from '@nestjs/testing';
import { eq, sql } from 'drizzle-orm';
import type { Pool } from 'mysql2/promise';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { WorkerModule } from '../../src/worker.module.js';
import { workerTestUrl } from '../test-db.js';
import type { TestingModule } from '@nestjs/testing';

class FakePush {
  calls: PushMessage[][] = [];
  gone = new Set<string>();
  async send(messages: PushMessage[]): Promise<PushTicket[]> {
    this.calls.push(messages);
    return messages.map((m) => (this.gone.has(m.to) ? { status: 'error', details: { error: 'DeviceNotRegistered' } } : { status: 'ok' }));
  }
}

let pool: Pool;
let db: Db;
let store: MysqlJobStore;
let app: TestingModule;
let fake: FakePush;

async function waitForJobDone(id: number, timeout = 10_000) {
  const end = Date.now() + timeout;
  for (;;) {
    const [row] = await db.select().from(jobs).where(eq(jobs.id, id));
    if (row?.status === 'done') return row;
    if (row?.status === 'failed') throw new Error(`Job ${id} failed: ${row.lastError}`);
    if (Date.now() > end) throw new Error(`Job ${id} stayed ${row?.status ?? 'missing'}`);
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

let phone = 0;
async function customer(opts: { disabled?: boolean; deleted?: boolean; token?: string } = {}): Promise<number> {
  const n = ++phone;
  const [row] = await db
    .insert(users)
    .values({
      role: 'customer',
      phone: `0110000${String(n).padStart(4, '0')}`,
      firstName: `Customer ${n}`,
      lastName: '',
      passwordHash: 'x',
      offersOptIn: true,
      disabledAt: opts.disabled ? new Date() : null,
      deletedAt: opts.deleted ? new Date() : null,
    })
    .$returningId();
  if (opts.token) await db.insert(pushTokens).values({ userId: row!.id, token: opts.token, channels: 'default' });
  return row!.id;
}

const campaignPayload = { campaignId: 1, title: 'عرض النهارده', body: 'خصم 20%', path: '/store/1' };

async function enqueueCampaign(items: number[], chunkSize?: number) {
  return db.transaction((tx) => store.enqueue(tx, { type: 'campaign', ref: { type: 'campaign', id: 1 }, payload: campaignPayload, items, chunkSize }));
}

beforeAll(async () => {
  pool = utcPool(workerTestUrl(), 4);
  db = createDb(pool);
  store = new MysqlJobStore(db);
});

afterAll(async () => {
  await pool.end();
});

beforeEach(async () => {
  fake = new FakePush();
  const moduleRef = await Test.createTestingModule({ imports: [WorkerModule] })
    .overrideProvider(ExpoPush)
    .useValue(fake)
    .compile();
  await moduleRef.init();
  app = moduleRef;
  await db.delete(jobs);
  await db.delete(users);
  fake.calls = [];
  fake.gone.clear();
});

afterEach(async () => {
  await app.close();
});

describe('campaign and outreach handlers', () => {
  it('campaign: keeps a row for live accounts only and pushes once per chunk; dead tokens are dropped', async () => {
    const live = await customer({ token: 'ExponentPushToken[live]' });
    const disabled = await customer({ disabled: true, token: 'ExponentPushToken[disabled]' });
    const deleted = await customer({ deleted: true, token: 'ExponentPushToken[deleted]' });
    const dead = await customer({ token: 'ExponentPushToken[dead]' });
    fake.gone.add('ExponentPushToken[dead]');

    const id = await enqueueCampaign([live, disabled, deleted, dead]);
    await waitForJobDone(id!);

    const rows = await db.select({ userId: notifications.userId, kind: notifications.kind, title: notifications.title, body: notifications.body, path: notifications.path }).from(notifications);
    expect(rows.map((r) => r.userId).sort((a, b) => a - b)).toEqual([live, dead].sort((a, b) => a - b));
    expect(rows.every((r) => r.kind === 'campaign' && r.title === campaignPayload.title && r.body === campaignPayload.body && r.path === campaignPayload.path)).toBe(true);

    expect(fake.calls.map((c) => c.length)).toEqual([2]);
    expect(fake.calls[0]!.map((m) => m.to).sort()).toEqual(['ExponentPushToken[dead]', 'ExponentPushToken[live]']);
    expect(fake.calls[0]![0]).toMatchObject({ title: campaignPayload.title, body: campaignPayload.body, data: { path: campaignPayload.path } });

    const tokens = await db.select({ token: pushTokens.token }).from(pushTokens);
    expect(tokens.map((t) => t.token)).not.toContain('ExponentPushToken[dead]');
    expect(tokens.map((t) => t.token)).toContain('ExponentPushToken[live]');
  });

  it('campaign: resumes after a stop without doubling the chunks already done', async () => {
    const all = [];
    for (let i = 0; i < 5; i++) all.push(await customer({ token: `ExponentPushToken[r${i}]` }));
    const id = (await enqueueCampaign(all, 2))!;

    // A worker did the first chunk, then stopped: its rows are kept and the chunk is marked done.
    await db
      .insert(notifications)
      .values(all.slice(0, 2).map((userId) => ({ userId, kind: 'campaign' as const, title: campaignPayload.title, body: campaignPayload.body, path: campaignPayload.path })));
    await db.update(jobChunks).set({ done: true, doneAt: new Date() }).where(sql`${jobChunks.jobId} = ${id} AND ${jobChunks.seq} = 0`);
    await db.update(jobs).set({ status: 'queued', doneChunks: 1, doneItems: 2, attempts: 0 }).where(eq(jobs.id, id));

    await waitForJobDone(id);

    const rows = await db.select({ userId: notifications.userId }).from(notifications);
    expect(rows).toHaveLength(5);
    expect(new Set(rows.map((r) => r.userId)).size).toBe(5);
    expect(fake.calls.flat()).toHaveLength(3);
  });

  it('outreach: keeps each customer\'s own text and pushes it', async () => {
    const mona = await customer({ token: 'ExponentPushToken[mona]' });
    const omar = await customer({ token: 'ExponentPushToken[omar]' });
    const id = await db.transaction((tx) =>
      store.enqueue(tx, {
        type: 'outreach',
        ref: { type: 'outreach_send', id: 1 },
        payload: { sendId: 1, path: '/coupons' },
        items: [
          { userId: mona, title: 'عرض يا منى', body: 'خصم يا منى' },
          { userId: omar, title: 'عرض يا عمر', body: 'خصم يا عمر' },
        ],
      }),
    );
    await waitForJobDone(id!);

    const rows = await db.select({ userId: notifications.userId, title: notifications.title, body: notifications.body, path: notifications.path }).from(notifications);
    expect(rows.sort((a, b) => a.userId - b.userId)).toEqual([
      { userId: mona, title: 'عرض يا منى', body: 'خصم يا منى', path: '/coupons' },
      { userId: omar, title: 'عرض يا عمر', body: 'خصم يا عمر', path: '/coupons' },
    ]);
    const pushed = new Map(fake.calls.flat().map((m) => [m.to, m]));
    expect(pushed.get('ExponentPushToken[mona]')).toMatchObject({ title: 'عرض يا منى', body: 'خصم يا منى' });
    expect(pushed.get('ExponentPushToken[omar]')).toMatchObject({ title: 'عرض يا عمر', body: 'خصم يا عمر' });
  });
});
