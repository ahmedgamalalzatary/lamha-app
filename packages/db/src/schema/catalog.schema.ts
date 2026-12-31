import { DELIVERED_BY, HOME_TILE_ROWS, PAID_BY, PAYOUT_OPTIONS, STORE_LAYOUTS, VERTICALS } from '@tawsela/shared';
import {
  type AnyMySqlColumn,
  boolean,
  decimal,
  index,
  int,
  json,
  mysqlEnum,
  mysqlTable,
  primaryKey,
  smallint,
  text,
  time,
  timestamp,
  varchar,
} from 'drizzle-orm/mysql-core';
import { degrees, zones } from './addresses.schema.js';

const money = (name: string) => decimal(name, { precision: 10, scale: 2, mode: 'number' });

/**
 * A store (مورد, contract §11 الموردين). The admin sets everything; the partner may change the hours,
 * "closed now", the cover and the products (§11.1). Hours are one daily range in Cairo time.
 */
export const stores = mysqlTable('stores', {
  id: int('id', { unsigned: true }).autoincrement().primaryKey(),
  vertical: mysqlEnum('vertical', VERTICALS).notNull(),
  name: varchar('name', { length: 120 }).notNull(),
  logo: varchar('logo', { length: 255 }),
  cover: varchar('cover', { length: 255 }),
  deliveryMinutes: smallint('delivery_minutes', { unsigned: true }).notNull(),
  minimumOrder: money('minimum_order').notNull().default(0),
  deliveredBy: mysqlEnum('delivered_by', DELIVERED_BY).notNull().default('platform'),
  layout: mysqlEnum('layout', STORE_LAYOUTS).notNull(),
  pickupAllowed: boolean('pickup_allowed').notNull().default(false),
  // Who pays whom (§8.7) and the app's percentage; null follows الإعدادات › رسوم التوصيل والدفع.
  payoutOption: mysqlEnum('payout_option', PAYOUT_OPTIONS),
  appPercent: decimal('app_percent', { precision: 5, scale: 2, mode: 'number' }),
  opensAt: time('opens_at').notNull(),
  closesAt: time('closes_at').notNull(),
  closedNow: boolean('closed_now').notNull().default(false),
  /** "زحمة" (L10 #21): minutes the partner adds to the delivery time; null when not busy. */
  busyMinutes: smallint('busy_minutes', { unsigned: true }),
  active: boolean('active').notNull().default(true),
  // Customers see the store only when their chosen address is in this zone (§8.9).
  zoneId: int('zone_id', { unsigned: true }).references(() => zones.id),
  lat: degrees('lat'),
  lng: degrees('lng'),
  /** عنوان المتجر as people say it, for the delivery men and the orders table; admin only. */
  addressText: varchar('address_text', { length: 255 }),
  /** Free delivery from this items total, 0 for every order; null for none (§8.4). Admin only. */
  freeDeliveryFrom: money('free_delivery_from'),
  freeDeliveryPaidBy: mysqlEnum('free_delivery_paid_by', PAID_BY).notNull().default('store'),
  /** C1: delivery priced by the distance table (and its service fee) instead of the fee rule. */
  usesTiers: boolean('uses_tiers').notNull().default(false),
  /** The customers' stars so far (§8.8): the lists show the average, or "جديد" with none. */
  ratingSum: int('rating_sum', { unsigned: true }).notNull().default(0),
  ratingCount: int('rating_count', { unsigned: true }).notNull().default(0),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow().onUpdateNow(),
});

/** Cuisine circles on the restaurants list (§8.3), set by the admin. */
export const cuisines = mysqlTable('cuisines', {
  id: int('id', { unsigned: true }).autoincrement().primaryKey(),
  name: varchar('name', { length: 120 }).notNull(),
  image: varchar('image', { length: 255 }),
  sortOrder: int('sort_order').notNull().default(0),
});

export const storeCuisines = mysqlTable(
  'store_cuisines',
  {
    storeId: int('store_id', { unsigned: true })
      .notNull()
      .references(() => stores.id, { onDelete: 'cascade' }),
    cuisineId: int('cuisine_id', { unsigned: true })
      .notNull()
      .references(() => cuisines.id, { onDelete: 'cascade' }),
  },
  (t) => [primaryKey({ columns: [t.storeId, t.cuisineId] }), index('store_cuisines_cuisine_idx').on(t.cuisineId)],
);

/**
 * A store's menu sections (§8.4): tabs in the restaurant layout, image tiles in the market layout.
 * A sub-category (parent set) is a circle on its main category's page; one level only.
 */
export const storeCategories = mysqlTable(
  'store_categories',
  {
    id: int('id', { unsigned: true }).autoincrement().primaryKey(),
    storeId: int('store_id', { unsigned: true })
      .notNull()
      .references(() => stores.id, { onDelete: 'cascade' }),
    // No cascade: a main category with sub-categories cannot be deleted, even by a racing request.
    parentId: int('parent_id', { unsigned: true }).references((): AnyMySqlColumn => storeCategories.id),
    name: varchar('name', { length: 120 }).notNull(),
    image: varchar('image', { length: 255 }),
    sortOrder: int('sort_order').notNull().default(0),
    /** حق التطبيق for its products (D3), set by the admin only; null follows the main category or the store. */
    appPercent: decimal('app_percent', { precision: 5, scale: 2, mode: 'number' }),
  },
  (t) => [index('store_categories_store_idx').on(t.storeId, t.sortOrder), index('store_categories_parent_idx').on(t.parentId)],
);

/** A product; its choices are in product_option_groups, product_options and product_ingredients (§8.5). */
export const products = mysqlTable(
  'products',
  {
    id: int('id', { unsigned: true }).autoincrement().primaryKey(),
    storeId: int('store_id', { unsigned: true })
      .notNull()
      .references(() => stores.id, { onDelete: 'cascade' }),
    categoryId: int('category_id', { unsigned: true })
      .notNull()
      .references(() => storeCategories.id),
    name: varchar('name', { length: 120 }).notNull(),
    description: text('description'),
    price: money('price').notNull(),
    /** The price before its discount (§8.4), set by the admin only; null for none. */
    oldPrice: money('old_price'),
    discountPaidBy: mysqlEnum('discount_paid_by', PAID_BY).notNull().default('store'),
    unit: varchar('unit', { length: 40 }),
    /** The main photo: images[0], kept for app builds before D18. */
    image: varchar('image', { length: 255 }),
    /** D18: up to PRODUCT_IMAGES_MAX photo paths, the first the main one. */
    images: json('images').$type<string[]>().notNull().default([]),
    /** D18: optional, on the product sheet. */
    calories: int('calories', { unsigned: true }),
    active: boolean('active').notNull().default(true),
    sortOrder: int('sort_order').notNull().default(0),
    /** حق التطبيق on this product (D3), set by the admin only; null follows its category. */
    appPercent: decimal('app_percent', { precision: 5, scale: 2, mode: 'number' }),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow().onUpdateNow(),
  },
  (t) => [
    index('products_store_idx').on(t.storeId, t.categoryId, t.sortOrder),
    index('products_active_idx').on(t.active),
    // Search looks through every active name of a store: with the name in the index it reads no product rows for that.
    index('products_search_idx').on(t.storeId, t.active, t.name, t.categoryId, t.sortOrder),
  ],
);

/** An option group on the product sheet (§8.5): "الوزن", مطلوب, "اختر 1". */
export const productOptionGroups = mysqlTable(
  'product_option_groups',
  {
    id: int('id', { unsigned: true }).autoincrement().primaryKey(),
    productId: int('product_id', { unsigned: true })
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    title: varchar('title', { length: 120 }).notNull(),
    required: boolean('required').notNull().default(false),
    maxChoices: smallint('max_choices', { unsigned: true }).notNull().default(1),
    sortOrder: int('sort_order').notNull().default(0),
  },
  (t) => [index('product_option_groups_product_idx').on(t.productId, t.sortOrder)],
);

/** A row in an option group: "ربع كيلو (+58.75 ج.م)". */
export const productOptions = mysqlTable(
  'product_options',
  {
    id: int('id', { unsigned: true }).autoincrement().primaryKey(),
    groupId: int('group_id', { unsigned: true })
      .notNull()
      .references(() => productOptionGroups.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 120 }).notNull(),
    priceDelta: money('price_delta').notNull().default(0),
    sortOrder: int('sort_order').notNull().default(0),
  },
  (t) => [index('product_options_group_idx').on(t.groupId, t.sortOrder)],
);

/** A base ingredient (§8.5 "المكونات الاساسية") the customer may strike out. */
export const productIngredients = mysqlTable(
  'product_ingredients',
  {
    id: int('id', { unsigned: true }).autoincrement().primaryKey(),
    productId: int('product_id', { unsigned: true })
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 120 }).notNull(),
    sortOrder: int('sort_order').notNull().default(0),
  },
  (t) => [index('product_ingredients_product_idx').on(t.productId, t.sortOrder)],
);

/** Home tiles (§8.2): order and images set by the admin [Client]. A tile opens a vertical or one store. */
export const homeTiles = mysqlTable('home_tiles', {
  id: int('id', { unsigned: true }).autoincrement().primaryKey(),
  label: varchar('label', { length: 120 }).notNull(),
  image: varchar('image', { length: 255 }),
  badge: varchar('badge', { length: 30 }),
  row: mysqlEnum('tile_row', HOME_TILE_ROWS).notNull(),
  sortOrder: int('sort_order').notNull().default(0),
  targetVertical: mysqlEnum('target_vertical', VERTICALS),
  targetStoreId: int('target_store_id', { unsigned: true }).references(() => stores.id, { onDelete: 'cascade' }),
});

/** The stores a tile opening a type is limited to, as picked (owner, 2026-12-31); a tile with none lists the whole type. */
export const homeTileStores = mysqlTable(
  'home_tile_stores',
  {
    tileId: int('tile_id', { unsigned: true })
      .notNull()
      .references(() => homeTiles.id, { onDelete: 'cascade' }),
    storeId: int('store_id', { unsigned: true })
      .notNull()
      .references(() => stores.id, { onDelete: 'cascade' }),
    sortOrder: int('sort_order').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.tileId, t.storeId] }), index('home_tile_stores_store_idx').on(t.storeId)],
);

/** Coloured store sections on home ("الأكثر طلباً 🔥", L1 #2), in the admin's order. */
export const homeSections = mysqlTable('home_sections', {
  id: int('id', { unsigned: true }).autoincrement().primaryKey(),
  title: varchar('title', { length: 120 }).notNull(),
  image: varchar('image', { length: 255 }),
  /** "#RRGGBB": the band and its text. */
  background: varchar('background', { length: 7 }).notNull(),
  ink: varchar('ink', { length: 7 }).notNull(),
  sortOrder: int('sort_order').notNull().default(0),
});

/** A section's stores, in order. A deleted store or section takes its rows with it. */
export const homeSectionStores = mysqlTable(
  'home_section_stores',
  {
    sectionId: int('section_id', { unsigned: true })
      .notNull()
      .references(() => homeSections.id, { onDelete: 'cascade' }),
    storeId: int('store_id', { unsigned: true })
      .notNull()
      .references(() => stores.id, { onDelete: 'cascade' }),
    sortOrder: int('sort_order').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.sectionId, t.storeId] }), index('home_section_stores_store_idx').on(t.storeId)],
);

/**
 * H2: the admin's order and switches for the home's blocks, one row per block key ("tiles", "section:3",
 * "rail:7"). Blocks with no row yet show at the bottom (arrangeHome). Rows of deleted sections or rails are
 * ignored and dropped on the next save.
 */
export const homeLayout = mysqlTable('home_layout', {
  blockKey: varchar('block_key', { length: 32 }).primaryKey(),
  sortOrder: int('sort_order').notNull(),
  visible: boolean('visible').notNull().default(true),
  /** H6: the zones it shows in; null or empty: every zone. */
  zoneIds: json('zone_ids').$type<number[]>(),
});

/**
 * H3: the admin's words and pictures for the home's fixed blocks, one row (id 1), made on the first save.
 * Null keeps the app's own words or look.
 */
export const homeTexts = mysqlTable('home_texts', {
  id: int('id', { unsigned: true }).primaryKey(),
  carouselTitle: varchar('carousel_title', { length: 60 }),
  pointsTitle: varchar('points_title', { length: 60 }),
  offersTitle: varchar('offers_title', { length: 60 }),
  discountsTitle: varchar('discounts_title', { length: 60 }),
  discountsImage: varchar('discounts_image', { length: 255 }),
  couponsTitle: varchar('coupons_title', { length: 60 }),
  couponsImage: varchar('coupons_image', { length: 255 }),
  deliveryTitle: varchar('delivery_title', { length: 60 }),
  deliveryImage: varchar('delivery_image', { length: 255 }),
});

/** Words customers searched that found something (L1 #4, "الفيوم بتطلب إيه النهارده"). Who searched is not kept; rows go after 30 days. */
export const searchLogs = mysqlTable(
  'search_logs',
  {
    id: int('id', { unsigned: true }).autoincrement().primaryKey(),
    term: varchar('term', { length: 100 }).notNull(),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (t) => [index('search_logs_created_idx').on(t.createdAt)],
);

export type StoreRow = typeof stores.$inferSelect;
export type NewStore = typeof stores.$inferInsert;
export type CategoryRow = typeof storeCategories.$inferSelect;
export type ProductRow = typeof products.$inferSelect;
export type CuisineRow = typeof cuisines.$inferSelect;
export type OptionGroupRow = typeof productOptionGroups.$inferSelect;
export type OptionRow = typeof productOptions.$inferSelect;
export type IngredientRow = typeof productIngredients.$inferSelect;
export type HomeTileRow = typeof homeTiles.$inferSelect;
export type HomeSectionRow = typeof homeSections.$inferSelect;
export type HomeTextsRow = typeof homeTexts.$inferSelect;
