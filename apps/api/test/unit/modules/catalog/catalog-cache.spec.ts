import { CatalogService } from '../../../../src/modules/catalog/catalog.service.js';

/**
 * Load test F2 (2026-12-03): the catalog's shared parts are kept 30 s per zone, query or store; what
 * belongs to one customer (the address, the fee to it, the store's vouchers for them) is worked out
 * on every call.
 */
const RULE = { baseFee: 10, baseKm: 2, perKm: 5, maxFee: 50 };
const store = (id: number, zoneId = 1) => ({
  id,
  zoneId,
  active: true,
  vertical: 'restaurant',
  name: `store ${id}`,
  lat: 30,
  lng: 31,
  deliveryMinutes: 30,
  busyMinutes: null,
  freeDeliveryFrom: null,
  opensAt: '00:00:00',
  closesAt: '23:59:00',
});

function setup(seconds = 30) {
  const catalog = {
    listStores: vi.fn(async () => [store(1), store(2)]),
    cuisineIdsOf: vi.fn(async () => new Map()),
    findStore: vi.fn(async (id: number) => store(id)),
    listCategories: vi.fn(async () => []),
    listProducts: vi.fn(async () => []),
    withChoices: vi.fn(async (rows: unknown[]) => rows),
    zoneName: vi.fn(async () => 'الفيوم'),
    listVisibleHomeTiles: vi.fn(async () => []),
    homeTileStoreIds: vi.fn(async () => new Map()),
    listHomeSections: vi.fn(async () => []),
    homeSectionStoreIds: vi.fn(async () => new Map()),
    storeIdsWithProduct: vi.fn(async () => [2]),
    searchProducts: vi.fn(async () => []),
    topSearches: vi.fn(async () => ['pizza']),
  };
  const addresses = {
    findOf: vi.fn(async (_userId: number, id: number) => ({ zoneId: 1, lat: 30 + id / 10, lng: 31 })),
  };
  const settings = { delivery: vi.fn(async () => RULE) };
  const invites = { rewards: vi.fn(async () => ({ reward: 5, friendReward: 5 })) };
  const offers = {
    storeOffers: vi.fn(async (rows: { id: number }[]) => new Map(rows.map((r) => [r.id, { voucher: null, freeDeliveryFrom: null, discount: null }]))),
    vouchersFor: vi.fn(async (_id: number, userId?: number) => (userId ? [{ code: `U${userId}` }] : [])),
    homeBanners: vi.fn(async () => []),
    homeRailPicks: vi.fn(async () => new Map()),
  };
  const layout = { forCustomer: vi.fn(async () => []), texts: vi.fn(async () => ({})) };
  const searchLog = { add: vi.fn(async () => undefined), flush: vi.fn(async () => undefined) };
  const config = { get: () => seconds };
  const service = new CatalogService(
    catalog as never,
    addresses as never,
    settings as never,
    invites as never,
    offers as never,
    layout as never,
    searchLog as never,
    config as never,
  );
  return { service, catalog, addresses, offers, layout, searchLog };
}

describe('catalog cache (load test F2)', () => {
  it('builds home once per zone, and again for another zone', async () => {
    const { service, catalog } = setup();
    await service.home(undefined, { zoneId: 1 });
    await service.home(7, { zoneId: 1 });
    expect(catalog.listVisibleHomeTiles).toHaveBeenCalledTimes(1);
    await service.home(undefined, { zoneId: 2 });
    expect(catalog.listVisibleHomeTiles).toHaveBeenCalledTimes(2);
  });

  it('still reads the customer address on every home', async () => {
    const { service, addresses } = setup();
    await service.home(7, { addressId: 1 });
    await service.home(7, { addressId: 1 });
    expect(addresses.findOf).toHaveBeenCalledTimes(2);
  });

  it('reads a store list once per query, with each customer fee to their own address', async () => {
    const { service, catalog, offers } = setup();
    const near = await service.stores(7, { vertical: 'restaurant', addressId: 0 });
    const far = await service.stores(8, { vertical: 'restaurant', addressId: 9 });
    expect(catalog.listStores).toHaveBeenCalledTimes(1);
    expect(offers.storeOffers).toHaveBeenCalledTimes(1);
    expect(near[0]!.deliveryFee).toBe(RULE.baseFee);
    expect(far[0]!.deliveryFee).toBeGreaterThan(RULE.baseFee);
    await service.stores(7, { vertical: 'market', addressId: 0 });
    expect(catalog.listStores).toHaveBeenCalledTimes(2);
  });

  it('lists open restaurants first while preserving each sort on the same cached list', async () => {
    const { service, catalog } = setup();
    const rows = [4, 1, 3, 2].map((id) => ({ ...store(id), closesAt: '00:00:00', closedNow: id > 2 }));
    catalog.listStores.mockResolvedValue(rows);
    const query = { vertical: 'restaurant', zoneId: 1 } as const;
    const regular = await service.stores(undefined, query);
    const newest = await service.stores(undefined, { ...query, sort: 'newest' });
    expect(regular.map((s) => s.id)).toEqual([1, 2, 4, 3]);
    expect(newest.map((s) => s.id)).toEqual([2, 1, 4, 3]);
    expect(catalog.listStores).toHaveBeenCalledTimes(1);
  });

  it('shares the offers screen list between tabs of the same zone', async () => {
    const { service, catalog } = setup();
    await service.offerStores(undefined, { zoneId: 1, kind: 'discounts', scope: 'all' } as never);
    await service.offerStores(undefined, { zoneId: 1, kind: 'coupons', scope: 'restaurants' } as never);
    expect(catalog.listStores).toHaveBeenCalledTimes(1);
  });

  it('reads a store page once, but the vouchers for each customer every time', async () => {
    const { service, catalog, offers } = setup();
    const a = await service.store(1, 7);
    const b = await service.store(1, 8);
    expect(catalog.findStore).toHaveBeenCalledTimes(1);
    expect(catalog.listProducts).toHaveBeenCalledTimes(1);
    expect(offers.vouchersFor).toHaveBeenCalledTimes(2);
    expect(a.vouchers).toEqual([{ code: 'U7' }]);
    expect(b.vouchers).toEqual([{ code: 'U8' }]);
  });

  it('remembers a hidden store too, and answers 404 for it', async () => {
    const { service, catalog } = setup();
    catalog.findStore.mockResolvedValue({ ...store(3), active: false });
    await expect(service.store(3)).rejects.toMatchObject({ status: 404 });
    await expect(service.store(3)).rejects.toMatchObject({ status: 404 });
    expect(catalog.findStore).toHaveBeenCalledTimes(1);
  });

  it('searches once per word, but logs every search (in batches, load test F7)', async () => {
    const { service, catalog, searchLog } = setup();
    await service.search(undefined, 'pizza', 'all', { zoneId: 1 });
    await service.search(undefined, ' pizza ', 'all', { zoneId: 1 });
    expect(catalog.searchProducts).toHaveBeenCalledTimes(1);
    expect(searchLog.add).toHaveBeenCalledTimes(2);
    expect(searchLog.add).toHaveBeenCalledWith('pizza');
  });

  it('reads trending once per 30 s, and never waits for the search words (stress re-test)', async () => {
    const { service, catalog, searchLog } = setup();
    expect(await service.trending()).toEqual(['pizza']);
    expect(await service.trending()).toEqual(['pizza']);
    expect(catalog.topSearches).toHaveBeenCalledTimes(1);
    expect(searchLog.flush).not.toHaveBeenCalled();
  });

  it('with 0 seconds (tests), reads everything every time', async () => {
    const { service, catalog } = setup(0);
    await service.store(1);
    await service.store(1);
    expect(catalog.findStore).toHaveBeenCalledTimes(2);
  });
});
