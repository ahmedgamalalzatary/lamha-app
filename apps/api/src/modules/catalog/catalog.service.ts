import { HttpStatus, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  applyStoreFilter,
  type CatalogStore,
  type Category,
  type Cuisine,
  type DeliveryFeeRule,
  type DeliveryTier,
  hasOffer,
  type HomeScreen,
  type HomeSection,
  inSearchScope,
  isCustomizable,
  priceByChoice,
  type OffersQuery,
  RAIL_ITEMS_BUILD,
  type RailProduct,
  SHORT_RAIL_BUILD,
  type LatLng,
  type Product,
  type SearchResult,
  type SearchScope,
  type SearchSuggestion,
  type StoreFilter,
  type StoreOffers,
  type StorePage,
  type Vertical,
} from '@tawsela/shared';
import { ApiException } from '../../common/api-exception.js';
import { cacheKey, TtlCache } from '../../common/ttl-cache.js';
import type { Env } from '../../core/config/env.js';
import { AddressesService } from '../addresses/addresses.service.js';
import { CatalogRepository, SEARCH_LIMIT } from './catalog.repository.js';
import { type StoreRow } from '@tawsela/db';
import { SettingsService } from '../settings/settings.service.js';
import { InvitesService } from '../invites/invites.service.js';
import { OffersService } from '../offers/offers.service.js';
import { HomeLayoutService } from './home-layout.service.js';
import { SearchLogBuffer } from './search-log.js';
import { feeFrom, toCatalogStore, toCategory, toCuisine, toHomeTile } from './store-view.js';

/** Suggestions shown while typing. */
const SUGGESTIONS = 8;

const TRENDING_DAYS = 7;
const TRENDING_COUNT = 8;

/**
 * Stores as read for a list, before anything about one customer: the rows, their cuisines, offers and
 * the fee rule. `toStores` adds the fee to the customer's address.
 */
interface StoreList {
  rows: StoreRow[];
  cuisineIds: Map<number, number[]>;
  offers: Map<number, StoreOffers>;
  rule: DeliveryFeeRule;
  /** C1: the distance table, for the stores on it. */
  tiers: DeliveryTier[];
}

/** A store page before anything about one customer (the fee to their address and their vouchers). */
interface PageBase {
  row: StoreRow;
  cuisineIds: number[];
  offers: StoreOffers;
  rule: DeliveryFeeRule;
  tiers: DeliveryTier[];
  categories: (Category & { products: Product[] })[];
  area: string | null;
}

/** One spelling per word: trimmed, single spaces, lower case. */
export const searchTerm = (q: string) => q.trim().replace(/\s+/g, ' ').toLowerCase().slice(0, 100);

/**
 * What the apps read (contract §8.2–§8.4): active stores, their categories and the products
 * customers may see. Phases 5–7 add the home sections, filters, sort and search on top.
 *
 * Load test F2 (2026-12-03): home, store lists, search and store pages were 60% of the server's work
 * and the same for everyone in a zone, so their shared parts are kept CATALOG_CACHE_SECONDS (30 s)
 * per zone, query or store [Owner, 2026-12-03: edits show within 30 s]. The customer's address, the
 * fee to it and their vouchers are worked out on every call.
 */
@Injectable()
export class CatalogService {
  private readonly homes: TtlCache<HomeScreen>;
  private readonly lists: TtlCache<StoreList>;
  private readonly tileStores: TtlCache<number[]>;
  private readonly searches: TtlCache<{ list: StoreList; products: Product[] }>;
  private readonly pages: TtlCache<PageBase | null>;
  private readonly trends: TtlCache<string[]>;

  constructor(
    private readonly catalog: CatalogRepository,
    private readonly addresses: AddressesService,
    private readonly settings: SettingsService,
    private readonly invites: InvitesService,
    private readonly offers: OffersService,
    private readonly layout: HomeLayoutService,
    private readonly searchLog: SearchLogBuffer,
    config: ConfigService<Env, true>,
  ) {
    const ms = config.get('CATALOG_CACHE_SECONDS', { infer: true }) * 1000;
    this.homes = new TtlCache(ms, 200);
    this.lists = new TtlCache(ms, 500);
    this.tileStores = new TtlCache(ms, 200);
    this.searches = new TtlCache(ms, 1000);
    this.pages = new TtlCache(ms, 2000);
    this.trends = new TtlCache(ms, 1);
  }

  /**
   * The chosen address's zone and spot; without one, the zone picked in "نوصلك فين؟" (L8 #17), with no
   * spot; neither lists every store (§8.9). An address belongs to an account: a guest gets 401.
   */
  /** The zone a customer's home is for: the chosen address's, or else the zone picked (H6). */
  async zoneFor(userId: number | undefined, scope: { addressId?: number; zoneId?: number }): Promise<number | undefined> {
    return (await this.deliverTo(userId, scope)).zoneId;
  }

  private async deliverTo(userId: number | undefined, scope: { addressId?: number; zoneId?: number }): Promise<{ zoneId?: number; from?: LatLng }> {
    if (scope.addressId === undefined) return { zoneId: scope.zoneId };
    if (userId === undefined) throw new UnauthorizedException();
    const address = await this.addresses.findOf(userId, scope.addressId);
    return { zoneId: address.zoneId, from: { lat: address.lat, lng: address.lng } };
  }

  /** A store list (§8.3): its type, cuisine and search box, then the sort sheet, rating sheet and chips. */
  async stores(
    userId: number | undefined,
    query: { vertical?: Vertical; tileId?: number; cuisineId?: number; q?: string; addressId?: number; zoneId?: number } & StoreFilter,
  ): Promise<CatalogStore[]> {
    const { sort, minRating, fast, pickup, discounts, freeDelivery, addressId, zoneId: picked, tileId, ...where } = query;
    const { zoneId, from } = await this.deliverTo(userId, { addressId, zoneId: picked });
    // Opened from a home tile limited to some stores (owner, 2026-12-31): only those.
    const ids = tileId === undefined ? [] : await this.tileStores.get(String(tileId), async () => (await this.catalog.homeTileStoreIds([tileId])).get(tileId) ?? []);
    const list = await this.listed({ ...where, ...(ids.length ? { ids } : {}), zoneId, activeOnly: true });
    const stores = applyStoreFilter(this.toStores(list, from), { sort, minRating, fast, pickup, discounts, freeDelivery }, from);
    // Stable sort keeps the selected order within each availability group.
    if (where.vertical === 'restaurant') stores.sort((a, b) => Number(b.isOpen) - Number(a.isOpen));
    return stores;
  }

  /** The active stores matching `where`, kept for the cache's time. */
  private listed(where: Parameters<CatalogRepository['listStores']>[0] & {}): Promise<StoreList> {
    return this.lists.get(cacheKey(where), async () => this.storeList(await this.catalog.listStores(where)));
  }

  /** The offers screen (§8.10): the stores with this kind of offer, in a tab's scope. */
  async offerStores(userId: number | undefined, query: OffersQuery & { zoneId?: number }): Promise<CatalogStore[]> {
    const { zoneId, from } = await this.deliverTo(userId, query);
    const list = await this.listed({ zoneId, activeOnly: true });
    const rows = list.rows.filter((r) => inSearchScope(r.vertical, query.scope));
    return this.toStores({ ...list, rows }, from).filter((s) => hasOffer(s.offers, query.kind));
  }

  /** Search (§8.13): stores whose name matches, and stores with matching products, each with those products. */
  async search(
    userId: number | undefined,
    q: string,
    scope: SearchScope,
    where: { addressId?: number; zoneId?: number } = {},
    // مساعد وصّل's searches (item 1) are not the customer's own words: they stay out of the trending list.
    options: { log?: boolean } = {},
  ): Promise<SearchResult[]> {
    const { zoneId, from } = await this.deliverTo(userId, where);
    const found = await this.searches.get(cacheKey({ q: q.trim(), scope, zoneId }), async () => {
      // The zone limits every query before its own limit (review F31).
      const [byName, rows] = await Promise.all([
        this.catalog.listStores({ q, zoneId, activeOnly: true }),
        this.catalog.searchProducts(q, scope, zoneId),
      ]);
      // The products found name their stores; only a list cut at its limit needs the second look through every menu.
      const byProduct = rows.length < SEARCH_LIMIT ? rows.map((r) => r.storeId) : await this.catalog.storeIdsWithProduct(q, scope, zoneId);
      const products = await this.catalog.withChoices(rows);
      const ids = new Set([...byName.map((s) => s.id), ...byProduct]);
      return { list: await this.storeList(await this.catalog.listStores({ ids: [...ids], zoneId, activeOnly: true })), products };
    });
    const { products } = found;
    const stores = this.toStores(found.list, from).filter((s) => inSearchScope(s.vertical, scope));
    const results = stores.map((store) => ({ store, products: products.filter((p) => p.storeId === store.id) }));
    // Only the "all" tab counts: switching tabs is the same search (L1 #4).
    if (scope === 'all' && results.length && options.log !== false) await this.searchLog.add(searchTerm(q));
    return results;
  }

  /** "الفيوم بتطلب إيه النهارده" (L1 #4): the week's most searched words that found something. */
  async trending(): Promise<string[]> {
    // A week's count, the same for everyone: kept like the catalog; words searched in the last few
    // seconds (still in SearchLogBuffer) join at its next write.
    return this.trends.get('', () => this.catalog.topSearches(new Date(Date.now() - TRENDING_DAYS * 24 * 3600_000), TRENDING_COUNT));
  }

  /** Product names while typing, from the stores that deliver to the chosen address (review F32). */
  async suggestions(userId: number | undefined, q: string, scope: SearchScope, where: { addressId?: number; zoneId?: number } = {}): Promise<SearchSuggestion[]> {
    const { zoneId } = await this.deliverTo(userId, where);
    return this.catalog.suggestProducts(q, scope, SUGGESTIONS, zoneId);
  }

  /** These stores as the apps list them, in the given order; hidden ones are left out. */
  async storesByIds(ids: number[], zoneId?: number): Promise<CatalogStore[]> {
    const stores = this.toStores(await this.storeList(await this.catalog.listStores({ ids, zoneId, activeOnly: true })));
    const byId = new Map(stores.map((s) => [s.id, s]));
    return ids.flatMap((id) => byId.get(id) ?? []);
  }

  /** Whether customers can see this store. */
  async isVisible(id: number): Promise<boolean> {
    return (await this.catalog.findStore(id))?.active === true;
  }

  /** What every customer shares about these stores: their cuisines, offers and the fee rule. */
  private async storeList(rows: StoreRow[]): Promise<StoreList> {
    const [cuisineIds, rule, offers, tiers] = await Promise.all([
      this.catalog.cuisineIdsOf(rows.map((r) => r.id)),
      this.settings.delivery(),
      this.offers.storeOffers(rows),
      rows.some((r) => r.usesTiers) ? this.settings.tiers() : [],
    ]);
    return { rows, cuisineIds, offers, rule, tiers };
  }

  /** With `from` (the chosen address's spot), each store's delivery fee to it (§8.7). */
  private toStores({ rows, cuisineIds, offers, rule, tiers }: StoreList, from?: LatLng): CatalogStore[] {
    const now = new Date();
    return rows.map((row) => toCatalogStore(row, cuisineIds.get(row.id) ?? [], now, feeFrom(row, from, rule, tiers), offers.get(row.id)!));
  }

  /**
   * A store page: categories in order, each with its products (switched-off ones marked) and choices. Empty categories
   * are left out; a main category stays while one of its sub-categories has products. With `addressId`, the fee is
   * the one to that address.
   */
  async store(id: number, userId?: number, addressId?: number): Promise<StorePage> {
    const base = await this.pages.get(String(id), () => this.pageBase(id));
    if (!base) throw new ApiException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'No store has this id');
    const { row } = base;
    const { from } = await this.deliverTo(userId, { addressId });
    const vouchers = await this.offers.vouchersFor(id, userId);
    return {
      ...toCatalogStore(row, base.cuisineIds, new Date(), feeFrom(row, from, base.rule, base.tiers), base.offers),
      categories: base.categories,
      vouchers,
      hours: { opensAt: row.opensAt.slice(0, 5), closesAt: row.closesAt.slice(0, 5) },
      area: base.area,
    };
  }

  /** A store page's shared part; null when customers cannot see the store. */
  private async pageBase(id: number): Promise<PageBase | null> {
    const row = await this.catalog.findStore(id);
    if (!row?.active) return null;
    const [cuisineIds, categories, rows, rule, offers, area, tiers] = await Promise.all([
      this.catalog.cuisineIdsOf([id]),
      this.catalog.listCategories(id),
      // Switched-off products come too: the app greys them with "غير متوفر", as Tawsilty does.
      this.catalog.listProducts(id),
      this.settings.delivery(),
      this.offers.storeOffers([row]),
      this.catalog.zoneName(row.zoneId),
      row.usesTiers ? this.settings.tiers() : [],
    ]);
    const products = await this.catalog.withChoices(rows);
    // Each category's products, in their own order, from one pass over the menu (capacity review #10).
    const byCategory = new Map<number, typeof products>();
    for (const p of products) {
      const items = byCategory.get(p.categoryId);
      if (items) items.push(p);
      else byCategory.set(p.categoryId, [p]);
    }
    const all = categories.map((c) => {
      const items = byCategory.get(c.id) ?? [];
      return { ...toCategory(c, items.length), products: items };
    });
    const filled = new Set(all.filter((c) => c.products.length).flatMap((c) => (c.parentId ? [c.id, c.parentId] : [c.id])));
    return { row, cuisineIds: cuisineIds.get(id) ?? [], offers: offers.get(id)!, rule, tiers, categories: all.filter((c) => filled.has(c.id)), area };
  }

  /**
   * The customer home (§8.2): the tiles customers may open, the invite card's rewards, the banners, the
   * sections, and the blocks in the admin's order (H2), leaving out shown blocks with nothing in them.
   */
  async home(userId?: number, scope: { addressId?: number; zoneId?: number } = {}, build?: number): Promise<HomeScreen> {
    const { zoneId } = await this.deliverTo(userId, scope);
    return railsFor(await this.homes.get(String(zoneId ?? ''), () => this.buildHome(zoneId)), build);
  }

  /** A product opened from a rail's short card (load test v5, problem 4): an active one of a store customers can see. */
  async product(id: number): Promise<Product> {
    const row = await this.catalog.findProduct(id);
    const base = row?.active ? await this.pages.get(String(row.storeId), () => this.pageBase(row.storeId)) : null;
    const product = base?.categories.flatMap((c) => c.products).find((p) => p.id === id && p.active);
    if (!product) throw new ApiException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'No product has this id');
    return product;
  }

  /** The home of one zone (or of no zone): the same for every customer in it. */
  private async buildHome(zoneId?: number): Promise<HomeScreen> {
    // What does not depend on anything else is read at once.
    const [tileRows, rows, sections, invite, texts] = await Promise.all([
      this.catalog.listVisibleHomeTiles(),
      this.offers.homeBanners(),
      this.homeSections(zoneId),
      this.invites.rewards(),
      this.layout.texts(),
    ]);
    const tileStores = await this.catalog.homeTileStoreIds(tileRows.map((t) => t.id));
    const tiles = tileRows.map((t) => toHomeTile(t, tileStores.get(t.id) ?? []));
    const picks = await this.offers.homeRailPicks(rows.filter((r) => r.banner.place === 'rail').map((r) => r.banner.id));
    const banners = await Promise.all(
      rows.map(async ({ banner, store: { logo, ...store } }) => {
        // H4: the admin's picks from any stores (only those customers can see now), or, with none picked, the banner's store's first products.
        const picked = picks.get(banner.id);
        const chosen =
          banner.place !== 'rail'
            ? []
            : picked
              ? picked
              : (await this.offers.railProducts(store.id)).map((product) => ({ product, store: { id: store.id, name: store.name, logo }, sticker: null }));
        const withChoices = await this.catalog.withChoices(chosen.map((c) => c.product));
        const items = chosen.map((c, i) => ({ product: { ...withChoices[i]!, customizable: isCustomizable(withChoices[i]!), priceByChoice: priceByChoice(withChoices[i]!) }, store: c.store, sticker: c.sticker }));
        return {
          id: banner.id,
          image: banner.image,
          place: banner.place,
          opens: banner.opens,
          store,
          title: banner.title,
          subtitle: banner.subtitle,
          items,
          products: items.filter((i) => i.store.id === store.id).map((i) => i.product),
        };
      }),
    );
    const layout = await this.layout.forCustomer(({ kind, id }) => {
      if (kind === 'tiles') return tiles.length > 0;
      if (kind === 'carousel') return banners.some((b) => b.place === 'carousel');
      if (kind === 'section') return sections.some((s) => s.id === id);
      if (kind === 'rail') return banners.some((b) => b.place === 'rail' && b.id === id && b.items.length > 0);
      return true;
    }, zoneId);
    return { tiles, invite, banners, sections, layout, texts };
  }

  /**
   * The coloured sections (L1 #2), each with its stores customers can see, in order; empty ones are left
   * out. With a zone known, only the stores that deliver to it, as every store list (§8.9).
   */
  private async homeSections(zoneId?: number): Promise<HomeSection[]> {
    const rows = await this.catalog.listHomeSections();
    const storeIds = await this.catalog.homeSectionStoreIds(rows.map((r) => r.id));
    const all = await this.storesByIds([...new Set([...storeIds.values()].flat())], zoneId);
    const byId = new Map(all.map((s) => [s.id, s]));
    return rows
      .map((r) => ({
        id: r.id,
        title: r.title,
        image: r.image,
        background: r.background,
        ink: r.ink,
        stores: (storeIds.get(r.id) ?? []).flatMap((id) => byId.get(id) ?? []),
      }))
      .filter((s) => s.stores.length > 0);
  }

  async cuisines(): Promise<Cuisine[]> {
    return (await this.catalog.listCuisines()).map(toCuisine);
  }
}

/**
 * The rails as each app build reads them (load test v5, problem 4: home was 87 KB). The cached home has
 * the whole products; builds from H4 do without the own store's copy in `products`, and builds from
 * SHORT_RAIL_BUILD get short cards (the full product loads when one is opened).
 */
export function railsFor(home: HomeScreen, build?: number): HomeScreen {
  if (build === undefined || build < RAIL_ITEMS_BUILD) return home;
  const short = build >= SHORT_RAIL_BUILD;
  return {
    ...home,
    banners: home.banners.map((b) => ({
      ...b,
      products: [],
      items: short ? b.items.map((i) => ({ ...i, product: shortCard(i.product) })) : b.items,
    })),
  };
}

const shortCard = ({ id, storeId, name, price, oldPrice, unit, image, active, customizable, priceByChoice }: RailProduct): RailProduct => ({
  id,
  storeId,
  name,
  price,
  oldPrice,
  unit,
  image,
  active,
  customizable,
  priceByChoice,
});
