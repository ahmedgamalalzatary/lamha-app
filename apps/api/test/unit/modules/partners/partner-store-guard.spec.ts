import { type ExecutionContext, HttpException } from '@nestjs/common';
import { keepVerifiedStore } from '../../../../src/common/guards/verified-store.js';
import { PartnerStoreGuard } from '../../../../src/modules/partners/guards/partner-store.guard.js';

type Req = { user?: { id: number; role: string }; store?: { id: number } };

const ctx = (req: Req) => ({ switchToHttp: () => ({ getRequest: () => req }) }) as unknown as ExecutionContext;

function guard(account: { storeId: number | null } | undefined, stores: number[]) {
  const users = { findLiveById: vi.fn(async () => account) };
  const catalog = { findStore: vi.fn(async (id: number) => (stores.includes(id) ? { id } : undefined)) };
  return { users, catalog, guard: new PartnerStoreGuard(users as never, catalog as never) };
}

const code = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    return e instanceof HttpException ? [(e.getResponse() as { code?: string }).code, e.getStatus()] : e;
  }
  return null;
};

describe('PartnerStoreGuard (contract §2, §11.1)', () => {
  it('loads the store of the account the sign-in check read, without reading the account again (capacity review #2)', async () => {
    const req: Req = { user: { id: 5, role: 'partner' } };
    keepVerifiedStore(req, 3);
    const g = guard({ storeId: 9 }, [3, 9]);
    await expect(g.guard.canActivate(ctx(req))).resolves.toBe(true);
    expect(req.store).toEqual({ id: 3 });
    expect(g.users.findLiveById).not.toHaveBeenCalled();
  });

  it('reads the account when the sign-in check left nothing', async () => {
    const req: Req = { user: { id: 5, role: 'partner' } };
    const g = guard({ storeId: 9 }, [9]);
    await expect(g.guard.canActivate(ctx(req))).resolves.toBe(true);
    expect(req.store).toEqual({ id: 9 });
    expect(g.users.findLiveById).toHaveBeenCalledWith(5);
  });

  it('refuses an account with no store, or a store that is gone', async () => {
    const none: Req = { user: { id: 5, role: 'partner' } };
    keepVerifiedStore(none, null);
    expect(await code(guard({ storeId: 3 }, [3]).guard.canActivate(ctx(none)))).toEqual(['NO_STORE', 403]);
    const gone: Req = { user: { id: 5, role: 'partner' } };
    keepVerifiedStore(gone, 3);
    expect(await code(guard({ storeId: 3 }, []).guard.canActivate(ctx(gone)))).toEqual(['NO_STORE', 403]);
  });
});
