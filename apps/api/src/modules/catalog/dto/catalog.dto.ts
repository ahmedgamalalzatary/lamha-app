import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import {
  CALORIES_MAX,
  CATALOG,
  DELIVERED_BY,
  type DeliveredBy,
  HOME_TEXT_MAX,
  HOME_TILE_ROWS,
  PAID_BY,
  type PaidBy,
  PAYOUT_OPTIONS,
  type PayoutOption,
  PRODUCT_IMAGES_MAX,
  PRODUCT_OPTIONS,
  RATING_FLOORS,
  SEARCH_MAX_LENGTH,
  SEARCH_SCOPES,
  type SearchScope,
  STORE_SORTS,
  type StoreSort,
  type TileRow,
  STORE_LAYOUTS,
  type StoreLayout,
  VERTICALS,
  type Vertical,
} from '@tawsela/shared';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDefined,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { LatLngDto } from '../../addresses/dto/addresses.dto.js';
import { CreateAdminDto } from '../../admins/dto/admins.dto.js';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
/** Empty text means "none". */
const trimOrNull = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() || null : value);

/** A path the upload route returned, or a seed image: "/uploads/…". */
const IMAGE_PATH = /^\/uploads\/[A-Za-z0-9/_.-]+$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const MONEY = { maxDecimalPlaces: 2 } as const;
const MAX_MONEY = 100_000;

const Name = () =>
  applyDecorators(
    ApiProperty({ maxLength: CATALOG.nameMaxLength }),
    Transform(trim),
    IsString(),
    IsNotEmpty(),
    MaxLength(CATALOG.nameMaxLength),
  );

const Image = () =>
  applyDecorators(
    ApiPropertyOptional({ type: String, nullable: true, example: '/uploads/catalog/2b1c.jpg' }),
    IsOptional(),
    Matches(IMAGE_PATH, { message: 'images must be a path from /v1/admin/uploads' }),
  );

/** POST /v1/admin/stores and PATCH (every field optional there). */
export class StoreFieldsDto {
  @ApiProperty({ enum: VERTICALS })
  @IsIn(VERTICALS)
  vertical: Vertical;

  @Name()
  name: string;

  @Image()
  logo?: string | null;

  @Image()
  cover?: string | null;

  @ApiProperty({ minimum: 1, maximum: 600 })
  @IsInt()
  @Min(1)
  @Max(600)
  deliveryMinutes: number;

  @ApiProperty({ minimum: 0 })
  @IsNumber(MONEY)
  @Min(0)
  @Max(MAX_MONEY)
  minimumOrder: number;

  @ApiProperty({ enum: DELIVERED_BY })
  @IsIn(DELIVERED_BY)
  deliveredBy: DeliveredBy;

  @ApiProperty({ enum: STORE_LAYOUTS })
  @IsIn(STORE_LAYOUTS)
  layout: StoreLayout;

  @ApiProperty()
  @IsBoolean()
  pickupAllowed: boolean;

  @ApiPropertyOptional({ enum: PAYOUT_OPTIONS, nullable: true, description: 'Who pays whom (§8.7); null follows the global setting' })
  @IsOptional()
  @IsIn(PAYOUT_OPTIONS)
  payoutOption?: PayoutOption | null;

  @ApiPropertyOptional({ minimum: 0, maximum: 100, nullable: true, description: "The app's percentage; null follows the global setting" })
  @IsOptional()
  @IsNumber(MONEY)
  @Min(0)
  @Max(100)
  appPercent?: number | null;

  @ApiProperty({ example: '10:00', description: 'Cairo time, HH:MM' })
  @Matches(TIME, { message: 'opensAt must be HH:MM' })
  opensAt: string;

  @ApiProperty({ example: '02:00', description: 'Cairo time, HH:MM; earlier than opensAt runs past midnight' })
  @Matches(TIME, { message: 'closesAt must be HH:MM' })
  closesAt: string;

  @ApiProperty()
  @IsBoolean()
  closedNow: boolean;

  @ApiProperty()
  @IsBoolean()
  active: boolean;

  @ApiProperty({ type: [Number] })
  @IsArray()
  @ArrayUnique()
  @IsInt({ each: true })
  cuisineIds: number[];

  /** Every store delivers in a zone (review F21, owner): customers see it once their address is in that zone. */
  @ApiProperty({ description: 'The delivery zone it serves (§8.9)' })
  @IsInt()
  zoneId: number;

  @ApiPropertyOptional({ type: LatLngDto, nullable: true, description: 'Where the store is: "الأقرب إليك" and the delivery distance' })
  @IsOptional()
  @ValidateNested()
  @Type(() => LatLngDto)
  location?: LatLngDto | null;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: CATALOG.addressMaxLength, description: 'عنوان المتجر as written, for the delivery men; empty or null clears it' })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() || null : value))
  @IsOptional()
  @IsString()
  @MaxLength(CATALOG.addressMaxLength)
  addressText?: string | null;

  @ApiPropertyOptional({ type: Number, nullable: true, description: 'Free delivery from this items total (§8.4), 0 for every order; null for none' })
  @IsOptional()
  @IsNumber(MONEY)
  @Min(0)
  @Max(MAX_MONEY)
  freeDeliveryFrom?: number | null;

  @ApiPropertyOptional({ enum: PAID_BY, description: 'Who pays the waived fee' })
  @IsOptional()
  @IsIn(PAID_BY)
  freeDeliveryPaidBy?: PaidBy;

  @ApiPropertyOptional({ description: 'C1: delivery priced by the distance table; changing it needs pricing.tiers.stores' })
  @IsOptional()
  @IsBoolean()
  usesTiers?: boolean;
}

/** The partner account made with the store: name and phone; the password is generated (contract §2). */
export class StorePartnerDto extends CreateAdminDto {}

export class CreateStoreDto extends StoreFieldsDto {
  @ApiProperty({ type: StorePartnerDto })
  @ValidateNested()
  @Type(() => StorePartnerDto)
  partner: StorePartnerDto;
}

export class UpdateStoreDto extends PartialType(StoreFieldsDto, { skipNullProperties: false }) {}

export class StoreListQuery {
  @ApiPropertyOptional({ enum: VERTICALS })
  @IsOptional()
  @IsIn(VERTICALS)
  vertical?: Vertical;
}

/** "true"/"false" in a query string; anything else stays as it is and fails IsBoolean. */
const queryBool = ({ value }: { value: unknown }) => (value === 'true' ? true : value === 'false' ? false : value);

const SearchText = () =>
  applyDecorators(ApiProperty({ maxLength: SEARCH_MAX_LENGTH }), Transform(trim), IsString(), IsNotEmpty(), MaxLength(SEARCH_MAX_LENGTH));

/** The customer's chosen address (§8.9): only stores of its zone are listed, "الأقرب إليك" measures from it. */
const AddressId = () =>
  applyDecorators(ApiPropertyOptional({ description: "The customer's chosen address" }), IsOptional(), Type(() => Number), IsInt());

/** Without an address (a guest, or a new account): the zone picked in "نوصلك فين؟" (L8 #17). */
const ZoneId = () =>
  applyDecorators(ApiPropertyOptional({ description: 'The zone picked in "نوصلك فين؟", when there is no address' }), IsOptional(), Type(() => Number), IsInt());

/** GET /v1/catalog/stores/:id: the store page, with the fee to the chosen address. */
export class StorePageQuery {
  @AddressId()
  addressId?: number;
}

/** GET /v1/catalog/stores: a store list with its search box, sort sheet, rating sheet and chips (§8.3). */
export class CatalogStoresQuery extends StoreListQuery {
  @AddressId()
  addressId?: number;

  @ZoneId()
  zoneId?: number;

  @ApiPropertyOptional({ description: 'The home tile it was opened from: only the stores picked for it, all when none are' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  tileId?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  cuisineId?: number;

  @ApiPropertyOptional({ maxLength: SEARCH_MAX_LENGTH })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(SEARCH_MAX_LENGTH)
  q?: string;

  @ApiPropertyOptional({ enum: STORE_SORTS })
  @IsOptional()
  @IsIn(STORE_SORTS)
  sort?: StoreSort;

  @ApiPropertyOptional({ enum: RATING_FLOORS })
  @IsOptional()
  @Type(() => Number)
  @IsIn(RATING_FLOORS)
  minRating?: number;

  @ApiPropertyOptional({ description: 'توصيل سريع' })
  @IsOptional()
  @Transform(queryBool)
  @IsBoolean()
  fast?: boolean;

  @ApiPropertyOptional({ description: 'الاستلام' })
  @IsOptional()
  @Transform(queryBool)
  @IsBoolean()
  pickup?: boolean;

  @ApiPropertyOptional({ description: 'خصومات: stores with product discounts' })
  @IsOptional()
  @Transform(queryBool)
  @IsBoolean()
  discounts?: boolean;

  @ApiPropertyOptional({ description: 'عروض التوصيل: stores with free delivery' })
  @IsOptional()
  @Transform(queryBool)
  @IsBoolean()
  freeDelivery?: boolean;
}

/** GET /v1/catalog/search and …/suggestions (§8.13). */
export class SearchQuery {
  @SearchText()
  q: string;

  @ApiPropertyOptional({ enum: SEARCH_SCOPES, default: 'all' })
  @IsOptional()
  @IsIn(SEARCH_SCOPES)
  scope: SearchScope = 'all';

  @AddressId()
  addressId?: number;

  @ZoneId()
  zoneId?: number;
}

/** A store category, a cuisine: a name and an optional image. */
export class NamedImageDto {
  @Name()
  name: string;

  @Image()
  image?: string | null;
}

export class UpdateNamedImageDto extends PartialType(NamedImageDto, { skipNullProperties: false }) {}

/** A store category: a sub-category names its main category (one level, same store). */
export class CategoryDto extends NamedImageDto {
  @ApiPropertyOptional({ type: Number, nullable: true, description: 'The main category; null for a main category' })
  @IsOptional()
  @IsInt()
  parentId?: number | null;
}

export class UpdateCategoryDto extends PartialType(CategoryDto, { skipNullProperties: false }) {}

/** A row of an option group: "ربع كيلو (+58.75 ج.م)". */
export class OptionDto {
  @Name()
  name: string;

  @ApiProperty({ minimum: 0 })
  @IsNumber(MONEY)
  @Min(0)
  @Max(MAX_MONEY)
  priceDelta: number;
}

/** An option group on the product sheet (§8.5). */
export class OptionGroupDto {
  @ApiProperty({ maxLength: CATALOG.nameMaxLength, example: 'الوزن' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(CATALOG.nameMaxLength)
  title: string;

  @ApiProperty({ description: 'مطلوب' })
  @IsBoolean()
  required: boolean;

  @ApiProperty({ minimum: 1, description: '1 is "اختر 1"; never more than its options' })
  @IsInt()
  @Min(1)
  maxChoices: number;

  @ApiProperty({ type: [OptionDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(PRODUCT_OPTIONS.maxOptions)
  @ValidateNested({ each: true })
  @Type(() => OptionDto)
  options: OptionDto[];
}

/** PUT …/order: every id of the list, in the new order. */
/** H3: a heading or tile title; empty means "the app's own words". */
const HomeText = () =>
  applyDecorators(
    ApiPropertyOptional({ type: String, nullable: true, maxLength: HOME_TEXT_MAX }),
    Transform(trimOrNull),
    IsOptional(),
    IsString(),
    MaxLength(HOME_TEXT_MAX),
  );

export class OfferTileTextDto {
  @HomeText()
  title?: string | null;

  @Image()
  image?: string | null;
}

export class OfferTilesTextDto {
  @ApiProperty({ type: OfferTileTextDto })
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => OfferTileTextDto)
  discounts: OfferTileTextDto;

  @ApiProperty({ type: OfferTileTextDto })
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => OfferTileTextDto)
  coupons: OfferTileTextDto;

  @ApiProperty({ type: OfferTileTextDto })
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => OfferTileTextDto)
  delivery: OfferTileTextDto;
}

/** PUT /v1/admin/home-texts (H3): every field; null or empty keeps the app's own. */
export class HomeTextsDto {
  @HomeText()
  carouselTitle?: string | null;

  @HomeText()
  pointsTitle?: string | null;

  @HomeText()
  offersTitle?: string | null;

  @ApiProperty({ type: OfferTilesTextDto })
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => OfferTilesTextDto)
  offerTiles: OfferTilesTextDto;
}

export class HomeLayoutBlockDto {
  @ApiProperty({ example: 'section:3', description: '"tiles", "carousel", "invite", "offers", "points", "section:<id>" or "rail:<banner id>"' })
  @IsString()
  @MaxLength(32)
  key: string;

  @ApiProperty()
  @IsBoolean()
  visible: boolean;

  @ApiPropertyOptional({ type: [Number], description: 'H6: the zones it shows in; empty or left out: every zone' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @ArrayUnique()
  @IsInt({ each: true })
  zoneIds?: number[];
}

/** GET /v1/catalog/home (H6): the chosen address or picked zone, so zone-limited blocks show where they belong. */
export class HomeQuery {
  @AddressId()
  addressId?: number;

  @ZoneId()
  zoneId?: number;
}

/** H2: every home block once, in the new order. */
export class HomeLayoutDto {
  @ApiProperty({ type: [HomeLayoutBlockDto] })
  @IsArray()
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => HomeLayoutBlockDto)
  blocks: HomeLayoutBlockDto[];
}

export class OrderDto {
  @ApiProperty({ type: [Number] })
  @IsArray()
  @ArrayUnique()
  @IsInt({ each: true })
  ids: number[];
}

export class CreateProductDto {
  @ApiProperty()
  @IsInt()
  categoryId: number;

  @Name()
  name: string;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: CATALOG.descriptionMaxLength })
  @IsOptional()
  @Transform(trimOrNull)
  @IsString()
  @MaxLength(CATALOG.descriptionMaxLength)
  description?: string | null;

  @ApiProperty({ minimum: 0 })
  @IsNumber(MONEY)
  @Min(0)
  @Max(MAX_MONEY)
  price: number;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: CATALOG.unitMaxLength, example: 'كيلو' })
  @IsOptional()
  @Transform(trimOrNull)
  @IsString()
  @MaxLength(CATALOG.unitMaxLength)
  unit?: string | null;

  @Image()
  image?: string | null;

  @ApiPropertyOptional({ type: [String], maxItems: PRODUCT_IMAGES_MAX, description: 'D18: every photo in order, the first the main one; replaces them (and image) when given' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(PRODUCT_IMAGES_MAX)
  @Matches(IMAGE_PATH, { each: true, message: 'images must be paths from the upload route' })
  images?: string[];

  @ApiPropertyOptional({ type: Number, nullable: true, minimum: 0, maximum: CALORIES_MAX, description: 'D18: optional calories' })
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsInt()
  @Min(0)
  @Max(CALORIES_MAX)
  calories?: number | null;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  active?: boolean;

  @ApiPropertyOptional({ type: [OptionGroupDto], description: 'Replaces every group when given' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(PRODUCT_OPTIONS.maxGroups)
  @ValidateNested({ each: true })
  @Type(() => OptionGroupDto)
  optionGroups?: OptionGroupDto[];

  @ApiPropertyOptional({ type: [String], description: 'المكونات الاساسية; replaces them when given', example: ['٥ اسبايسي ليمون'] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(PRODUCT_OPTIONS.maxIngredients)
  @Transform(({ value }: { value: unknown }) => (Array.isArray(value) ? value.map((v) => (typeof v === 'string' ? v.trim() : v)) : value))
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxLength(CATALOG.nameMaxLength, { each: true })
  ingredients?: string[];
}

export class UpdateProductDto extends PartialType(CreateProductDto, { skipNullProperties: false }) {}

export class HomeTileDto {
  @ApiProperty({ maxLength: CATALOG.nameMaxLength })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(CATALOG.nameMaxLength)
  label: string;

  @Image()
  image?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: CATALOG.badgeMaxLength, example: 'سريع' })
  @IsOptional()
  @Transform(trimOrNull)
  @IsString()
  @MaxLength(CATALOG.badgeMaxLength)
  badge?: string | null;

  @ApiProperty({ enum: HOME_TILE_ROWS })
  @IsIn(HOME_TILE_ROWS)
  row: TileRow;

  @ApiPropertyOptional({ enum: VERTICALS, nullable: true, description: 'Set this or targetStoreId' })
  @IsOptional()
  @IsIn(VERTICALS)
  targetVertical?: Vertical | null;

  @ApiPropertyOptional({ type: Number, nullable: true, description: 'Set this or targetVertical' })
  @IsOptional()
  @IsInt()
  targetStoreId?: number | null;

  @ApiPropertyOptional({ type: [Number], description: 'The only stores it lists, all of targetVertical; empty lists the whole type' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(CATALOG.tileMaxStores)
  @ArrayUnique()
  @IsInt({ each: true })
  storeIds?: number[];
}

export class UpdateHomeTileDto extends PartialType(HomeTileDto, { skipNullProperties: false }) {}

const HEX = /^#[0-9A-Fa-f]{6}$/;

/** POST /v1/admin/home-sections and PATCH (every field optional there): a coloured store section (L1 #2). */
export class HomeSectionDto {
  @ApiProperty({ maxLength: CATALOG.nameMaxLength, example: 'الأكثر طلباً 🔥' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(CATALOG.nameMaxLength)
  title: string;

  @Image()
  image?: string | null;

  @ApiProperty({ example: '#E8A33D', description: "The band's colour" })
  @Matches(HEX, { message: 'background must be #RRGGBB' })
  background: string;

  @ApiProperty({ example: '#3A1E00', description: "The title's colour on the band" })
  @Matches(HEX, { message: 'ink must be #RRGGBB' })
  ink: string;

  @ApiProperty({ type: [Number], description: 'The stores, in the order they show' })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(CATALOG.sectionMaxStores)
  @ArrayUnique()
  @IsInt({ each: true })
  storeIds: number[];
}

export class UpdateHomeSectionDto extends PartialType(HomeSectionDto, { skipNullProperties: false }) {}

/** GET /v1/admin/product-images (D18). */
export class ProductImagesQuery {
  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  storeId?: number;

  @ApiPropertyOptional({ enum: ['true', 'false'], description: 'Only the products without a photo' })
  @IsOptional()
  @IsIn(['true', 'false'])
  missing?: 'true' | 'false';
}
