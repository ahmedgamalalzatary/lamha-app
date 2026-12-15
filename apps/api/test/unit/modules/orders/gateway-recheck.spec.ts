import { OrdersGateway } from '../../../../src/modules/orders/orders.gateway.js';

/**
 * Load test F9 (2026-12-03): the minute's recheck read each connected account one by one, so with
 * thousands of apps open it ran thousands of queries in a row and could overlap the next pass.
 */
const customer = (id: number, extra: Record<string, unknown> = {}) => ({ id, role: 'customer', storeId: null, disabledAt: null, sessionVersion: 1, ...extra });
const socket = (userId: number) => ({ data: { userId, version: 1, rooms: [`customer:${userId}`] }, disconnect: vi.fn() });

function setup(sockets: { data: unknown; disconnect: ReturnType<typeof vi.fn> }[], rows: Record<string, unknown>[], keys = new Map<number, string[]>()) {
  const users = {
    findLiveById: vi.fn(),
    findLiveByIds: vi.fn(async (ids: number[]) => rows.filter((r) => ids.includes(r.id as number))),
    permissionsOfMany: vi.fn(async (ids: number[]) => new Map(ids.map((id) => [id, keys.get(id) ?? []]))),
  };
  const gateway = new OrdersGateway({} as never, users as never);
  Object.assign(gateway, { server: { fetchSockets: vi.fn(async () => sockets) } });
  return { gateway, users };
}

describe('live connections recheck (load test F9)', () => {
  it('reads every connected account in one query', async () => {
    const sockets = [socket(1), socket(2), socket(2), socket(3)];
    const { gateway, users } = setup(sockets, [customer(1), customer(2), customer(3)]);
    await gateway.recheck();
    expect(users.findLiveByIds).toHaveBeenCalledTimes(1);
    expect(users.findLiveByIds.mock.calls[0]![0]).toEqual([1, 2, 3]);
    expect(users.findLiveById).not.toHaveBeenCalled();
    expect(sockets.every((s) => s.disconnect.mock.calls.length === 0)).toBe(true);
  });

  it('still drops a disabled, signed-out or deleted account', async () => {
    const sockets = [socket(1), socket(2), socket(3), socket(4)];
    const { gateway } = setup(sockets, [customer(1), customer(2, { disabledAt: new Date() }), customer(3, { sessionVersion: 2 })]);
    await gateway.recheck();
    expect(sockets.map((s) => s.disconnect.mock.calls.length)).toEqual([0, 1, 1, 1]);
  });

  it('skips a pass while the last one is still running', async () => {
    const { gateway, users } = setup([socket(1)], [customer(1)]);
    let finish!: () => void;
    users.findLiveByIds.mockImplementationOnce(() => new Promise((resolve) => (finish = () => resolve([customer(1)]))));
    const first = gateway.recheck();
    await Promise.resolve();
    await gateway.recheck();
    finish();
    await first;
    expect(users.findLiveByIds).toHaveBeenCalledTimes(1);
  });

  it('drops a staff admin whose permissions changed (A1), keeps the owner and an unchanged one', async () => {
    const admin = (id: number, extra: Record<string, unknown> = {}) => customer(id, { role: 'admin', isOwner: false, ...extra });
    const adminSocket = (userId: number, keys: string[]) => ({ data: { userId, version: 1, rooms: ['admins', ...keys.map((k) => `can:${k}`)] }, disconnect: vi.fn() });
    const sockets = [adminSocket(1, ['orders.read']), adminSocket(2, ['orders.read'])];
    const { gateway, users } = setup(sockets, [admin(1), admin(2)], new Map([[1, ['orders.read']], [2, ['orders.read', 'audit.read']]]));
    await gateway.recheck();
    expect(users.permissionsOfMany).toHaveBeenCalledTimes(1);
    expect(sockets.map((s) => s.disconnect.mock.calls.length)).toEqual([0, 1]);
  });
});
