// تحميل بيانات المتجر (item 16): a store's whole data as a file the admin can edit and upload again.
import { DELIVERED_BY, type DeliveredBy, PRODUCT_IMAGES_MAX, STORE_LAYOUTS, type StoreLayout } from './catalog.js';
import { type Vertical, VERTICALS } from './enums.js';
import { PAID_BY, type PaidBy } from './offers.js';
import { PAYOUT_OPTIONS, type PayoutOption } from './order.js';

/** The store's own settings; the zone by its name, the hours as "HH:MM". */
export interface StoreSnapshotStore {
  name: string;
  vertical: Vertical;
  layout: StoreLayout;
  logo: string | null;
  cover: string | null;
  deliveryMinutes: number;
  minimumOrder: number;
  deliveredBy: DeliveredBy;
  pickupAllowed: boolean;
  /** Null follows the app's default (الإعدادات › رسوم التوصيل والدفع). */
  payoutOption: PayoutOption | null;
  appPercent: number | null;
  opensAt: string;
  closesAt: string;
  closedNow: boolean;
  busyMinutes: number | null;
  active: boolean;
  zone: string | null;
  lat: number | null;
  lng: number | null;
  freeDeliveryFrom: number | null;
  freeDeliveryPaidBy: PaidBy;
  usesTiers: boolean;
}

/**
 * A row's key: an existing row's id as text, or any new text for a row the file adds, so other rows
 * can name it (a new product's category). Null: a new row nothing refers to.
 */
export type StoreFileKey = string | null;

export interface StoreSnapshotCategory {
  key: StoreFileKey;
  /** The parent category's key (a sub-category, for the market layout); null at the top. */
  parent: string | null;
  name: string;
  image: string | null;
  sortOrder: number;
  appPercent: number | null;
}

export interface StoreSnapshotProduct {
  key: StoreFileKey;
  /** The category's key. */
  category: string;
  name: string;
  description: string | null;
  price: number;
  oldPrice: number | null;
  discountPaidBy: PaidBy;
  unit: string | null;
  images: string[];
  calories: number | null;
  active: boolean;
  sortOrder: number;
  appPercent: number | null;
  /** Replaced whole on upload, as the product form saves them. */
  optionGroups: { title: string; required: boolean; maxChoices: number; options: { name: string; priceDelta: number }[] }[];
  ingredients: string[];
}

/** GET /v1/admin/stores/:id/snapshot: everything the file holds. */
export interface StoreSnapshot {
  store: StoreSnapshotStore;
  /** Cuisine names from the shared list. */
  cuisines: string[];
  categories: StoreSnapshotCategory[];
  products: StoreSnapshotProduct[];
}

export type StoreFileCell = string | number | null;

export interface StoreFileSheet {
  name: string;
  columns: string[];
  rows: StoreFileCell[][];
}

export const YES = 'نعم';
export const NO = 'لا';
const yesNo = (b: boolean) => (b ? YES : NO);

type FieldKind = 'text' | 'number' | 'bool' | 'time' | 'image' | { codes: readonly string[] };

/** The المتجر sheet's rows, in order. */
export const STORE_FILE_FIELDS: { key: keyof StoreSnapshotStore; label: string; kind: FieldKind; optional?: boolean }[] = [
  { key: 'name', label: 'اسم المتجر', kind: 'text' },
  { key: 'vertical', label: 'النوع', kind: { codes: VERTICALS } },
  { key: 'layout', label: 'شكل الصفحة', kind: { codes: STORE_LAYOUTS } },
  { key: 'logo', label: 'الشعار', kind: 'image', optional: true },
  { key: 'cover', label: 'الغلاف', kind: 'image', optional: true },
  { key: 'deliveryMinutes', label: 'مدة التوصيل (دقيقة)', kind: 'number' },
  { key: 'minimumOrder', label: 'الحد الأدنى للطلب (ج.م)', kind: 'number' },
  { key: 'deliveredBy', label: 'التوصيل بواسطة', kind: { codes: DELIVERED_BY } },
  { key: 'pickupAllowed', label: 'استلام من المتجر', kind: 'bool' },
  { key: 'payoutOption', label: 'طريقة الحساب', kind: { codes: PAYOUT_OPTIONS }, optional: true },
  { key: 'appPercent', label: 'نسبة التطبيق %', kind: 'number', optional: true },
  { key: 'opensAt', label: 'يفتح', kind: 'time' },
  { key: 'closesAt', label: 'يقفل', kind: 'time' },
  { key: 'closedNow', label: 'مقفول الآن', kind: 'bool' },
  { key: 'busyMinutes', label: 'زحمة (دقيقة)', kind: 'number', optional: true },
  { key: 'active', label: 'ظاهر للعملاء', kind: 'bool' },
  { key: 'zone', label: 'المنطقة', kind: 'text', optional: true },
  { key: 'lat', label: 'خط العرض', kind: 'number', optional: true },
  { key: 'lng', label: 'خط الطول', kind: 'number', optional: true },
  { key: 'freeDeliveryFrom', label: 'توصيل مجاني من (ج.م)', kind: 'number', optional: true },
  { key: 'freeDeliveryPaidBy', label: 'التوصيل المجاني على', kind: { codes: PAID_BY } },
  { key: 'usesTiers', label: 'جدول المسافات', kind: 'bool' },
];

const imageColumns = Array.from({ length: PRODUCT_IMAGES_MAX }, (_, i) => `صورة ${i + 1}`);

/** Each sheet's name and headers; the upload reads them by these names. */
export const STORE_FILE_SHEETS = {
  store: { name: 'المتجر', columns: ['الحقل', 'القيمة', 'ملاحظة'] },
  cuisines: { name: 'المطابخ', columns: ['الاسم'] },
  categories: { name: 'الأقسام', columns: ['الرقم', 'القسم الأب', 'الاسم', 'الصورة', 'الترتيب', 'نسبة التطبيق %'] },
  products: {
    name: 'المنتجات',
    columns: ['الرقم', 'القسم', 'الاسم', 'الوصف', 'السعر', 'السعر قبل الخصم', 'الخصم على', 'الوحدة', ...imageColumns, 'السعرات', 'متاح', 'الترتيب', 'نسبة التطبيق %'],
  },
  options: { name: 'الإضافات', columns: ['المنتج', 'المجموعة', 'مطلوب', 'أقصى اختيارات', 'الاختيار', 'فرق السعر'] },
  ingredients: { name: 'المكونات', columns: ['المنتج', 'المكون'] },
} as const;

function storeCell(kind: FieldKind, value: StoreSnapshotStore[keyof StoreSnapshotStore]): StoreFileCell {
  if (value === null) return null;
  if (kind === 'bool') return yesNo(value as boolean);
  return value as string | number;
}

/** The snapshot as the file's sheets, in order. */
export function storeFileSheets(s: StoreSnapshot): StoreFileSheet[] {
  const sheet = (def: { name: string; columns: readonly string[] }, rows: StoreFileCell[][]): StoreFileSheet => ({ name: def.name, columns: [...def.columns], rows });
  return [
    sheet(
      STORE_FILE_SHEETS.store,
      STORE_FILE_FIELDS.map((f) => [f.label, storeCell(f.kind, s.store[f.key]), typeof f.kind === 'object' ? f.kind.codes.join(' / ') : '']),
    ),
    sheet(
      STORE_FILE_SHEETS.cuisines,
      s.cuisines.map((name) => [name]),
    ),
    sheet(
      STORE_FILE_SHEETS.categories,
      s.categories.map((c) => [c.key, c.parent, c.name, c.image, c.sortOrder, c.appPercent]),
    ),
    sheet(
      STORE_FILE_SHEETS.products,
      s.products.map((p) => [
        p.key,
        p.category,
        p.name,
        p.description,
        p.price,
        p.oldPrice,
        p.discountPaidBy,
        p.unit,
        ...imageColumns.map((_, i) => p.images[i] ?? null),
        p.calories,
        yesNo(p.active),
        p.sortOrder,
        p.appPercent,
      ]),
    ),
    sheet(
      STORE_FILE_SHEETS.options,
      s.products.flatMap((p) =>
        p.optionGroups.flatMap((g) => {
          const group = [p.key, g.title, yesNo(g.required), g.maxChoices];
          return g.options.length ? g.options.map((o) => [...group, o.name, o.priceDelta]) : [[...group, null, null]];
        }),
      ),
    ),
    sheet(
      STORE_FILE_SHEETS.ingredients,
      s.products.flatMap((p) => p.ingredients.map((name) => [p.key, name])),
    ),
  ];
}

/** The column that says which sheet a CSV row belongs to. */
export const CSV_SHEET_COLUMN = 'الورقة';

/** Text Excel would run as a formula gets a leading ' (the upload takes it off). */
const FORMULA_START = /^[=+\-@\t\r]/;

function csvCell(value: StoreFileCell): string {
  if (value === null) return '';
  let text = typeof value === 'number' ? String(value) : FORMULA_START.test(value) ? `'${value}` : value;
  if (/[",\r\n]/.test(text)) text = `"${text.replaceAll('"', '""')}"`;
  return text;
}

/**
 * The sheets as one CSV (UTF-8 with a BOM, so Excel reads the Arabic): a "الورقة" column names each
 * row's sheet, and the sheets' columns follow, a header shared by several sheets once.
 */
export function storeFileCsv(sheets: StoreFileSheet[]): string {
  const header: string[] = [CSV_SHEET_COLUMN];
  for (const s of sheets) for (const c of s.columns) if (!header.includes(c)) header.push(c);
  const lines = [header.map(csvCell).join(',')];
  for (const s of sheets) {
    const at = s.columns.map((c) => header.indexOf(c));
    for (const row of s.rows) {
      const line: StoreFileCell[] = header.map(() => null);
      line[0] = s.name;
      row.forEach((v, i) => (line[at[i]!] = v));
      lines.push(line.map(csvCell).join(','));
    }
  }
  return `﻿${lines.join('\r\n')}\r\n`;
}
