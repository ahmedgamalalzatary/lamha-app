import { type ExecutionContext, HttpException } from '@nestjs/common';
import { MySqlDialect, mysqlTable, timestamp } from 'drizzle-orm/mysql-core';
import { inPeriod, reportPeriod } from '../../../../src/modules/reports/report-period.js';
import { ReportScopeGuard } from '../../../../src/modules/reports/report-scope.guard.js';
import { keepVerifiedStore } from '../../../../src/common/guards/verified-store.js';

// 2026-11-30 13:00 in Cairo (UTC+2 in winter).
const NOW = new Date('2026-11-30T11:00:00Z');

const orders = mysqlTable('orders', { createdAt: timestamp('created_at') });

const codeOf = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    return e instanceof HttpException ? [(e.getResponse() as { code: string }).code, e.getStatus()] : e;
  }
  return null;
};

describe('reportPeriod (D0: the Cairo days of a report)', () => {
  it('opens on the last 30 days, ending today in Cairo, when no days are sent', () => {
    const p = reportPeriod({}, NOW);
    expect(p.days).toEqual({ from: '2026-11-01', to: '2026-11-30' });
    expect(p.from.toISOString()).toBe('2026-10-31T22:00:00.000Z');
    expect(p.to.toISOString()).toBe('2026-11-30T22:00:00.000Z');
  });

  it('takes the two days sent, from the first midnight to the one after the last', () => {
    const p = reportPeriod({ from: '2026-11-10', to: '2026-11-12' }, NOW);
    expect(p.days).toEqual({ from: '2026-11-10', to: '2026-11-12' });
    expect(p.from.toISOString()).toBe('2026-11-09T22:00:00.000Z');
    expect(p.to.toISOString()).toBe('2026-11-12T22:00:00.000Z');
  });

  it('uses the Cairo day, not the UTC one, for today', () => {
    // 23:30 UTC on the 29th is already the 30th in Cairo.
    expect(reportPeriod({ from: '2026-11-30', to: '2026-11-30' }, new Date('2026-11-29T23:30:00Z')).days.to).toBe('2026-11-30');
  });

  it.each([
    [{ from: '2026-11-10' }],
    [{ to: '2026-11-10' }],
    [{ from: '2026-11-31', to: '2026-12-01' }],
    [{ from: '2026-11-20', to: '2026-11-10' }],
    [{ from: '2026-11-20', to: '2026-12-01' }],
    [{ from: '2024-01-01', to: '2026-11-30' }],
  ])('refuses %o with REPORT_PERIOD', (query) => {
    expect(codeOf(() => reportPeriod(query, NOW))).toEqual(['REPORT_PERIOD', 400]);
  });

  it('gives the condition "at or after the start, before the end" for a column', () => {
    const p = reportPeriod({ from: '2026-11-10', to: '2026-11-10' }, NOW);
    const { sql, params } = new MySqlDialect().sqlToQuery(inPeriod(orders.createdAt, p));
    expect(sql).toBe('(`orders`.`created_at` >= ? and `orders`.`created_at` < ?)');
    expect(params).toHaveLength(2);
  });
});

type Req = { user?: { id: number; role: string }; query: Record<string, unknown>; reportStoreId?: number | null };

function ctx(req: Req): ExecutionContext {
  return { switchToHttp: () => ({ getRequest: () => req }) } as unknown as ExecutionContext;
}

function guard(account: { storeId: number | null } | undefined, stores: number[]) {
  const users = { findLiveById: vi.fn(async () => account) };
  const catalog = { findStore: vi.fn(async (id: number) => (stores.includes(id) ? { id } : undefined)) };
  return new ReportScopeGuard(users as never, catalog as never);
}

const fails = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    return e instanceof HttpException ? [(e.getResponse() as { code?: string }).code ?? null, e.getStatus()] : e;
  }
  return null;
};

describe('ReportScopeGuard (D0: the admin, or the partner\'s own store)', () => {
  it('lets the admin see every store', async () => {
    const req: Req = { user: { id: 1, role: 'admin' }, query: {} };
    await expect(guard(undefined, []).canActivate(ctx(req))).resolves.toBe(true);
    expect(req.reportStoreId).toBeNull();
  });

  it('lets the admin narrow it to one store', async () => {
    const req: Req = { user: { id: 1, role: 'admin' }, query: { storeId: '7' } };
    await expect(guard(undefined, [7]).canActivate(ctx(req))).resolves.toBe(true);
    expect(req.reportStoreId).toBe(7);
  });

  it('refuses the admin a store that is not there', async () => {
    expect(await fails(guard(undefined, []).canActivate(ctx({ user: { id: 1, role: 'admin' }, query: { storeId: '7' } })))).toEqual(['NOT_FOUND', 404]);
    expect(await fails(guard(undefined, []).canActivate(ctx({ user: { id: 1, role: 'admin' }, query: { storeId: 'x' } })))).toEqual(['NOT_FOUND', 404]);
  });

  it("keeps a partner to its own store, whatever store the request names", async () => {
    const req: Req = { user: { id: 5, role: 'partner' }, query: { storeId: '9' } };
    await expect(guard({ storeId: 3 }, [3, 9]).canActivate(ctx(req))).resolves.toBe(true);
    expect(req.reportStoreId).toBe(3);
  });

  it('takes the partner\'s store from the account the sign-in check just read, without reading it again (capacity review #2)', async () => {
    const req: Req = { user: { id: 5, role: 'partner' }, query: {} };
    keepVerifiedStore(req, 3);
    const g = guard({ storeId: 9 }, [3, 9]);
    await expect(g.canActivate(ctx(req))).resolves.toBe(true);
    expect(req.reportStoreId).toBe(3);
    const empty: Req = { user: { id: 5, role: 'partner' }, query: {} };
    keepVerifiedStore(empty, null);
    expect(await fails(guard({ storeId: 9 }, [9]).canActivate(ctx(empty)))).toEqual(['NO_STORE', 403]);
  });

  it('refuses a partner with no store', async () => {
    expect(await fails(guard({ storeId: null }, []).canActivate(ctx({ user: { id: 5, role: 'partner' }, query: {} })))).toEqual(['NO_STORE', 403]);
    expect(await fails(guard(undefined, []).canActivate(ctx({ user: { id: 5, role: 'partner' }, query: {} })))).toEqual(['NO_STORE', 403]);
  });

  it.each(['customer', 'driver'])('refuses a %s', async (role) => {
    expect(await fails(guard({ storeId: 3 }, [3]).canActivate(ctx({ user: { id: 5, role }, query: {} })))).toEqual([null, 403]);
  });
});
