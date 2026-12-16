import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseIntPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { allows } from '@tawsela/shared';
import type { AdminHomeBlock, AdminHomeSection, HomeTexts, AdminProduct, AdminStore, Category, CreatedStore, Cuisine, HomeTile, Product, ProductImagesRow } from '@tawsela/shared';
import { type AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { ApiException } from '../../common/api-exception.js';
import { AuditService } from '../audit/audit.service.js';
import { UsersRepository } from '../users/users.repository.js';
import { AdminCatalogService } from './admin-catalog.service.js';
import { HomeLayoutService } from './home-layout.service.js';
import {
  CategoryDto,
  CreateProductDto,
  CreateStoreDto,
  HomeLayoutDto,
  HomeSectionDto,
  HomeTextsDto,
  type OfferTileTextDto,
  HomeTileDto,
  NamedImageDto,
  OrderDto,
  ProductImagesQuery,
  StoreListQuery,
  UpdateCategoryDto,
  UpdateHomeSectionDto,
  UpdateHomeTileDto,
  UpdateNamedImageDto,
  UpdateProductDto,
  UpdateStoreDto,
} from './dto/catalog.dto.js';
import { LookupFor, Permission } from '../../common/decorators/permission.decorator.js';

/** Router for `/v1/admin/stores`, `/categories`, `/products`: الموردين and المنتجات والكتالوج. Admins only. */
@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin')
@Controller('admin')
export class AdminCatalogController {
  constructor(
    private readonly admin: AdminCatalogService,
    private readonly audit: AuditService,
    private readonly layout: HomeLayoutService,
    private readonly users: UsersRepository,
  ) {}

  /**
   * A1: a store's app percent and payment option are نسب التطبيق (stores.commissions), also from the
   * store form; the form sends them back unchanged, which needs nothing. True when the account holds
   * the key (or is the owner).
   */
  private async commissionsCheck(me: AuthUser, sent: { appPercent?: number | null; payoutOption?: string | null }, now: { appPercent: number | null; payoutOption: string | null }): Promise<boolean> {
    if (me.owner || allows({ owner: false, keys: await this.users.permissionsOf(me.id) }, ['stores.commissions'])) return true;
    const changes = (sent.appPercent !== undefined && sent.appPercent !== now.appPercent) || (sent.payoutOption !== undefined && sent.payoutOption !== now.payoutOption);
    if (!changes) return false;
    throw new ApiException(HttpStatus.FORBIDDEN, 'NO_PERMISSION', "Changing a store's app percent or payment option needs stores.commissions");
  }

  /** C1: switching a store onto or off the distance table needs pricing.tiers.stores; an unchanged value saves. */
  private async tiersCheck(me: AuthUser, sent: { usesTiers?: boolean }, now: { usesTiers: boolean }): Promise<boolean> {
    if (me.owner || allows({ owner: false, keys: await this.users.permissionsOf(me.id) }, ['pricing.tiers.stores'])) return true;
    if (sent.usesTiers === undefined || sent.usesTiers === now.usesTiers) return false;
    throw new ApiException(HttpStatus.FORBIDDEN, 'NO_PERMISSION', 'Switching a store onto or off the distance table needs pricing.tiers.stores');
  }

  @Get('stores')
  @LookupFor('stores')
  listStores(@CurrentUser() me: AuthUser, @Query() query: StoreListQuery): Promise<AdminStore[]> {
    return this.admin.listStores(me.id, query.vertical);
  }

  /** The store and its partner account; the generated password is in the answer, once. */
  @Post('stores')
  @Permission('stores.create')
  async createStore(@CurrentUser() me: AuthUser, @Body() body: CreateStoreDto): Promise<CreatedStore> {
    await this.commissionsCheck(me, body, { appPercent: null, payoutOption: null });
    await this.tiersCheck(me, body, { usesTiers: false });
    const created = await this.admin.createStore(me.id, body);
    const { partner, ...fields } = body;
    await this.audit.record(me.id, 'store.create', { type: 'store', id: created.store.id, name: created.store.name }, { ...fields, name: created.store.name });
    await this.audit.recordAccount(me.id, 'partner.create', created.partner.account.id, { phone: partner.phone, storeId: created.store.id });
    return created;
  }

  @Get('stores/:id')
  @Permission('stores.read')
  getStore(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number): Promise<AdminStore> {
    return this.admin.getStore(me.id, id);
  }

  /** Each save is recorded with the fields it sent (availability included: active, closedNow). */
  @Patch('stores/:id')
  @Permission('stores.update')
  async updateStore(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() body: UpdateStoreDto): Promise<AdminStore> {
    // Without the key the unchanged values are not written back: a change made meanwhile stays.
    const now = await this.admin.getStore(me.id, id);
    if (!(await this.commissionsCheck(me, body, now))) {
      delete body.appPercent;
      delete body.payoutOption;
    }
    if (!(await this.tiersCheck(me, body, now))) delete body.usesTiers;
    const store = await this.admin.updateStore(me.id, id, body);
    await this.audit.record(me.id, 'store.update', { type: 'store', id, name: store.name }, { ...body });
    return store;
  }

  @Get('stores/:id/categories')
  @LookupFor('storeProducts')
  listCategories(@Param('id', ParseIntPipe) id: number): Promise<Category[]> {
    return this.admin.listCategories(id);
  }

  @Post('stores/:id/categories')
  @Permission('products.create')
  createCategory(@Param('id', ParseIntPipe) id: number, @Body() body: CategoryDto): Promise<Category> {
    return this.admin.createCategory(id, body);
  }

  @Put('stores/:id/categories/order')
  @Permission('products.update')
  orderCategories(@Param('id', ParseIntPipe) id: number, @Body() body: OrderDto): Promise<Category[]> {
    return this.admin.orderCategories(id, body.ids);
  }

  @Patch('categories/:id')
  @Permission('products.update')
  updateCategory(@Param('id', ParseIntPipe) id: number, @Body() body: UpdateCategoryDto): Promise<Category> {
    return this.admin.updateCategory(id, body);
  }

  @Delete('categories/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Permission('products.delete')
  deleteCategory(@Param('id', ParseIntPipe) id: number): Promise<void> {
    return this.admin.deleteCategory(id);
  }

  @Get('stores/:id/products')
  @LookupFor('storeProducts')
  listProducts(@Param('id', ParseIntPipe) id: number): Promise<Product[]> {
    return this.admin.listProducts(id);
  }

  @Post('stores/:id/products')
  @Permission('products.create')
  createProduct(@Param('id', ParseIntPipe) id: number, @Body() body: CreateProductDto): Promise<Product> {
    return this.admin.createProduct(id, body);
  }

  /** منتجات غير فعالة (§11): every store's switched-off products. */
  @Get('products/inactive')
  @Permission('products.read')
  listInactiveProducts(): Promise<AdminProduct[]> {
    return this.admin.listInactiveProducts();
  }

  /** D18 صور المنتجات: every product's photos, by store and without a photo. */
  @Get('product-images')
  @Permission('products.read')
  listProductImages(@Query() query: ProductImagesQuery): Promise<ProductImagesRow[]> {
    return this.admin.listProductImages(query.storeId, query.missing === 'true');
  }

  @Patch('products/:id')
  @Permission('products.update')
  updateProduct(@Param('id', ParseIntPipe) id: number, @Body() body: UpdateProductDto): Promise<Product> {
    return this.admin.updateProduct(id, body);
  }

  @Delete('products/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Permission('products.delete')
  deleteProduct(@Param('id', ParseIntPipe) id: number): Promise<void> {
    return this.admin.deleteProduct(id);
  }

  @Get('cuisines')
  @LookupFor('cuisines')
  listCuisines(): Promise<Cuisine[]> {
    return this.admin.listCuisines();
  }

  @Post('cuisines')
  @Permission('cuisines.manage')
  createCuisine(@Body() body: NamedImageDto): Promise<Cuisine> {
    return this.admin.createCuisine(body);
  }

  @Put('cuisines/order')
  @Permission('cuisines.manage')
  orderCuisines(@Body() body: OrderDto): Promise<Cuisine[]> {
    return this.admin.orderCuisines(body.ids);
  }

  @Patch('cuisines/:id')
  @Permission('cuisines.manage')
  updateCuisine(@Param('id', ParseIntPipe) id: number, @Body() body: UpdateNamedImageDto): Promise<Cuisine> {
    return this.admin.updateCuisine(id, body);
  }

  @Delete('cuisines/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Permission('cuisines.manage')
  deleteCuisine(@Param('id', ParseIntPipe) id: number): Promise<void> {
    return this.admin.deleteCuisine(id);
  }

  @Get('home-tiles')
  @Permission('home.read')
  listHomeTiles(): Promise<HomeTile[]> {
    return this.admin.listHomeTiles();
  }

  @Post('home-tiles')
  @Permission('home.manage')
  createHomeTile(@Body() body: HomeTileDto): Promise<HomeTile> {
    return this.admin.createHomeTile(body);
  }

  @Put('home-tiles/order')
  @Permission('home.manage')
  orderHomeTiles(@Body() body: OrderDto): Promise<HomeTile[]> {
    return this.admin.orderHomeTiles(body.ids);
  }

  @Patch('home-tiles/:id')
  @Permission('home.manage')
  updateHomeTile(@Param('id', ParseIntPipe) id: number, @Body() body: UpdateHomeTileDto): Promise<HomeTile> {
    return this.admin.updateHomeTile(id, body);
  }

  @Delete('home-tiles/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Permission('home.manage')
  deleteHomeTile(@Param('id', ParseIntPipe) id: number): Promise<void> {
    return this.admin.deleteHomeTile(id);
  }

  @Get('home-sections')
  @Permission('home.read')
  listHomeSections(): Promise<AdminHomeSection[]> {
    return this.admin.listHomeSections();
  }

  @Post('home-sections')
  @Permission('home.manage')
  createHomeSection(@Body() body: HomeSectionDto): Promise<AdminHomeSection> {
    return this.admin.createHomeSection(body);
  }

  @Put('home-sections/order')
  @Permission('home.manage')
  orderHomeSections(@Body() body: OrderDto): Promise<AdminHomeSection[]> {
    return this.admin.orderHomeSections(body.ids);
  }

  @Patch('home-sections/:id')
  @Permission('home.manage')
  updateHomeSection(@Param('id', ParseIntPipe) id: number, @Body() body: UpdateHomeSectionDto): Promise<AdminHomeSection> {
    return this.admin.updateHomeSection(id, body);
  }

  @Delete('home-sections/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Permission('home.manage')
  deleteHomeSection(@Param('id', ParseIntPipe) id: number): Promise<void> {
    return this.admin.deleteHomeSection(id);
  }

  /** H2: every home block in the admin's order, with its switch. */
  @Get('home-layout')
  @Permission('home.read')
  homeLayout(): Promise<AdminHomeBlock[]> {
    return this.layout.list();
  }

  @Put('home-layout')
  @Permission('home.manage')
  saveHomeLayout(@Body() body: HomeLayoutDto): Promise<AdminHomeBlock[]> {
    return this.layout.save(body.blocks);
  }

  /** H3: the words and pictures of the fixed home blocks. */
  @Get('home-texts')
  @Permission('home.read')
  homeTexts(): Promise<HomeTexts> {
    return this.layout.texts();
  }

  @Put('home-texts')
  @Permission('home.manage')
  saveHomeTexts(@Body() body: HomeTextsDto): Promise<HomeTexts> {
    const tile = (t: OfferTileTextDto) => ({ title: t.title ?? null, image: t.image ?? null });
    return this.layout.saveTexts({
      carouselTitle: body.carouselTitle ?? null,
      pointsTitle: body.pointsTitle ?? null,
      offersTitle: body.offersTitle ?? null,
      offerTiles: { discounts: tile(body.offerTiles.discounts), coupons: tile(body.offerTiles.coupons), delivery: tile(body.offerTiles.delivery) },
    });
  }
}
