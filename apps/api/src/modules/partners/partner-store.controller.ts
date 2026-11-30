import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseIntPipe, Patch, Post, Put, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { CATALOG, type Category, type PartnerStore, type Product, type UploadedImage } from '@tawsela/shared';
import { ApiException } from '../../common/api-exception.js';
import { type AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { AdminCatalogService } from '../catalog/admin-catalog.service.js';
import { CatalogRepository } from '../catalog/catalog.repository.js';
import { AuditService } from '../audit/audit.service.js';
import type { ProductRow, StoreRow } from '../catalog/catalog.schema.js';
import { CategoryDto, CreateProductDto, OrderDto, UpdateCategoryDto, UpdateProductDto } from '../catalog/dto/catalog.dto.js';
import { UploadsService } from '../uploads/uploads.service.js';
import { PartnerStoreDto } from './dto/partner-store.dto.js';
import { CurrentStore, PartnerArea } from './guards/partner-store.guard.js';

const notFound = (what: string) => new ApiException(HttpStatus.NOT_FOUND, 'NOT_FOUND', `No ${what} of this store has this id`);

/**
 * Router for `/v1/partner/store`, `/categories`, `/products`: the partner's own store (contract §11.1).
 * The admin's catalog code, held to the partner's store: another store's category or product is
 * "not found". A partner edits only hours, open now and the cover on the store itself.
 */
@ApiTags('partner')
@ApiBearerAuth()
@PartnerArea()
@Controller('partner')
export class PartnerStoreController {
  constructor(
    private readonly admin: AdminCatalogService,
    private readonly catalog: CatalogRepository,
    private readonly audit: AuditService,
    private readonly uploads: UploadsService,
  ) {}

  /** D18: a photo for the partner's own products and categories (the admin's /v1/admin/uploads, held to partners). */
  @Post('uploads')
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', properties: { image: { type: 'string', format: 'binary' } } } })
  @UseInterceptors(
    FileInterceptor('image', {
      limits: { fileSize: CATALOG.uploadMaxBytes, files: 1 },
      fileFilter: (_req, file, done) => done(null, /^image\/(jpeg|png|webp)$/.test(file.mimetype)),
    }),
  )
  upload(@UploadedFile() file?: { buffer: Buffer }): Promise<UploadedImage> {
    if (!file) throw new ApiException(HttpStatus.BAD_REQUEST, 'IMAGE_INVALID', 'Add an image (JPEG, PNG or WebP) in the image field');
    return this.uploads.saveImage(file.buffer);
  }

  @Get('store')
  getStore(@CurrentUser() me: AuthUser, @CurrentStore() store: StoreRow): Promise<PartnerStore> {
    return this.own(me.id, store.id);
  }

  @Patch('store')
  async updateStore(@CurrentUser() me: AuthUser, @CurrentStore() store: StoreRow, @Body() body: PartnerStoreDto): Promise<PartnerStore> {
    await this.admin.updateStore(me.id, store.id, body);
    return this.own(me.id, store.id);
  }

  @Get('categories')
  listCategories(@CurrentStore() store: StoreRow): Promise<Category[]> {
    return this.admin.listCategories(store.id);
  }

  @Post('categories')
  createCategory(@CurrentStore() store: StoreRow, @Body() body: CategoryDto): Promise<Category> {
    return this.admin.createCategory(store.id, body);
  }

  @Put('categories/order')
  orderCategories(@CurrentStore() store: StoreRow, @Body() body: OrderDto): Promise<Category[]> {
    return this.admin.orderCategories(store.id, body.ids);
  }

  @Patch('categories/:id')
  async updateCategory(@CurrentStore() store: StoreRow, @Param('id', ParseIntPipe) id: number, @Body() body: UpdateCategoryDto): Promise<Category> {
    await this.ownCategory(store.id, id);
    return this.admin.updateCategory(id, body);
  }

  @Delete('categories/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteCategory(@CurrentStore() store: StoreRow, @Param('id', ParseIntPipe) id: number): Promise<void> {
    await this.ownCategory(store.id, id);
    await this.admin.deleteCategory(id);
  }

  @Get('products')
  listProducts(@CurrentStore() store: StoreRow): Promise<Product[]> {
    return this.admin.listProducts(store.id);
  }

  @Post('products')
  createProduct(@CurrentStore() store: StoreRow, @Body() body: CreateProductDto): Promise<Product> {
    return this.admin.createProduct(store.id, body);
  }

  @Patch('products/:id')
  async updateProduct(
    @CurrentUser() me: AuthUser,
    @CurrentStore() store: StoreRow,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: UpdateProductDto,
  ): Promise<Product> {
    const before = await this.ownProduct(store.id, id);
    const saved = await this.admin.updateProduct(id, body);
    // L10 #24: a price the partner changes is live at once and logged for the admin (التغييرات).
    if (saved.price !== before.price) {
      await this.audit.record(me.id, 'product.price', { type: 'product', id, name: before.name }, { store: store.name, from: before.price, to: saved.price });
    }
    return saved;
  }

  @Delete('products/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteProduct(@CurrentStore() store: StoreRow, @Param('id', ParseIntPipe) id: number): Promise<void> {
    await this.ownProduct(store.id, id);
    await this.admin.deleteProduct(id);
  }

  private async own(meId: number, storeId: number): Promise<PartnerStore> {
    const { partners: _partners, ...own } = await this.admin.getStore(meId, storeId);
    const row = (await this.catalog.findStore(storeId))!;
    return {
      ...own,
      rating: row.ratingCount ? Math.round((row.ratingSum / row.ratingCount) * 100) / 100 : null,
      ratingCount: row.ratingCount,
      area: await this.catalog.zoneName(row.zoneId),
    };
  }

  private async ownCategory(storeId: number, id: number): Promise<void> {
    if ((await this.catalog.findCategory(id))?.storeId !== storeId) throw notFound('category');
  }

  private async ownProduct(storeId: number, id: number): Promise<ProductRow> {
    const product = await this.catalog.findProduct(id);
    if (product?.storeId !== storeId) throw notFound('product');
    return product;
  }
}
