import { HttpStatus, Injectable } from '@nestjs/common';
import type { StoreSnapshot, StoreSnapshotCategory, StoreSnapshotProduct } from '@tawsela/shared';
import { asc, eq, inArray } from 'drizzle-orm';
import { ApiException } from '../../../common/api-exception.js';
import { type Db, InjectDb } from '../../../core/db/db.module.js';
import { zones } from '../../addresses/addresses.schema.js';
import { cuisines, productIngredients, productOptionGroups, productOptions, products, storeCategories, storeCuisines, stores } from '../catalog.schema.js';

/** "09:00:00" → "09:00". */
const hhmm = (time: string) => time.slice(0, 5);

/**
 * تحميل بيانات المتجر (item 16): the whole store as one snapshot, the dashboard's .xlsx/.csv. Rows are
 * keyed by their ids; a category comes after its parent, products in the categories' order.
 */
@Injectable()
export class StoreFileService {
  constructor(@InjectDb() private readonly db: Db) {}

  async snapshot(storeId: number): Promise<StoreSnapshot> {
    const [row] = await this.db.select({ store: stores, zone: zones.name }).from(stores).leftJoin(zones, eq(zones.id, stores.zoneId)).where(eq(stores.id, storeId));
    if (!row) throw new ApiException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'No store has this id');
    const s = row.store;
    const cuisineRows = await this.db
      .select({ name: cuisines.name })
      .from(storeCuisines)
      .innerJoin(cuisines, eq(cuisines.id, storeCuisines.cuisineId))
      .where(eq(storeCuisines.storeId, storeId))
      .orderBy(asc(cuisines.sortOrder), asc(cuisines.id));
    const categoryRows = await this.db.select().from(storeCategories).where(eq(storeCategories.storeId, storeId)).orderBy(asc(storeCategories.sortOrder), asc(storeCategories.id));
    const categories = parentsFirst(categoryRows);
    const position = new Map(categories.map((c, i) => [c.id, i]));
    const productRows = (await this.db.select().from(products).where(eq(products.storeId, storeId))).sort(
      (a, b) => (position.get(a.categoryId) ?? 0) - (position.get(b.categoryId) ?? 0) || a.sortOrder - b.sortOrder || a.id - b.id,
    );
    const ids = productRows.map((p) => p.id);
    const groups = ids.length ? await this.db.select().from(productOptionGroups).where(inArray(productOptionGroups.productId, ids)).orderBy(asc(productOptionGroups.sortOrder), asc(productOptionGroups.id)) : [];
    const options = groups.length
      ? await this.db
          .select()
          .from(productOptions)
          .where(
            inArray(
              productOptions.groupId,
              groups.map((g) => g.id),
            ),
          )
          .orderBy(asc(productOptions.sortOrder), asc(productOptions.id))
      : [];
    const ingredients = ids.length ? await this.db.select().from(productIngredients).where(inArray(productIngredients.productId, ids)).orderBy(asc(productIngredients.sortOrder), asc(productIngredients.id)) : [];

    return {
      store: {
        name: s.name,
        vertical: s.vertical,
        layout: s.layout,
        logo: s.logo,
        cover: s.cover,
        deliveryMinutes: s.deliveryMinutes,
        minimumOrder: s.minimumOrder,
        deliveredBy: s.deliveredBy,
        pickupAllowed: s.pickupAllowed,
        payoutOption: s.payoutOption,
        appPercent: s.appPercent,
        opensAt: hhmm(s.opensAt),
        closesAt: hhmm(s.closesAt),
        closedNow: s.closedNow,
        busyMinutes: s.busyMinutes,
        active: s.active,
        zone: row.zone,
        lat: s.lat,
        lng: s.lng,
        freeDeliveryFrom: s.freeDeliveryFrom,
        freeDeliveryPaidBy: s.freeDeliveryPaidBy,
        usesTiers: s.usesTiers,
      },
      cuisines: cuisineRows.map((c) => c.name),
      categories: categories.map(
        (c): StoreSnapshotCategory => ({
          key: String(c.id),
          parent: c.parentId === null ? null : String(c.parentId),
          name: c.name,
          image: c.image,
          sortOrder: c.sortOrder,
          appPercent: c.appPercent,
        }),
      ),
      products: productRows.map(
        (p): StoreSnapshotProduct => ({
          key: String(p.id),
          category: String(p.categoryId),
          name: p.name,
          description: p.description,
          price: p.price,
          oldPrice: p.oldPrice,
          discountPaidBy: p.discountPaidBy,
          unit: p.unit,
          images: p.images.length ? p.images : p.image ? [p.image] : [],
          calories: p.calories,
          active: p.active,
          sortOrder: p.sortOrder,
          appPercent: p.appPercent,
          optionGroups: groups
            .filter((g) => g.productId === p.id)
            .map((g) => ({
              title: g.title,
              required: g.required,
              maxChoices: g.maxChoices,
              options: options.filter((o) => o.groupId === g.id).map((o) => ({ name: o.name, priceDelta: o.priceDelta })),
            })),
          ingredients: ingredients.filter((i) => i.productId === p.id).map((i) => i.name),
        }),
      ),
    };
  }
}

/** Each category after its parent, keeping the sort order among siblings. */
function parentsFirst<T extends { id: number; parentId: number | null }>(rows: T[]): T[] {
  const out: T[] = [];
  const add = (parentId: number | null) => {
    for (const row of rows) {
      if (row.parentId !== parentId || out.includes(row)) continue;
      out.push(row);
      add(row.id);
    }
  };
  add(null);
  // A parent from another store (never expected) would orphan rows: keep them at the end.
  for (const row of rows) if (!out.includes(row)) out.push(row);
  return out;
}
