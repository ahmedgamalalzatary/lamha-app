import { HttpStatus, Injectable } from '@nestjs/common';
import { type AdminHomeBlock, type HomeBlock, type HomeBlockKind, homeBlockKey, type HomeTexts } from '@tawsela/shared';
import { ApiException } from '../../common/api-exception.js';
import { OffersService } from '../offers/offers.service.js';
import { CatalogRepository } from './catalog.repository.js';
import { arrangeHome, type LayoutEntry } from './home-layout.js';

/** The blocks there is always one of, in the app's first order (before H2: points, tiles, carousel, invite, offers). */
const FIXED: HomeBlockKind[] = ['points', 'tiles', 'carousel', 'invite', 'offers', 'stores', 'cartbar'];

/** H5: lamha's blocks the app did not show before start switched off, until the admin turns them on. */
const HIDDEN_AT_FIRST: ReadonlySet<string> = new Set(['stores', 'cartbar']);

type Block = Omit<AdminHomeBlock, 'key' | 'visible' | 'zoneIds'>;

/**
 * الشاشة الرئيسية › ترتيب الشاشة الرئيسية (H2) [Owner, 2026-11-29]: the order and switches of the home's blocks.
 * The fixed blocks come first, then each coloured section and each rail banner in their own pages' order;
 * the admin's saved layout reorders them (arrangeHome).
 */
@Injectable()
export class HomeLayoutService {
  constructor(
    private readonly catalog: CatalogRepository,
    private readonly offers: OffersService,
  ) {}

  /** Every block, in the admin's order, with its switch. */
  async list(): Promise<AdminHomeBlock[]> {
    const blocks = await this.blocks();
    const byKey = new Map(blocks.map((b) => [homeBlockKey(b), b]));
    return arrangeHome(await this.catalog.listHomeLayout(), [...byKey.keys()], HIDDEN_AT_FIRST).map((e) => ({
      ...byKey.get(e.key)!,
      key: e.key,
      visible: e.visible,
      zoneIds: e.zoneIds ?? [],
    }));
  }

  /** Saves a new order, switches and zones; `entries` must name every block exactly once, and every zone must exist. */
  async save(entries: LayoutEntry[]): Promise<AdminHomeBlock[]> {
    const present = new Set((await this.blocks()).map(homeBlockKey));
    const given = new Set(entries.map((e) => e.key));
    if (given.size !== entries.length || given.size !== present.size || [...present].some((k) => !given.has(k))) {
      throw new ApiException(HttpStatus.BAD_REQUEST, 'LAYOUT_BLOCKS', 'blocks must list every home block exactly once');
    }
    const wanted = [...new Set(entries.flatMap((e) => e.zoneIds ?? []))];
    if ((await this.catalog.existingZoneIds(wanted)).length !== wanted.length) {
      throw new ApiException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'No zone has this id');
    }
    await this.catalog.saveHomeLayout(entries.map(({ key, visible, zoneIds }) => ({ key, visible, zoneIds: zoneIds ?? [] })));
    return this.list();
  }

  /**
   * The customer's blocks: the shown ones that `filled` says have something in them, in order. H6: a block
   * limited to some zones shows only in them; with no zone known, only blocks for every zone show.
   */
  async forCustomer(filled: (block: HomeBlock) => boolean, zoneId?: number): Promise<HomeBlock[]> {
    const inZone = (zoneIds: number[]) => zoneIds.length === 0 || (zoneId !== undefined && zoneIds.includes(zoneId));
    return (await this.list()).filter((b) => b.visible && inZone(b.zoneIds) && filled(b)).map(({ kind, id }) => ({ kind, id }));
  }

  /** H3: the admin's words and pictures for the fixed blocks; all null until the first save. */
  async texts(): Promise<HomeTexts> {
    const row = await this.catalog.getHomeTexts();
    const tile = (title: string | null | undefined, image: string | null | undefined) => ({ title: title ?? null, image: image ?? null });
    return {
      carouselTitle: row?.carouselTitle ?? null,
      pointsTitle: row?.pointsTitle ?? null,
      offersTitle: row?.offersTitle ?? null,
      offerTiles: {
        discounts: tile(row?.discountsTitle, row?.discountsImage),
        coupons: tile(row?.couponsTitle, row?.couponsImage),
        delivery: tile(row?.deliveryTitle, row?.deliveryImage),
      },
    };
  }

  async saveTexts(texts: HomeTexts): Promise<HomeTexts> {
    const { discounts, coupons, delivery } = texts.offerTiles;
    await this.catalog.saveHomeTexts({
      carouselTitle: texts.carouselTitle,
      pointsTitle: texts.pointsTitle,
      offersTitle: texts.offersTitle,
      discountsTitle: discounts.title,
      discountsImage: discounts.image,
      couponsTitle: coupons.title,
      couponsImage: coupons.image,
      deliveryTitle: delivery.title,
      deliveryImage: delivery.image,
    });
    return this.texts();
  }

  private async blocks(): Promise<Block[]> {
    const sections = await this.catalog.listHomeSections();
    const rails = (await this.offers.listBanners()).filter((b) => b.place === 'rail');
    return [
      ...FIXED.map((kind) => ({ kind, id: null, title: null, image: null, active: true })),
      ...sections.map((s) => ({ kind: 'section' as const, id: s.id, title: s.title, image: s.image, active: true })),
      ...rails.map((r) => ({ kind: 'rail' as const, id: r.id, title: r.storeName, image: r.image, active: r.active })),
    ];
  }
}
