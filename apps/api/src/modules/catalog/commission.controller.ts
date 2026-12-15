import { Body, Controller, Get, HttpStatus, Injectable, Param, ParseIntPipe, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { isAppPercent, type StoreCommissions } from '@tawsela/shared';
import { ValidateBy } from 'class-validator';
import { asc, eq } from 'drizzle-orm';
import { ApiException } from '../../common/api-exception.js';
import { type AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { type Db, InjectDb } from '../../core/db/db.module.js';
import { AuditService } from '../audit/audit.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { products, storeCategories, stores } from './catalog.schema.js';
import { Permission } from '../../common/decorators/permission.decorator.js';

/** PUT …/app-percent: 0 to 100 with two decimals, or null to follow the level above. Required. */
export class AppPercentDto {
  @ApiProperty({ type: Number, nullable: true, minimum: 0, maximum: 100, description: 'null follows the category, the store, then the global percent' })
  @ValidateBy({ name: 'isAppPercent', validator: { validate: (v) => v !== undefined && isAppPercent(v), defaultMessage: () => 'appPercent must be 0 to 100 (two decimals) or null' } })
  appPercent: number | null;
}

const notFound = (what: string) => new ApiException(HttpStatus.NOT_FOUND, 'NOT_FOUND', `No ${what} has this id`);

/** حق التطبيق per product and category (D3): read and set by the admin only, never by the partner. */
@Injectable()
export class CommissionService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly settings: SettingsService,
  ) {}

  async ofStore(storeId: number): Promise<StoreCommissions> {
    const [store] = await this.db.select({ appPercent: stores.appPercent }).from(stores).where(eq(stores.id, storeId));
    if (!store) throw notFound('store');
    const categories = await this.db
      .select({ id: storeCategories.id, parentId: storeCategories.parentId, appPercent: storeCategories.appPercent })
      .from(storeCategories)
      .where(eq(storeCategories.storeId, storeId))
      .orderBy(asc(storeCategories.id));
    const list = await this.db
      .select({ id: products.id, categoryId: products.categoryId, appPercent: products.appPercent })
      .from(products)
      .where(eq(products.storeId, storeId))
      .orderBy(asc(products.id));
    return { global: (await this.settings.delivery()).appPercent, store: store.appPercent, categories, products: list };
  }

  async setProduct(id: number, appPercent: number | null): Promise<{ name: string; store: string }> {
    const [row] = await this.db.select({ name: products.name, store: stores.name }).from(products).innerJoin(stores, eq(stores.id, products.storeId)).where(eq(products.id, id));
    if (!row) throw notFound('product');
    await this.db.update(products).set({ appPercent }).where(eq(products.id, id));
    return row;
  }

  async setCategory(id: number, appPercent: number | null): Promise<{ name: string; store: string }> {
    const [row] = await this.db
      .select({ name: storeCategories.name, store: stores.name })
      .from(storeCategories)
      .innerJoin(stores, eq(stores.id, storeCategories.storeId))
      .where(eq(storeCategories.id, id));
    if (!row) throw notFound('category');
    await this.db.update(storeCategories).set({ appPercent }).where(eq(storeCategories.id, id));
    return row;
  }
}

@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin')
@Controller('admin')
@Permission('stores.commissions')
export class AdminCommissionController {
  constructor(
    private readonly commissions: CommissionService,
    private readonly audit: AuditService,
  ) {}

  @Get('stores/:id/commissions')
  @ApiOperation({ summary: "D3: the global, the store's, each category's and each product's own percent (null inherits)" })
  ofStore(@Param('id', ParseIntPipe) id: number): Promise<StoreCommissions> {
    return this.commissions.ofStore(id);
  }

  @Put('products/:id/app-percent')
  @ApiOperation({ summary: "D3: a product's حق التطبيق, or null to follow its category; orders already placed keep theirs" })
  async product(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() body: AppPercentDto): Promise<{ appPercent: number | null }> {
    const row = await this.commissions.setProduct(id, body.appPercent);
    await this.audit.record(me.id, 'product.commission', { type: 'product', id, name: row.name }, { store: row.store, appPercent: body.appPercent });
    return { appPercent: body.appPercent };
  }

  @Put('categories/:id/app-percent')
  @ApiOperation({ summary: "D3: a category's حق التطبيق, or null to follow its main category or the store" })
  async category(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() body: AppPercentDto): Promise<{ appPercent: number | null }> {
    const row = await this.commissions.setCategory(id, body.appPercent);
    await this.audit.record(me.id, 'category.commission', { type: 'category', id, name: row.name }, { store: row.store, appPercent: body.appPercent });
    return { appPercent: body.appPercent };
  }
}
