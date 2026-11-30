import { HttpStatus, Injectable, UnauthorizedException } from '@nestjs/common';
import {
  applyStoreFilter,
  type CatalogStore,
  type Cuisine,
  hasOffer,
  type HomeScreen,
  type HomeSection,
  inSearchScope,
  type OffersQuery,
  type LatLng,
  type SearchResult,
  type SearchScope,
  type SearchSuggestion,
  type StoreFilter,
  type StorePage,
  type Vertical,
} from '@tawsela/shared';
import { ApiException } from '../../common/api-exception.js';
import { AddressesService } from '../addresses/addresses.service.js';
import { CatalogRepository } from './catalog.repository.js';
import type { StoreRow } from './catalog.schema.js';
import { SettingsService } from '../settings/settings.service.js';
import { InvitesService } from '../invites/invites.service.js';
import { OffersService } from '../offers/offers.service.js';
import { HomeLayoutService } from './home-layout.service.js';
import { feeFrom, toCatalogStore, toCategory, toCuisine, toHomeTile } from './store-view.js';

/** Suggestions shown while typing. */
const SUGGESTIONS = 8;

const TRENDING_DAYS = 7;
const TRENDING_COUNT = 8;

/** One spelling per word: trimmed, single spaces, lower case. */
export const searchTerm = (q: string) => q.trim().replace(/\s+/g, ' ').toLowerCase().slice(0, 100);

/**
 * What the apps read (contract §8.2–§8.4): active stores, their categories and the products
 * customers may see. Phases 5–7 add the home sections, filters, sort and search on top.
 */
@Injectable()
export class CatalogService {
  constructor(
    private readonly catalog: CatalogRepository,
    private readonly addresses: AddressesService,
    private readonly settings: SettingsService,
    private readonly invites: InvitesService,
    private readonly offers: OffersService,
    private readonly layout: HomeLayoutService,
  ) {}

  /**
   * The chosen address's zone and spot; without one, the zone picked in "نوصلك فين؟" (L8 #17), with no
   * spot; neither lists every store (§8.9). An address belongs to an account: a guest gets 401.
   */
  private async deliverTo(userId: number | undefined, scope: { addressId?: number; zoneId?: number }): Promise<{ zoneId?: number; from?: LatLng }> {
    if (scope.addressId === undefined) return { zoneId: scope.zoneId };
    if (userId === undefined) throw new UnauthorizedException();
    const address = await this.addresses.findOf(userId, scope.addressId);
    return { zoneId: address.zoneId, from: { lat: address.lat, lng: address.lng } };
  }

  /** A store list (§8.3): its type, cuisine and search box, then the sort sheet, rating sheet and chips. */
  async stores(
    userId: number | undefined,
    query: { vertical?: Vertical; cuisineId?: number; q?: string; addressId?: number; zoneId?: number } & StoreFilter,
  ): Promise<CatalogStore[]> {
    const { sort, minRating, fast, pickup, discounts, freeDelivery, addressId, zoneId: picked, ...where } = query;
    const { zoneId, from } = await this.deliverTo(userId, { addressId, zoneId: picked });
    const rows = await this.catalog.listStores({ ...where, zoneId, activeOnly: true });
    return applyStoreFilter(await this.toStores(rows, from), { sort, minRating, fast, pickup, discounts, freeDelivery }, from);
  }

  /** The offers screen (§8.10): the stores with this kind of offer, in a tab's scope. */
  async offerStores(userId: number | undefined, query: OffersQuery & { zoneId?: number }): Promise<CatalogStore[]> {
    const { zoneId, from } = await this.deliverTo(userId, query);
    const rows = (await this.catalog.listStores({ zoneId, activeOnly: true })).filter((r) => inSearchScope(r.vertical, query.scope));
    return (await this.toStores(rows, from)).filter((s) => hasOffer(s.offers, query.kind));
  }

  /** Search (§8.13): stores whose name matches, and stores with matching products, each with those products. */
  async search(userId: number | undefined, q: string, scope: SearchScope, where: { addressId?: number; zoneId?: number } = {}): Promise<SearchResult[]> {
    const { zoneId, from } = await this.deliverTo(userId, where);
    // The zone limits every query before its own limit (review F31).
    const [byName, byProduct, rows] = await Promise.all([
      this.catalog.listStores({ q, zoneId, activeOnly: true }),
      this.catalog.storeIdsWithProduct(q, scope, zoneId),
      this.catalog.searchProducts(q, scope, zoneId),
    ]);
    const products = await this.catalog.withChoices(rows);
    const ids = new Set([...byName.map((s) => s.id), ...byProduct]);
    const stores = (await this.toStores(await this.catalog.listStores({ ids: [...ids], zoneId, activeOnly: true }), from)).filter((s) =>
      inSearchScope(s.vertical, scope),
    );
    const results = stores.map((store) => ({ store, products: products.filter((p) => p.storeId === store.id) }));
    // Only the "all" tab counts: switching tabs is the same search (L1 #4).
    if (scope === 'all' && results.length) await this.catalog.logSearch(searchTerm(q));
    return results;
  }

  /** "الفيوم بتطلب إيه النهارده" (L1 #4): the week's most searched words that found something. */
  async trending(): Promise<string[]> {
    return this.catalog.topSearches(new Date(Date.now() - TRENDING_DAYS * 24 * 3600_000), TRENDING_COUNT);
  }

  /** Product names while typing, from the stores that deliver to the chosen address (review F32). */
  async suggestions(userId: number | undefined, q: string, scope: SearchScope, where: { addressId?: number; zoneId?: number } = {}): Promise<SearchSuggestion[]> {
    const { zoneId } = await this.deliverTo(userId, where);
    return this.catalog.suggestProducts(q, scope, SUGGESTIONS, zoneId);
  }

  /** These stores as the apps list them, in the given order; hidden ones are left out. */
  async storesByIds(ids: number[], zoneId?: number): Promise<CatalogStore[]> {
    const stores = await this.toStores(await this.catalog.listStores({ ids, zoneId, activeOnly: true }));
    const byId = new Map(stores.map((s) => [s.id, s]));
    return ids.flatMap((id) => byId.get(id) ?? []);
  }

  /** Whether customers can see this store. */
  async isVisible(id: number): Promise<boolean> {
    return (await this.catalog.findStore(id))?.active === true;
  }

  /** With `from` (the chosen address's spot), each store's delivery fee to it (§8.7). */
  private async toStores(rows: StoreRow[], from?: LatLng): Promise<CatalogStore[]> {
    const [cuisineIds, rule, offers] = await Promise.all([this.catalog.cuisineIdsOf(rows.map((r) => r.id)), this.settings.delivery(), this.offers.storeOffers(rows)]);
    const now = new Date();
    return rows.map((row) => toCatalogStore(row, cuisineIds.get(row.id) ?? [], now, feeFrom(row, from, rule), offers.get(row.id)!));
  }

  /**
   * A store page: categories in order, each with its products (switched-off ones marked) and choices. Empty categories
   * are left out; a main category stays while one of its sub-categories has products. With `addressId`, the fee is
   * the one to that address.
   */
  async store(id: number, userId?: number, addressId?: number): Promise<StorePage> {
    const row = await this.catalog.findStore(id);
    if (!row?.active) throw new ApiException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'No store has this id');
    const { from } = await this.deliverTo(userId, { addressId });
    const [cuisineIds, categories, rows, rule, offers, vouchers, area] = await Promise.all([
      this.catalog.cuisineIdsOf([id]),
      this.catalog.listCategories(id),
      // Switched-off products come too: the app greys them with "غير متوفر", as Tawsilty does.
      this.catalog.listProducts(id),
      this.settings.delivery(),
      this.offers.storeOffers([row]),
      this.offers.vouchersFor(id, userId),
      this.catalog.zoneName(row.zoneId),
    ]);
    const products = await this.catalog.withChoices(rows);
    const all = categories.map((c) => {
      const items = products.filter((p) => p.categoryId === c.id);
      return { ...toCategory(c, items.length), products: items };
    });
    const filled = new Set(all.filter((c) => c.products.length).flatMap((c) => (c.parentId ? [c.id, c.parentId] : [c.id])));
    return {
      ...toCatalogStore(row, cuisineIds.get(id) ?? [], new Date(), feeFrom(row, from, rule), offers.get(id)!),
      categories: all.filter((c) => filled.has(c.id)),
      vouchers,
      hours: { opensAt: row.opensAt.slice(0, 5), closesAt: row.closesAt.slice(0, 5) },
      area,
    };
  }

  /**
   * The customer home (§8.2): the tiles customers may open, the invite card's rewards, the banners, the
   * sections, and the blocks in the admin's order (H2), leaving out shown blocks with nothing in them.
   */
  async home(userId?: number, scope: { addressId?: number; zoneId?: number } = {}): Promise<HomeScreen> {
    const { zoneId } = await this.deliverTo(userId, scope);
    const tiles = (await this.catalog.listVisibleHomeTiles()).map(toHomeTile);
    const rows = await this.offers.homeBanners();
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
        const items = chosen.map((c, i) => ({ product: withChoices[i]!, store: c.store, sticker: c.sticker }));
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
    const sections = await this.homeSections(zoneId);
    const layout = await this.layout.forCustomer(({ kind, id }) => {
      if (kind === 'tiles') return tiles.length > 0;
      if (kind === 'carousel') return banners.some((b) => b.place === 'carousel');
      if (kind === 'section') return sections.some((s) => s.id === id);
      if (kind === 'rail') return banners.some((b) => b.place === 'rail' && b.id === id && b.items.length > 0);
      return true;
    }, zoneId);
    return { tiles, invite: await this.invites.rewards(), banners, sections, layout, texts: await this.layout.texts() };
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
