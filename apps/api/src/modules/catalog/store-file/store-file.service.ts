import { createHash } from 'node:crypto';
import { BadRequestException, HttpStatus, Injectable } from '@nestjs/common';
import {
  sortStoreFileProblems,
  STORE_FILE_FIELDS,
  STORE_FILE_SHEETS,
  type StoreFileDiff,
  storeFileDiff,
  type StoreFilePreview,
  type StoreFileProblem,
  type StoreSnapshot,
  type StoreSnapshotCategory,
  type StoreSnapshotProduct,
  type StoreSnapshotStore,
  storeSnapshotProblems,
  storeSnapshotShapeProblem,
} from '@tawsela/shared';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { ApiException } from '../../../common/api-exception.js';
import { type Db, InjectDb } from '../../../core/db/db.module.js';
import { zones, carts, type Tx, cuisines, productIngredients, productOptionGroups, productOptions, products, storeCategories, storeCuisines, stores } from '@tawsela/db';
import { AuditService } from '../../audit/audit.service.js';
import { UploadsService } from '../../uploads/uploads.service.js';
import { CatalogRepository } from '../catalog.repository.js';
import { StoreDeliverySwitch } from '../store-delivery.js';
import { ImageFetcher, ImageFetchError } from './image-fetcher.js';
import { StagedImages } from './staged-images.js';

/** "09:00:00" → "09:00". */
const hhmm = (time: string) => time.slice(0, 5);
const LINK = /^https?:\/\//;
const NUMBER_KEY = /^\d+$/;
const S = STORE_FILE_SHEETS;

/** The choices as the product form compares them: unchanged ones are not rewritten, so carts keep their ids. */
const choicesShape = (p: Pick<StoreSnapshotProduct, 'optionGroups' | 'ingredients'>) =>
  JSON.stringify([p.optionGroups.map((g) => [g.title, g.required, g.maxChoices, g.options.map((o) => [o.name, o.priceDelta])]), p.ingredients]);

/** What the file names that the database must know: the zone and the cuisines, by name. */
export interface Names {
  zoneId: number | null;
  cuisineIds: number[];
}

/** Photo downloads run together: most of each one is waiting for the other site. */
const DOWNLOADS_AT_ONCE = 8;
/** Up to this many dead links never stop a file, however few it has. */
const DEAD_LINKS_ALLOWED = 20;

/** Each new image link of a file, with the rows it is on. */
type ImageLinks = Map<string, { sheet: string; row: number }[]>;

/** A checked file, ready for `apply`. */
export interface PreparedFile {
  next: StoreSnapshot;
  current: StoreSnapshot;
  diff: StoreFileDiff;
  names: Names;
  hash: string;
  links: ImageLinks;
}

export interface ImportProgress {
  /** Called after each link, downloaded or dead, with how many are done. */
  photo: (done: number) => void;
  /** The photos are done; the store is being written. */
  saving: () => void;
}

/**
 * تحميل ورفع بيانات المتجر (item 16): the whole store as one snapshot (the dashboard's .xlsx/.csv),
 * and a file back: a preview of what it adds, changes and deletes, then all of it in one save. Rows
 * are keyed by their ids; a category comes after its parent, products in the categories' order.
 */
@Injectable()
export class StoreFileService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly catalog: CatalogRepository,
    private readonly uploads: UploadsService,
    private readonly staged: StagedImages,
    private readonly images: ImageFetcher,
    private readonly audit: AuditService,
    private readonly delivery: StoreDeliverySwitch,
  ) {}

  async snapshot(storeId: number, db: Db | Tx = this.db): Promise<StoreSnapshot> {
    const [row] = await db.select({ store: stores, zone: zones.name }).from(stores).leftJoin(zones, eq(zones.id, stores.zoneId)).where(eq(stores.id, storeId));
    if (!row) throw new ApiException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'No store has this id');
    const s = row.store;
    const cuisineRows = await db
      .select({ name: cuisines.name })
      .from(storeCuisines)
      .innerJoin(cuisines, eq(cuisines.id, storeCuisines.cuisineId))
      .where(eq(storeCuisines.storeId, storeId))
      .orderBy(asc(cuisines.sortOrder), asc(cuisines.id));
    const categoryRows = await db.select().from(storeCategories).where(eq(storeCategories.storeId, storeId)).orderBy(asc(storeCategories.sortOrder), asc(storeCategories.id));
    const categories = parentsFirst(categoryRows);
    const position = new Map(categories.map((c, i) => [c.id, i]));
    const productRows = (await db.select().from(products).where(eq(products.storeId, storeId))).sort(
      (a, b) => (position.get(a.categoryId) ?? 0) - (position.get(b.categoryId) ?? 0) || a.sortOrder - b.sortOrder || a.id - b.id,
    );
    const ids = productRows.map((p) => p.id);
    const groups = ids.length ? await db.select().from(productOptionGroups).where(inArray(productOptionGroups.productId, ids)).orderBy(asc(productOptionGroups.sortOrder), asc(productOptionGroups.id)) : [];
    const groupIds = groups.map((g) => g.id);
    const options = groupIds.length ? await db.select().from(productOptions).where(inArray(productOptions.groupId, groupIds)).orderBy(asc(productOptions.sortOrder), asc(productOptions.id)) : [];
    const ingredients = ids.length ? await db.select().from(productIngredients).where(inArray(productIngredients.productId, ids)).orderBy(asc(productIngredients.sortOrder), asc(productIngredients.id)) : [];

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
        addressText: s.addressText,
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

  /** What the file would change, its problems by sheet and row, and the hash the save must send back. */
  async preview(storeId: number, body: unknown): Promise<StoreFilePreview> {
    const next = this.assertShape(body);
    const current = await this.snapshot(storeId);
    const { diff, problems } = await this.check(current, next);
    return { diff, problems, hash: hashOf(current, next) };
  }

  /**
   * The file ready to save: refused when the store changed since the preview (409 STORE_FILE_CHANGED)
   * or the file has problems (422 STORE_FILE_INVALID with them).
   */
  async prepare(storeId: number, body: unknown, hash: string): Promise<PreparedFile> {
    const next = this.assertShape(body);
    const current = await this.snapshot(storeId);
    if (hashOf(current, next) !== hash) throw changed();
    const { diff, problems, names } = await this.check(current, next);
    if (problems.length) throw invalid(problems);
    return { next, current, diff, names, hash, links: newLinks(next) };
  }

  /**
   * Saves a prepared file. New image links are downloaded first; then the store, its cuisines,
   * categories, products and their choices change in one save, or nothing does. Gives the links that
   * did not work, one per row: their rows are saved without them.
   */
  async apply(adminId: number, storeId: number, file: PreparedFile, progress: ImportProgress): Promise<StoreFileProblem[]> {
    const { next, current, diff, names, hash, links } = file;
    const dead = await this.downloadImages(storeId, links, progress);
    progress.saving();
    const published = new Map<string, string>();
    try {
      for (const link of links.keys()) if (!dead.has(link)) published.set(link, await this.staged.publish(storeId, link));
      await this.catalog.withStoreLocked(storeId, async (tx) => {
        // Another save between the check and the lock is a changed store too.
        if (hashOf(await this.snapshot(storeId, tx), next) !== hash) throw changed();
        await this.save(tx, storeId, current, withImages(current, next, published, dead), names);
      });
    } catch (err) {
      await Promise.all([...published.values()].map((path) => this.uploads.remove(path)));
      throw err;
    }
    // Saved already: photos left behind here only wait for the hourly sweep.
    await this.staged.clear(storeId).catch(() => undefined);
    await this.delivery.changed(storeId, current.store.deliveredBy, next.store.deliveredBy);
    await this.audit.record(adminId, 'store.import', { type: 'store', id: storeId, name: next.store.name }, {
      adds: diff.adds,
      changes: diff.changes,
      deletes: diff.deletes,
      store: diff.store,
      categories: diff.categories,
      products: diff.products,
    });
    return deadRows(links, dead);
  }

  private assertShape(body: unknown): StoreSnapshot {
    const problem = storeSnapshotShapeProblem(body);
    if (problem) throw new BadRequestException(`snapshot.${problem} has the wrong type`);
    return body as StoreSnapshot;
  }

  /** The file's own rules, the numbers this store has, and the zone and cuisines by name. */
  private async check(current: StoreSnapshot, next: StoreSnapshot): Promise<{ diff: StoreFileDiff; problems: StoreFileProblem[]; names: Names }> {
    const diff = storeFileDiff(current, next);
    const problems = [...storeSnapshotProblems(next), ...diff.problems];
    const zoneRow = STORE_FILE_FIELDS.findIndex((f) => f.key === 'zone') + 2;
    let zoneId: number | null = null;
    if (next.store.zone) {
      const [zone] = await this.db.select({ id: zones.id }).from(zones).where(eq(zones.name, next.store.zone.trim())).orderBy(asc(zones.id)).limit(1);
      if (zone) zoneId = zone.id;
      else problems.push({ sheet: S.store.name, row: zoneRow, message: `المنطقة «${next.store.zone}» مش موجودة` });
    }
    const known = next.cuisines.length ? await this.db.select({ id: cuisines.id, name: cuisines.name }).from(cuisines).where(inArray(cuisines.name, next.cuisines)) : [];
    const cuisineIds: number[] = [];
    for (const name of next.cuisines) {
      const row = known.find((c) => c.name === name);
      if (row) cuisineIds.push(row.id);
      else problems.push({ sheet: S.cuisines.name, row: null, message: `نوع الأكل «${name}» مش موجود في القائمة` });
    }
    return { diff, problems: sortStoreFileProblems(problems), names: { zoneId, cuisineIds } };
  }

  /**
   * Downloads the links not downloaded by an earlier try, several at a time. Gives each dead link with
   * why; when most of them are dead the fault is hardly the links', and nothing is saved.
   */
  private async downloadImages(storeId: number, links: ImageLinks, progress: ImportProgress): Promise<Map<string, string>> {
    const dead = new Map<string, string>();
    const queue = [...links.keys()];
    let done = 0;
    const worker = async () => {
      for (let link = queue.shift(); link !== undefined; link = queue.shift()) {
        if (!(await this.staged.has(storeId, link))) {
          const why = await this.download(storeId, link);
          if (why !== null) dead.set(link, why);
        }
        progress.photo(++done);
      }
    };
    try {
      await Promise.all(Array.from({ length: DOWNLOADS_AT_ONCE }, worker));
    } catch (err) {
      queue.length = 0; // The others stop after the link in hand.
      throw err;
    }
    if (dead.size > DEAD_LINKS_ALLOWED && dead.size * 2 > links.size) {
      const message = `${dead.size} صورة من ${links.size} متحملتش، فمتحفظش حاجة. جرّب تاني بعد شوية، أو صلّح الروابط`;
      throw invalid([{ sheet: S.products.name, row: null, message }, ...deadRows(links, dead)]);
    }
    return dead;
  }

  /** One link into the store's staged photos: null, or why it is dead. */
  private async download(storeId: number, link: string): Promise<string | null> {
    let image: Buffer;
    try {
      image = await this.images.fetch(link).catch((err: unknown) => {
        if (err instanceof ImageFetchError && !err.temporary) throw err;
        return this.images.fetch(link);
      });
    } catch (err) {
      return err instanceof ImageFetchError ? err.message : 'الموقع مردّش';
    }
    try {
      await this.staged.put(storeId, link, image);
      return null;
    } catch (err) {
      // Not a photo is the link's fault; a full disk is not.
      if (err instanceof ApiException) return 'الملف مش صورة نقدر نقراها';
      throw err;
    }
  }

  /**
   * Writes `next` over the store, which is `current` now, inside the caller's save (the upload, and
   * item 17's copy into a new store). The zone and cuisines come by id; `next`'s images are paths.
   */
  async save(tx: Tx, storeId: number, current: StoreSnapshot, next: StoreSnapshot, names: Names): Promise<void> {
    const st = next.store;
    await tx.update(stores).set({ ...storeColumns(st), zoneId: names.zoneId }).where(eq(stores.id, storeId));
    // As the store form: no cart keeps pickup at a store without it.
    if (!st.pickupAllowed || !current.store.pickupAllowed) {
      await tx.update(carts).set({ mode: 'delivery' }).where(and(eq(carts.storeId, storeId), eq(carts.mode, 'pickup')));
    }
    await tx.delete(storeCuisines).where(eq(storeCuisines.storeId, storeId));
    if (names.cuisineIds.length) await tx.insert(storeCuisines).values(names.cuisineIds.map((cuisineId) => ({ storeId, cuisineId })));

    // Categories: the store's own numbers stay; new rows get ids; then every parent is set.
    const existing = new Set(current.categories.map((c) => c.key));
    const categoryIds = new Map<string, number>();
    for (const c of next.categories) {
      const values = { name: c.name, image: c.image, sortOrder: c.sortOrder, appPercent: c.appPercent };
      if (c.key !== null && existing.has(c.key) && NUMBER_KEY.test(c.key)) {
        await tx.update(storeCategories).set(values).where(eq(storeCategories.id, Number(c.key)));
        categoryIds.set(c.key, Number(c.key));
      } else {
        const [row] = await tx
          .insert(storeCategories)
          .values({ ...values, storeId })
          .$returningId();
        if (c.key !== null) categoryIds.set(c.key, row!.id);
      }
    }
    for (const c of next.categories) {
      if (c.key === null) continue;
      await tx
        .update(storeCategories)
        .set({ parentId: c.parent === null ? null : categoryIds.get(c.parent)! })
        .where(eq(storeCategories.id, categoryIds.get(c.key)!));
    }

    // Products: the same; choices are rewritten only when they changed (carts point at their ids).
    const before = new Map(current.products.map((p) => [p.key, p]));
    const keptProducts = new Set<number>();
    for (const p of next.products) {
      const images = p.images;
      const values = {
        categoryId: categoryIds.get(p.category)!,
        name: p.name,
        description: p.description,
        price: p.price,
        oldPrice: p.oldPrice,
        discountPaidBy: p.discountPaidBy,
        unit: p.unit,
        images,
        image: images[0] ?? null,
        calories: p.calories,
        active: p.active,
        sortOrder: p.sortOrder,
        appPercent: p.appPercent,
      };
      const old = p.key === null ? undefined : before.get(p.key);
      if (old) {
        const id = Number(p.key);
        keptProducts.add(id);
        await tx.update(products).set(values).where(eq(products.id, id));
        if (choicesShape(old) !== choicesShape(p)) await this.catalog.replaceChoices(tx, id, { optionGroups: p.optionGroups, ingredients: p.ingredients });
      } else {
        const [row] = await tx
          .insert(products)
          .values({ ...values, storeId })
          .$returningId();
        await this.catalog.replaceChoices(tx, row!.id, { optionGroups: p.optionGroups, ingredients: p.ingredients });
      }
    }
    const goneProducts = current.products.map((p) => Number(p.key)).filter((id) => !keptProducts.has(id));
    if (goneProducts.length) await tx.delete(products).where(inArray(products.id, goneProducts));

    // Categories the file left out: sub-categories first, then their parents.
    const keptCategories = new Set(categoryIds.values());
    const goneCategories = current.categories.filter((c) => !keptCategories.has(Number(c.key))).sort((a, b) => (a.parent === null ? 1 : 0) - (b.parent === null ? 1 : 0));
    for (const c of goneCategories) await tx.delete(storeCategories).where(eq(storeCategories.id, Number(c.key)));
  }
}

const changed = () => new ApiException(HttpStatus.CONFLICT, 'STORE_FILE_CHANGED', 'The store changed since the preview; preview the file again');
const invalid = (problems: StoreFileProblem[]) => new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, 'STORE_FILE_INVALID', 'The file has problems; nothing was saved', { problems });

/** The store as it was previewed and the file sent: the save goes ahead only for the same two. */
const hashOf = (current: StoreSnapshot, next: StoreSnapshot) => createHash('sha256').update(JSON.stringify(current)).update('\n').update(JSON.stringify(next)).digest('hex');

/** Every new image link of the file, with each row it is on. */
function newLinks(next: StoreSnapshot): ImageLinks {
  const links: ImageLinks = new Map();
  const note = (link: string | null, sheet: string, row: number) => {
    if (!link || !LINK.test(link)) return;
    const rows = links.get(link);
    if (rows) rows.push({ sheet, row });
    else links.set(link, [{ sheet, row }]);
  };
  for (const key of ['logo', 'cover'] as const) note(next.store[key], S.store.name, STORE_FILE_FIELDS.findIndex((f) => f.key === key) + 2);
  next.categories.forEach((c, i) => note(c.image, S.categories.name, i + 2));
  next.products.forEach((p, i) => p.images.forEach((link) => note(link, S.products.name, i + 2)));
  return links;
}

const deadRows = (links: ImageLinks, dead: Map<string, string>): StoreFileProblem[] =>
  sortStoreFileProblems([...dead].flatMap(([link, why]) => links.get(link)!.map((place) => ({ ...place, message: `الصورة ${link}: ${why}` }))));

/** The file with each link replaced by its saved upload; a row left with no photo by dead links keeps the store's own. */
function withImages(current: StoreSnapshot, next: StoreSnapshot, published: Map<string, string>, dead: Map<string, string>): StoreSnapshot {
  const swap = (v: string | null, own: string | null | undefined) => (v === null ? null : dead.has(v) ? (own ?? null) : (published.get(v) ?? v));
  const categoryImages = new Map(current.categories.map((c) => [c.key, c.image]));
  const productImages = new Map(current.products.map((p) => [p.key, p.images]));
  return {
    ...next,
    store: { ...next.store, logo: swap(next.store.logo, current.store.logo), cover: swap(next.store.cover, current.store.cover) },
    categories: next.categories.map((c) => ({ ...c, image: swap(c.image, categoryImages.get(c.key)) })),
    products: next.products.map((p) => {
      const images = p.images.filter((v) => !dead.has(v)).map((v) => published.get(v) ?? v);
      return { ...p, images: images.length || !p.images.length ? images : (productImages.get(p.key) ?? []) };
    }),
  };
}

/** The store row's columns from the file (the zone by id, set beside it). */
function storeColumns(st: StoreSnapshotStore) {
  return {
    name: st.name,
    vertical: st.vertical,
    layout: st.layout,
    logo: st.logo,
    cover: st.cover,
    deliveryMinutes: st.deliveryMinutes,
    minimumOrder: st.minimumOrder,
    deliveredBy: st.deliveredBy,
    pickupAllowed: st.pickupAllowed,
    payoutOption: st.payoutOption,
    appPercent: st.appPercent,
    opensAt: st.opensAt,
    closesAt: st.closesAt,
    closedNow: st.closedNow,
    busyMinutes: st.busyMinutes,
    active: st.active,
    lat: st.lat,
    lng: st.lng,
    freeDeliveryFrom: st.freeDeliveryFrom,
    freeDeliveryPaidBy: st.freeDeliveryPaidBy,
    usesTiers: st.usesTiers,
    // Undefined (a file from before the field) leaves the column as it is.
    addressText: st.addressText,
  };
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
