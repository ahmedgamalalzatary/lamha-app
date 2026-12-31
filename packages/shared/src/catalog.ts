// Catalog rules and API shapes (contract §8.3–§8.5, §11 الموردين, المنتجات والكتالوج).
import type { LatLng } from './address.js';
import type { CreatedAccount, StaffAccount } from './auth.js';
import type { Vertical } from './enums.js';
import type { InviteRewardForm, InviteRewardKind, InviteTexts, InviteTiming } from './invite.js';
import type { PayoutOption } from './order.js';
import type { HomeBanner, OfferKind, PaidBy, StoreOffers, Voucher } from './offers.js';
import type { Ingredient, OptionGroup } from './product.js';

/** How a store page shows its products (contract §8.4, set by the admin per store). */
export const STORE_LAYOUTS = ['list', 'grid'] as const;
export type StoreLayout = (typeof STORE_LAYOUTS)[number];

/** "التوصيل بواسطة" on the store page (§8.4): the platform's captains or the store itself. */
export const DELIVERED_BY = ['platform', 'store'] as const;
export type DeliveredBy = (typeof DELIVERED_BY)[number];

/** The home screen's two rows of tiles (§8.2): the first is fixed, the second scrolls sideways. */
export const HOME_TILE_ROWS = ['fixed', 'scroll'] as const;
export type TileRow = (typeof HOME_TILE_ROWS)[number];

/** [Client] restaurants list their products, markets and pharmacies show a grid (§8.4). The admin can change it. */
export const defaultLayout = (vertical: Vertical): StoreLayout =>
  vertical === 'market' || vertical === 'pharmacy' ? 'grid' : 'list';

/** "HH:MM", 24-hour. */
export const isTimeOfDay = (value: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

/** "13:45" → 825 minutes after midnight. */
export function minuteOfDay(time: string): number {
  const [h = 0, m = 0] = time.split(':').map(Number);
  return h * 60 + m;
}

/**
 * Opening hours as the partner sets them (contract §11.1): one daily range in Cairo time, plus a
 * "closed now" switch. [Open] Tawsilty's hours screen is not captured, so one range covers every day.
 */
export interface StoreHours {
  opensAt: string;
  closesAt: string;
  closedNow: boolean;
}

/**
 * Whether the store takes orders at this minute of the Cairo day. A range may run past midnight
 * (18:00–02:00); the same opening and closing time means open all day.
 */
export function isOpenAt(hours: StoreHours, minute: number): boolean {
  if (hours.closedNow) return false;
  const open = minuteOfDay(hours.opensAt);
  const close = minuteOfDay(hours.closesAt);
  if (open === close) return true;
  return open < close ? minute >= open && minute < close : minute >= open || minute < close;
}

/** Limits for catalog text and images. */
export const CATALOG = {
  nameMaxLength: 120,
  addressMaxLength: 255,
  descriptionMaxLength: 1000,
  unitMaxLength: 40,
  badgeMaxLength: 30,
  /** Stores in one coloured home section (L1 #2). */
  sectionMaxStores: 30,
  /** Stores a home tile may be limited to. */
  tileMaxStores: 200,
  /** Uploaded images keep at most this many pixels on the longest side. */
  imagePx: 1600,
  /** Before resizing. */
  uploadMaxBytes: 8 * 1024 * 1024,
} as const;

/** POST /v1/admin/uploads: where the stored image is served (a path under the API's origin). */
export interface UploadedImage {
  url: string;
}

/** What the admin sets on a store (contract §11 الموردين). */
export interface StoreInput extends StoreHours {
  vertical: Vertical;
  name: string;
  logo: string | null;
  cover: string | null;
  /** "مدة التوصيل" on the store page. */
  deliveryMinutes: number;
  minimumOrder: number;
  deliveredBy: DeliveredBy;
  layout: StoreLayout;
  pickupAllowed: boolean;
  /** Who pays whom (§8.7); null follows the global setting. */
  payoutOption: PayoutOption | null;
  /** The app's percentage for this store; null follows the global setting. */
  appPercent: number | null;
  /** Hidden from customers when false. */
  active: boolean;
  cuisineIds: number[];
  /** The delivery zone it serves (§8.9): customers see it only when their address is in this zone. */
  zoneId: number | null;
  /** Free delivery from this items total (§8.4), 0 for every order; null for none. Admin only (§8.10). */
  freeDeliveryFrom: number | null;
  /** Who pays the waived fee [Owner, 2026-11-26: set per offer]. */
  freeDeliveryPaidBy: PaidBy;
  /** C1: "التوصيل العام (جدول المسافات)": priced by the distance table; changing it needs pricing.tiers.stores. */
  usesTiers: boolean;
  /** Where the store is: "الأقرب إليك" and the delivery distance. Required for delivery orders. */
  location: LatLng | null;
  /** عنوان المتجر as people say it ("المسلة، ميدان المسلة"): on every order's driver card; null without one. */
  addressText: string | null;
}

/** "زحمة" (L10 #21): the extra minutes a partner may add, whole minutes from 5 to 120 [Derived]. */
export const BUSY_MINUTES = { min: 5, max: 120 } as const;

/** A store as the admin dashboard sees it. */
export interface AdminStore extends StoreInput {
  id: number;
  /** Open at this moment (hours and the "closed now" switch). */
  isOpen: boolean;
  /** "زحمة" (L10 #21): the minutes the partner adds to the delivery time; null when not busy. */
  busyMinutes: number | null;
  /** The store's partner accounts (contract §2). */
  partners: StaffAccount[];
  productCount: number;
  createdAt: string;
}

/**
 * GET /v1/partner/store: the signed-in partner's own store (contract §11.1), with what حسابي's header
 * shows (L10, p05): the stars as customers see them, and the store's area.
 */
export type PartnerStore = Omit<AdminStore, 'partners'> & {
  /** null until the store has ratings. */
  rating: number | null;
  ratingCount: number;
  /** The zone's name; null without one. */
  area: string | null;
};

/** POST /v1/admin/stores: the store and its generated partner account, password shown once. */
export interface CreatedStore {
  store: AdminStore;
  partner: CreatedAccount;
}

/** A partner account in the admin's account lists, with its store (contract §11.2). */
export interface PartnerAccount extends StaffAccount {
  store: { id: number; name: string };
}

/** A store as the apps list it (contract §8.3). */
export interface CatalogStore {
  id: number;
  vertical: Vertical;
  name: string;
  logo: string | null;
  cover: string | null;
  /** With the minutes a busy store adds (L10 #21). */
  deliveryMinutes: number;
  /** "زحمة" (L10 #21): the partner said the store is busy; deliveryMinutes already counts it. */
  busy: boolean;
  /** For the chosen address (§8.7), or the base fee without one or without the store's location. */
  deliveryFee: number;
  minimumOrder: number;
  deliveredBy: DeliveredBy;
  layout: StoreLayout;
  pickupAllowed: boolean;
  isOpen: boolean;
  /**
   * "HH:MM" in Cairo when the store is closed by its hours, for "يفتح الساعة 11:00 ص" (§8.4); null
   * while it is open or closed by its switch.
   */
  opensAt: string | null;
  /** null shows "جديد" until the store has ratings (Phase 15). */
  rating: number | null;
  ratingCount: number;
  cuisineIds: number[];
  location: LatLng | null;
  /** Its offers (§8.10): the badges on its rows and the cards on its page. */
  offers: StoreOffers;
}

export interface Category {
  id: number;
  storeId: number;
  /**
   * A sub-category's main category: the market layout's category page shows the sub-categories as
   * circles (الكل, الخضار, الفاكهة…, §8.4). One level only; null for a main category.
   */
  parentId: number | null;
  name: string;
  /** The market layout's "الأقسام" grid shows it (§8.4). */
  image: string | null;
  sortOrder: number;
  productCount: number;
}

export interface Product {
  id: number;
  storeId: number;
  categoryId: number;
  name: string;
  description: string | null;
  price: number;
  /** The price before its discount, struck through beside the price; null for none (§8.4 "وفر 5.0 ج.م"). */
  oldPrice: number | null;
  /** Who pays the discount [Owner, 2026-11-26: set per offer]; set by the admin only. */
  discountPaidBy: PaidBy;
  /** "كيلو", "شريط 20 قرص"… */
  unit: string | null;
  /** The main photo: images[0], kept for app builds before D18. */
  image: string | null;
  /** D18: up to PRODUCT_IMAGES_MAX photos, the first the main one, swiped on the product sheet. */
  images: string[];
  /** D18: optional, shown on the product sheet. */
  calories: number | null;
  /** Off means "منتجات غير فعالة" (§11): the store page shows it greyed with "غير متوفر", and it cannot be ordered. */
  active: boolean;
  sortOrder: number;
  /** The product sheet's choices (§8.5), in order. */
  optionGroups: OptionGroup[];
  /** "المكونات الاساسية" (§8.5), in order. */
  ingredients: Ingredient[];
}

/** What the admin sets for a product's choices; saving replaces the old ones (§8.5). */
export interface ProductOptionsInput {
  optionGroups: { title: string; required: boolean; maxChoices: number; options: { name: string; priceDelta: number }[] }[];
  ingredients: string[];
}

/** A product in an admin list that spans stores (منتجات غير فعالة). */
export interface AdminProduct extends Product {
  storeName: string;
  categoryName: string;
}

/** GET /v1/catalog/stores/:id: the store with its categories and their active products. */
export interface StorePage extends CatalogStore {
  categories: (Category & { products: Product[] })[];
  /** "المواعيد" on the info sheet (L2 #5): "HH:MM" in Cairo; closing before opening runs past midnight. */
  hours: { opensAt: string; closesAt: string };
  /** The store's zone, "الحادقة" on the info sheet; null without one. */
  area: string | null;
  /** قسائمي (§8.4): the codes that work here now, the store's own and the app's. */
  vouchers: Voucher[];
}

/** PUT /v1/admin/products/:id/discount: a product discount is the admin's (§8.10) [Owner, 2026-11-26]. */
export interface ProductDiscountInput {
  /** Above the price; null ends the discount. */
  oldPrice: number | null;
  paidBy: PaidBy;
}

/** Cuisine circles on the restaurants list (§8.3). */
export interface Cuisine {
  id: number;
  name: string;
  image: string | null;
  sortOrder: number;
}

/** The invite card's rewards (§8.2, §8.17), from the admin's invite settings (Phase 19). */
export interface InviteRewards {
  /** What the customer earns per friend. */
  reward: number;
  /** What the friend gets on signing up. */
  friendReward: number;
  /** Item 18 (additive; older builds read only the two above). */
  timing: InviteTiming;
  rewardForm: InviteRewardForm;
  rewardKind: InviteRewardKind;
  rewardPercent: number;
  texts: InviteTexts;
}


/** GET /v1/catalog/home: what the customer home shows (§8.2). */
export interface HomeScreen {
  tiles: HomeTile[];
  invite: InviteRewards;
  /** The admin's banners in order: the carousel's slides and the rails (§8.2). */
  banners: HomeBanner[];
  /** The coloured store sections in order, each with at least one store customers can see (L1 #2). */
  sections: HomeSection[];
  /**
   * H2: the blocks to draw under the header and the order strip, in the admin's order. Only shown blocks
   * with something in them; a section or rail block names one of `sections` or the rail `banners`.
   */
  layout: HomeBlock[];
  /** H3: the admin's words and pictures for the fixed blocks. */
  texts: HomeTexts;
}

/** H3: longest heading or tile title the admin may set. */
export const HOME_TEXT_MAX = 60;

/**
 * H3 (GET/PUT /v1/admin/home-texts, and `texts` on home): the admin's words and pictures for the home's
 * fixed blocks. A null title keeps the app's own words (translated); a null picture keeps the tile's
 * gradient and icon.
 */
export interface HomeTexts {
  /** Over the banner carousel ("العروض اللي تستاهل تجربها دلوقتي…"). */
  carouselTitle: string | null;
  /** Over نقاطي and المحفظة ("استخدم ووفر" in Tawsilty); null: no heading (lamha). */
  pointsTitle: string | null;
  /** Over the offer tiles ("العروض والكوبونات"). */
  offersTitle: string | null;
  offerTiles: Record<OfferKind, { title: string | null; image: string | null }>;
}

/**
 * H2: the blocks of the customer home the admin orders and shows or hides. One each of the fixed ones;
 * one `section` per coloured section and one `rail` per rail banner. The header and the order strip are
 * always on top and are not blocks. H5 (lamha): `stores` is "كل المطاعم" with its sort and filter chips;
 * `cartbar` is the floating "شوف الفاتورة" bar (its place in the order does not matter). Both start hidden.
 */
export const HOME_BLOCK_KINDS = ['points', 'tiles', 'carousel', 'invite', 'offers', 'stores', 'cartbar', 'section', 'rail'] as const;
export type HomeBlockKind = (typeof HOME_BLOCK_KINDS)[number];

/** A block on home: `id` is the section's or the rail banner's, null for the others. */
export interface HomeBlock {
  kind: HomeBlockKind;
  id: number | null;
}

/** A block's key in the layout: "tiles", "section:3", "rail:7". */
export const homeBlockKey = (b: HomeBlock): string => (b.id === null ? b.kind : `${b.kind}:${b.id}`);

/** /v1/admin/home-layout: every block, in order, as the admin arranges it. */
export interface AdminHomeBlock extends HomeBlock {
  key: string;
  visible: boolean;
  /** A section's title or a rail's store; null for the fixed blocks. */
  title: string | null;
  image: string | null;
  /** False for a rail whose banner is switched off on its own page: it stays off whatever its switch here. */
  active: boolean;
  /** H6: the zones it shows in; empty: every zone. */
  zoneIds: number[];
}

/** PUT /v1/admin/home-layout: every block's key once, in the new order, with its switch (and H6 zones; left out: every zone). */
export interface HomeLayoutInput {
  blocks: { key: string; visible: boolean; zoneIds?: number[] }[];
}

/** A coloured band on home ("الأكثر طلباً 🔥"): a title, a round picture and a sideways list of stores (L1 #2). */
export interface HomeSection {
  id: number;
  title: string;
  image: string | null;
  /** The band's colour and its text colour, "#RRGGBB". */
  background: string;
  ink: string;
  stores: CatalogStore[];
}

/** /v1/admin/home-sections: a section as the admin edits it. */
export interface AdminHomeSection {
  id: number;
  title: string;
  image: string | null;
  background: string;
  ink: string;
  sortOrder: number;
  /** In the order they show. */
  storeIds: number[];
}

/** A home tile (§8.2): it opens a vertical's list or one pinned store. */
export interface HomeTile {
  id: number;
  label: string;
  image: string | null;
  /** "سريع", "الماكيز"… */
  badge: string | null;
  row: TileRow;
  sortOrder: number;
  targetVertical: Vertical | null;
  targetStoreId: number | null;
  /** The only stores a tile opening a type lists (owner, 2026-12-31); empty lists the whole type. */
  storeIds: number[];
}

/** D18: photos a product may have, and the most calories it may say. */
export const PRODUCT_IMAGES_MAX = 6;
export const CALORIES_MAX = 10_000;

/**
 * D18: a product's photos after a save. `images` sent replaces them (each once, up to the max);
 * an old form or app build sending only `image` changes the main one and keeps the rest; null takes
 * the main one away. Undefined when neither is sent.
 */
export function imagesAfter(current: string[], change: { image?: string | null; images?: string[] }): string[] | undefined {
  if (change.images !== undefined) return [...new Set(change.images)].slice(0, PRODUCT_IMAGES_MAX);
  if (change.image === undefined) return undefined;
  const rest = current.slice(1).filter((p) => p !== change.image);
  return change.image === null ? rest : [change.image, ...rest].slice(0, PRODUCT_IMAGES_MAX);
}

/** D18: typed calories (Arabic digits too): null for none (left empty), undefined for not a whole number up to the max. */
export function parseCalories(typed: string): number | null | undefined {
  const text = typed.trim().replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
  if (!text) return null;
  if (!/^\d+$/.test(text)) return undefined;
  const n = Number(text);
  return n <= CALORIES_MAX ? n : undefined;
}

/** D18 صور المنتجات: GET /v1/admin/product-images?storeId=&missing= */
export interface ProductImagesRow {
  id: number;
  name: string;
  storeId: number;
  storeName: string;
  categoryName: string;
  active: boolean;
  images: string[];
}
