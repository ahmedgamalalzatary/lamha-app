import { BadRequestException, HttpStatus, Injectable } from '@nestjs/common';
import { type AdminHomeSection, type AdminProduct, type AdminStore, type Category, type CreatedStore, type Cuisine, type HomeTile, imagesAfter, type LatLng, type OptionGroup, type Product, type ProductImagesRow, type ProductOptionsInput, type Vertical } from '@tawsela/shared';
import { ApiException } from '../../common/api-exception.js';
import { AddressesService } from '../addresses/addresses.service.js';
import { hashPassword } from '../auth/password.js';
import { generatePassword } from '../users/generated-password.js';
import { toStaffAccount } from '../users/staff-account.js';
import { UsersRepository } from '../users/users.repository.js';
import { cuisines as cuisinesTable, type HomeSectionRow, homeSections as homeSectionsTable, type HomeTileRow, homeTiles as homeTilesTable, storeCategories as storeCategoriesTable, type StoreRow, type Tx } from '@tawsela/db';
import { CatalogRepository } from './catalog.repository.js';
import { StoreDeliverySwitch } from './store-delivery.js';
import { toProduct } from './store-view.js';
import type {
  CategoryDto,
  CreateProductDto,
  CreateStoreDto,
  HomeSectionDto,
  HomeTileDto,
  NamedImageDto,
  UpdateCategoryDto,
  UpdateHomeSectionDto,
  UpdateHomeTileDto,
  UpdateNamedImageDto,
  UpdateProductDto,
  UpdateStoreDto,
} from './dto/catalog.dto.js';
import { toCategory, toCuisine, toHomeTile, toStoreInput, storeIsOpen } from './store-view.js';

const notFound = (what: string) => new ApiException(HttpStatus.NOT_FOUND, 'NOT_FOUND', `No ${what} has this id`);

/** The store's location as its columns: left out keeps it, null clears it. */
const spot = (location: LatLng | null | undefined) =>
  location === undefined ? {} : { lat: location?.lat ?? null, lng: location?.lng ?? null };

/**
 * The admin's catalog (contract §11 الموردين, المنتجات والكتالوج; §1.1 A6, A10–A12). Making a store
 * also makes its partner account, with a generated password shown once (§2).
 */
@Injectable()
export class AdminCatalogService {
  constructor(
    private readonly catalog: CatalogRepository,
    private readonly users: UsersRepository,
    private readonly addresses: AddressesService,
    private readonly delivery: StoreDeliverySwitch,
  ) {}

  // Stores

  async listStores(meId: number, vertical?: Vertical): Promise<AdminStore[]> {
    return this.toAdminStores(await this.catalog.listStores({ vertical }), meId);
  }

  async getStore(meId: number, id: number): Promise<AdminStore> {
    const [store] = await this.toAdminStores([await this.storeOrThrow(id)], meId);
    return store!;
  }

  async createStore(meId: number, body: CreateStoreDto): Promise<CreatedStore> {
    const { partner, cuisineIds, location, ...fields } = body;
    if (await this.users.phoneInUse(partner.phone)) {
      throw new ApiException(HttpStatus.CONFLICT, 'PHONE_TAKEN', 'This phone already has an account');
    }
    await this.assertCuisines(cuisineIds);
    if (fields.zoneId != null) await this.addresses.assertZone(fields.zoneId);
    const password = generatePassword();
    const { storeId, partnerId } = await this.catalog.createStoreWithPartner({ ...fields, ...spot(location) }, cuisineIds, {
      role: 'partner',
      phone: partner.phone,
      firstName: partner.firstName,
      lastName: partner.lastName ?? '',
      passwordHash: await hashPassword(password),
    });
    const account = toStaffAccount((await this.users.findLiveById(partnerId))!, meId);
    return { store: await this.getStore(meId, storeId), partner: { account, password } };
  }

  async updateStore(meId: number, id: number, body: UpdateStoreDto): Promise<AdminStore> {
    const was = await this.storeOrThrow(id);
    const { cuisineIds, location, ...fields } = body;
    if (cuisineIds) await this.assertCuisines(cuisineIds);
    if (fields.zoneId != null) await this.addresses.assertZone(fields.zoneId);
    await this.catalog.updateStore(id, { ...fields, ...spot(location) }, cuisineIds);
    await this.delivery.changed(id, was.deliveredBy, fields.deliveredBy ?? was.deliveredBy);
    return this.getStore(meId, id);
  }

  private async toAdminStores(rows: StoreRow[], meId: number): Promise<AdminStore[]> {
    const ids = rows.map((r) => r.id);
    const [cuisineIds, productCounts, partners] = await Promise.all([
      this.catalog.cuisineIdsOf(ids),
      this.catalog.productCountsOf(ids),
      this.users.listLivePartnersOf(ids),
    ]);
    const now = new Date();
    return rows.map((row) => ({
      ...toStoreInput(row, cuisineIds.get(row.id) ?? []),
      id: row.id,
      isOpen: storeIsOpen(row, now),
      busyMinutes: row.busyMinutes,
      partners: partners.filter((p) => p.storeId === row.id).map((p) => toStaffAccount(p, meId)),
      productCount: productCounts.get(row.id) ?? 0,
      createdAt: row.createdAt.toISOString(),
    }));
  }

  private async storeOrThrow(id: number): Promise<StoreRow> {
    const row = await this.catalog.findStore(id);
    if (!row) throw notFound('store');
    return row;
  }

  private async assertCuisines(ids: number[]): Promise<void> {
    if ((await this.catalog.countCuisines(ids)) !== ids.length) throw notFound('cuisine');
  }

  // Categories

  async listCategories(storeId: number): Promise<Category[]> {
    await this.storeOrThrow(storeId);
    const [rows, counts] = await Promise.all([this.catalog.listCategories(storeId), this.catalog.categoryCounts(storeId)]);
    return rows.map((r) => toCategory(r, counts.get(r.id) ?? 0));
  }

  // Changes to one store's categories run one at a time (its store row is locked), so two of them at
  // the same moment cannot pass each other's checks: no loops, no sub-category of a deleted category.

  async createCategory(storeId: number, body: CategoryDto): Promise<Category> {
    await this.storeOrThrow(storeId);
    const id = await this.catalog.withStoreLocked(storeId, async (tx) => {
      if (body.parentId != null) await this.assertParent(storeId, body.parentId, tx);
      return this.catalog.createCategory(storeId, body, tx);
    });
    return this.category(id);
  }

  async updateCategory(id: number, body: UpdateCategoryDto): Promise<Category> {
    const { storeId } = await this.categoryOrThrow(id);
    await this.catalog.withStoreLocked(storeId, async (tx) => {
      if (body.parentId != null) {
        if (body.parentId === id || (await this.catalog.countSubcategories(id, tx))) throw depthError();
        await this.assertParent(storeId, body.parentId, tx);
      }
      await this.catalog.updateCategory(id, body, tx);
    });
    return this.category(id);
  }

  async deleteCategory(id: number): Promise<void> {
    const { storeId } = await this.categoryOrThrow(id);
    const notEmpty = () => new ApiException(HttpStatus.CONFLICT, 'CATEGORY_NOT_EMPTY', 'Move or delete its products and sub-categories first');
    await this.catalog
      .withStoreLocked(storeId, async (tx) => {
        if ((await this.catalog.categoryCounts(storeId, false, tx)).get(id) || (await this.catalog.countSubcategories(id, tx))) throw notEmpty();
        await this.catalog.deleteCategory(id, tx);
      })
      .catch((err: unknown) => {
        // A product added at that moment still holds the category (its key refuses the delete).
        throw isForeignKeyRefusal(err) ? notEmpty() : err;
      });
  }

  /** A main category of the same store: sub-categories are one level deep (§8.4). */
  private async assertParent(storeId: number, parentId: number, tx?: Tx): Promise<void> {
    const parent = await this.catalog.findCategory(parentId, tx);
    if (!parent) throw notFound('category');
    if (parent.storeId !== storeId) {
      throw new ApiException(HttpStatus.BAD_REQUEST, 'CATEGORY_OTHER_STORE', 'That category belongs to another store');
    }
    if (parent.parentId !== null) throw depthError();
  }

  async orderCategories(storeId: number, ids: number[]): Promise<Category[]> {
    const rows = await this.catalog.listCategories(storeId);
    assertSameIds(
      rows.map((r) => r.id),
      ids,
    );
    await this.catalog.setOrder(storeCategoriesTable, ids);
    return this.listCategories(storeId);
  }

  private async category(id: number): Promise<Category> {
    const row = (await this.catalog.findCategory(id))!;
    return toCategory(row, (await this.catalog.categoryCounts(row.storeId)).get(id) ?? 0);
  }

  private async categoryOrThrow(id: number) {
    const row = await this.catalog.findCategory(id);
    if (!row) throw notFound('category');
    return row;
  }

  // Products

  async listProducts(storeId: number): Promise<Product[]> {
    await this.storeOrThrow(storeId);
    return this.catalog.withChoices(await this.catalog.listProducts(storeId));
  }

  async listInactiveProducts(): Promise<AdminProduct[]> {
    const rows = await this.catalog.listInactiveProducts();
    const products = await this.catalog.withChoices(rows.map((r) => r.product));
    return rows.map((r, i) => ({ ...products[i]!, storeName: r.storeName, categoryName: r.categoryName }));
  }

  /** D18 صور المنتجات: every product's photos; `missing` keeps those with none. */
  async listProductImages(storeId?: number, missing = false): Promise<ProductImagesRow[]> {
    const rows = await this.catalog.listProductImages(storeId);
    return rows
      .map(({ product, storeName, categoryName }) => ({
        id: product.id,
        name: product.name,
        storeId: product.storeId,
        storeName,
        categoryName,
        active: product.active,
        images: toProduct(product).images,
      }))
      .filter((r) => !missing || r.images.length === 0);
  }

  async createProduct(storeId: number, body: CreateProductDto): Promise<Product> {
    await this.storeOrThrow(storeId);
    await this.assertCategoryOf(storeId, body.categoryId);
    const { optionGroups, ingredients, images: _images, ...fields } = body;
    assertGroups(optionGroups);
    // D18: the list and the main photo (its first) are saved together.
    const images = imagesAfter([], body) ?? [];
    const id = await this.catalog.createProduct({ ...fields, storeId, images, image: images[0] ?? null }, { optionGroups, ingredients });
    return this.product(id);
  }

  async updateProduct(id: number, body: UpdateProductDto): Promise<Product> {
    const row = await this.catalog.findProduct(id);
    if (!row) throw notFound('product');
    if (body.categoryId !== undefined) await this.assertCategoryOf(row.storeId, body.categoryId);
    const { optionGroups, ingredients, images: _images, ...fields } = body;
    assertGroups(optionGroups);
    const images = imagesAfter(toProduct(row).images, body);
    if (images) Object.assign(fields, { images, image: images[0] ?? null });
    // The dashboard sends the choices on every save; rewriting unchanged ones would give them new
    // ids, and carts point at those ids.
    const [current] = await this.catalog.withChoices([row]);
    const keepGroups = optionGroups && sameGroups(current!.optionGroups, optionGroups);
    const keepIngredients = ingredients && sameList(current!.ingredients.map((i) => i.name), ingredients);
    await this.catalog.updateProduct(id, fields, {
      optionGroups: keepGroups ? undefined : optionGroups,
      ingredients: keepIngredients ? undefined : ingredients,
    });
    return this.product(id);
  }

  private async product(id: number): Promise<Product> {
    const [product] = await this.catalog.withChoices([(await this.catalog.findProduct(id))!]);
    return product!;
  }

  async deleteProduct(id: number): Promise<void> {
    if (!(await this.catalog.findProduct(id))) throw notFound('product');
    await this.catalog.deleteProduct(id);
  }

  private async assertCategoryOf(storeId: number, categoryId: number): Promise<void> {
    const category = await this.catalog.findCategory(categoryId);
    if (!category) throw notFound('category');
    if (category.storeId !== storeId) {
      throw new ApiException(HttpStatus.BAD_REQUEST, 'CATEGORY_OTHER_STORE', 'That category belongs to another store');
    }
  }

  // Cuisines

  async listCuisines(): Promise<Cuisine[]> {
    return (await this.catalog.listCuisines()).map(toCuisine);
  }

  async createCuisine(body: NamedImageDto): Promise<Cuisine> {
    return toCuisine((await this.catalog.findCuisine(await this.catalog.createCuisine(body)))!);
  }

  async updateCuisine(id: number, body: UpdateNamedImageDto): Promise<Cuisine> {
    if (!(await this.catalog.findCuisine(id))) throw notFound('cuisine');
    await this.catalog.updateCuisine(id, body);
    return toCuisine((await this.catalog.findCuisine(id))!);
  }

  async deleteCuisine(id: number): Promise<void> {
    if (!(await this.catalog.findCuisine(id))) throw notFound('cuisine');
    await this.catalog.deleteCuisine(id);
  }

  async orderCuisines(ids: number[]): Promise<Cuisine[]> {
    assertSameIds(
      (await this.catalog.listCuisines()).map((r) => r.id),
      ids,
    );
    await this.catalog.setOrder(cuisinesTable, ids);
    return this.listCuisines();
  }

  // Home tiles

  async listHomeTiles(): Promise<HomeTile[]> {
    const rows = await this.catalog.listHomeTiles();
    const storeIds = await this.catalog.homeTileStoreIds(rows.map((r) => r.id));
    return rows.map((r) => toHomeTile(r, storeIds.get(r.id) ?? []));
  }

  async createHomeTile(body: HomeTileDto): Promise<HomeTile> {
    const target = await this.tileTarget(body.targetVertical ?? null, body.targetStoreId ?? null);
    const storeIds = body.storeIds ?? [];
    await this.tileStoresOrThrow(target.targetVertical, storeIds);
    const id = await this.catalog.createHomeTile({ label: body.label, image: body.image ?? null, badge: body.badge ?? null, row: body.row, ...target }, storeIds);
    return this.tileView(id);
  }

  async updateHomeTile(id: number, body: UpdateHomeTileDto): Promise<HomeTile> {
    const row = await this.tileOrThrow(id);
    const { targetVertical, targetStoreId, storeIds: picked, ...rest } = body;
    const values: Partial<HomeTileRow> = { ...rest };
    if (targetVertical !== undefined || targetStoreId !== undefined) {
      Object.assign(
        values,
        await this.tileTarget(
          targetVertical === undefined ? row.targetVertical : targetVertical,
          targetStoreId === undefined ? row.targetStoreId : targetStoreId,
        ),
      );
    }
    const vertical = values.targetVertical === undefined ? row.targetVertical : values.targetVertical;
    // Picks belong to the type they were made for: another target without new ones starts with none.
    const storeIds = picked ?? (vertical === row.targetVertical ? undefined : []);
    if (storeIds) await this.tileStoresOrThrow(vertical, storeIds);
    await this.catalog.updateHomeTile(id, values, storeIds);
    return this.tileView(id);
  }

  async deleteHomeTile(id: number): Promise<void> {
    await this.tileOrThrow(id);
    await this.catalog.deleteHomeTile(id);
  }

  /** The new order of the tiles of both rows; each row keeps its own sequence. */
  async orderHomeTiles(ids: number[]): Promise<HomeTile[]> {
    assertSameIds(
      (await this.catalog.listHomeTiles()).map((r) => r.id),
      ids,
    );
    await this.catalog.setOrder(homeTilesTable, ids);
    return this.listHomeTiles();
  }

  // Home sections (L1 #2)

  async listHomeSections(): Promise<AdminHomeSection[]> {
    const rows = await this.catalog.listHomeSections();
    const storeIds = await this.catalog.homeSectionStoreIds(rows.map((r) => r.id));
    return rows.map((r) => toAdminSection(r, storeIds.get(r.id) ?? []));
  }

  async createHomeSection(body: HomeSectionDto): Promise<AdminHomeSection> {
    await this.storesOrThrow(body.storeIds);
    const { storeIds, ...values } = body;
    const id = await this.catalog.createHomeSection({ ...values, image: values.image ?? null }, storeIds);
    return this.sectionView(id);
  }

  async updateHomeSection(id: number, body: UpdateHomeSectionDto): Promise<AdminHomeSection> {
    await this.sectionOrThrow(id);
    const { storeIds, ...values } = body;
    if (storeIds) await this.storesOrThrow(storeIds);
    await this.catalog.updateHomeSection(id, values, storeIds);
    return this.sectionView(id);
  }

  async deleteHomeSection(id: number): Promise<void> {
    await this.sectionOrThrow(id);
    await this.catalog.deleteHomeSection(id);
  }

  async orderHomeSections(ids: number[]): Promise<AdminHomeSection[]> {
    assertSameIds(
      (await this.catalog.listHomeSections()).map((r) => r.id),
      ids,
    );
    await this.catalog.setOrder(homeSectionsTable, ids);
    return this.listHomeSections();
  }

  private async sectionView(id: number): Promise<AdminHomeSection> {
    // Another admin may have deleted it meanwhile: NOT_FOUND, not a crash.
    const row = await this.sectionOrThrow(id);
    return toAdminSection(row, (await this.catalog.homeSectionStoreIds([id])).get(id) ?? []);
  }

  private async sectionOrThrow(id: number): Promise<HomeSectionRow> {
    const row = await this.catalog.findHomeSection(id);
    if (!row) throw notFound('home section');
    return row;
  }

  private async storesOrThrow(ids: number[]): Promise<void> {
    for (const id of ids) await this.storeOrThrow(id);
  }

  /** A tile opens exactly one vertical or one existing store (§8.2). */
  private async tileTarget(targetVertical: Vertical | null, targetStoreId: number | null) {
    if ((targetVertical === null) === (targetStoreId === null)) {
      throw new ApiException(HttpStatus.BAD_REQUEST, 'TILE_TARGET', 'Set either targetVertical or targetStoreId');
    }
    if (targetStoreId !== null) await this.storeOrThrow(targetStoreId);
    return { targetVertical, targetStoreId };
  }

  /** A tile's picked stores exist and are all of the type it opens; one store, or "اطلب دليفري", has none. */
  private async tileStoresOrThrow(vertical: Vertical | null, storeIds: number[]): Promise<void> {
    if (!storeIds.length) return;
    const found = await this.catalog.listStores({ ids: storeIds });
    if (found.length !== storeIds.length) throw notFound('store');
    if (vertical === null || vertical === 'courier' || found.some((s) => s.vertical !== vertical)) {
      throw new ApiException(HttpStatus.BAD_REQUEST, 'TILE_STORES', 'The picked stores must be of the type the tile opens');
    }
  }

  private async tileView(id: number): Promise<HomeTile> {
    const row = await this.tileOrThrow(id);
    return toHomeTile(row, (await this.catalog.homeTileStoreIds([id])).get(id) ?? []);
  }

  private async tileOrThrow(id: number): Promise<HomeTileRow> {
    const row = await this.catalog.findHomeTile(id);
    if (!row) throw notFound('home tile');
    return row;
  }
}

const depthError = () => new ApiException(HttpStatus.BAD_REQUEST, 'CATEGORY_DEPTH', 'Sub-categories are one level deep');

/** MySQL's 1451: a row another row still points at (drizzle keeps the driver's error as the cause). */
function isForeignKeyRefusal(err: unknown): boolean {
  const errno = (e: unknown) => (e as { errno?: number } | undefined)?.errno;
  return errno(err) === 1451 || errno((err as { cause?: unknown } | undefined)?.cause) === 1451;
}

/** A group can never ask for more choices than it has rows. */
const sameList = (a: unknown[], b: unknown[]) => JSON.stringify(a) === JSON.stringify(b);

/** Whether the sent option groups are the stored ones, in the same order. */
function sameGroups(stored: OptionGroup[], sent: ProductOptionsInput['optionGroups']): boolean {
  const shape = (groups: ProductOptionsInput['optionGroups']) =>
    groups.map((g) => ({ t: g.title, r: g.required, m: g.maxChoices, o: g.options.map((o) => [o.name, Number(o.priceDelta)]) }));
  return sameList(shape(stored), shape(sent));
}

function assertGroups(groups: { maxChoices: number; options: unknown[] }[] | undefined): void {
  if (groups?.some((g) => g.maxChoices > g.options.length)) {
    throw new ApiException(HttpStatus.BAD_REQUEST, 'OPTION_GROUP', 'maxChoices is more than the group has options');
  }
}

/** A new order must name every row of the list exactly once. */
function assertSameIds(existing: number[], ids: number[]): void {
  const want = [...existing].sort((a, b) => a - b).join(',');
  const got = [...ids].sort((a, b) => a - b).join(',');
  if (want !== got) throw new BadRequestException('ids must list every row of the list exactly once');
}

const toAdminSection = (row: HomeSectionRow, storeIds: number[]): AdminHomeSection => ({
  id: row.id,
  title: row.title,
  image: row.image,
  background: row.background,
  ink: row.ink,
  sortOrder: row.sortOrder,
  storeIds,
});
