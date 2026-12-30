// تحميل بيانات المتجر (item 16): a store's whole data as a file the admin can edit and upload again.
import { CATALOG, DELIVERED_BY, type DeliveredBy, PRODUCT_IMAGES_MAX, STORE_LAYOUTS, type StoreLayout } from './catalog.js';
import type { ApiErrorCode } from './auth.js';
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
  /** Left out by a file downloaded before the field existed: the store keeps its own. */
  addressText?: string | null;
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
export const STORE_FILE_FIELDS: { key: keyof StoreSnapshotStore; label: string; kind: FieldKind; optional?: boolean; /** A file without its row keeps the store's value. */ mayMiss?: boolean }[] = [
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
  { key: 'addressText', label: 'العنوان', kind: 'text', optional: true, mayMiss: true },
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
  if (value === null || value === undefined) return null;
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

// ── Reading a file back (D3b) ──────────────────────────────────────────────

/** Where an uploaded file is wrong: the sheet, its row as the spreadsheet counts (the header is 1), and why. */
export interface StoreFileProblem {
  sheet: string;
  /** Null for the sheet as a whole. */
  row: number | null;
  message: string;
}

const SHEET_ORDER: string[] = Object.values(STORE_FILE_SHEETS).map((s) => s.name);
const byPlace = (a: StoreFileProblem, b: StoreFileProblem) => SHEET_ORDER.indexOf(a.sheet) - SHEET_ORDER.indexOf(b.sheet) || (a.row ?? 0) - (b.row ?? 0);

const ARABIC_DIGITS = /[٠-٩]/g;
const westernDigits = (text: string) => text.replace(ARABIC_DIGITS, (d) => String(d.charCodeAt(0) - 0x0660));
const TIME = /^([01]?\d|2[0-3]):([0-5]\d)(:[0-5]\d)?$/;
/** What the API keeps: "09:00". */
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const MAX_MONEY = 100_000;
const IMAGE_PATH = /^\/uploads\/[A-Za-z0-9/_.-]+$/;
const IMAGE_URL = /^https?:\/\/\S{1,1000}$/;

/** A cell's text, or null when empty. */
function textOf(cell: StoreFileCell | undefined): string | null {
  if (cell === null || cell === undefined) return null;
  const text = String(cell).trim();
  return text === '' ? null : text;
}

type Read<T> = { ok: true; value: T } | { ok: false; message: string };

function readNumber(cell: StoreFileCell | undefined): Read<number | null> {
  if (typeof cell === 'number') return { ok: true, value: cell };
  const text = textOf(cell);
  if (text === null) return { ok: true, value: null };
  const n = Number(westernDigits(text).replace(/[٫]/g, '.').replace(/[,،]/g, ''));
  return Number.isFinite(n) ? { ok: true, value: n } : { ok: false, message: 'لازم يكون رقم' };
}

function readBool(cell: StoreFileCell | undefined): Read<boolean | null> {
  const text = textOf(cell)?.toLowerCase();
  if (text === undefined || text === null) return { ok: true, value: null };
  if ([YES, 'yes', 'true', '1', 'y'].includes(text)) return { ok: true, value: true };
  if ([NO, 'no', 'false', '0', 'n'].includes(text)) return { ok: true, value: false };
  return { ok: false, message: 'اكتب نعم أو لا' };
}

function readTime(cell: StoreFileCell | undefined): Read<string | null> {
  const text = textOf(cell);
  if (text === null) return { ok: true, value: null };
  const m = TIME.exec(westernDigits(text));
  return m ? { ok: true, value: `${m[1]!.padStart(2, '0')}:${m[2]}` } : { ok: false, message: 'الوقت يكون HH:MM' };
}

/** A key cell: Excel may turn "31" into the number 31. */
const keyOf = (cell: StoreFileCell | undefined): string | null => (typeof cell === 'number' ? String(cell) : textOf(cell));

/** A sheet's rows as records by header, with each row's spreadsheet number. */
interface SheetRows {
  rows: { row: number; get: (column: string) => StoreFileCell | undefined }[];
}

function sheetRows(sheets: StoreFileSheet[], def: { name: string; columns: readonly string[] }, required: readonly string[], problems: StoreFileProblem[]): SheetRows | null {
  const sheet = sheets.find((s) => s.name.trim() === def.name);
  if (!sheet) {
    problems.push({ sheet: def.name, row: null, message: 'الورقة مش موجودة في الملف' });
    return null;
  }
  const at = new Map(sheet.columns.map((c, i) => [String(c ?? '').trim(), i]));
  const missing = required.filter((c) => !at.has(c));
  for (const c of missing) problems.push({ sheet: def.name, row: 1, message: `عمود «${c}» مش موجود` });
  if (missing.length) return null;
  return {
    rows: sheet.rows
      .map((cells, i) => ({ row: i + 2, get: (column: string) => (at.has(column) ? cells[at.get(column)!] : undefined) }))
      // A row with nothing in it is a gap the person left, not a row.
      .filter((r) => [...at.keys()].some((c) => textOf(r.get(c)) !== null)),
  };
}

/**
 * The file's sheets back to a store, reading what people type in Excel (numbers as text, Arabic
 * digits, نعم/لا or yes/no, 9:00). Any cell it cannot read is a problem with its sheet and row, and
 * then there is no snapshot. The rules between rows are storeSnapshotProblems'.
 */
export function readStoreFile(sheets: StoreFileSheet[]): { snapshot: StoreSnapshot | null; problems: StoreFileProblem[] } {
  const problems: StoreFileProblem[] = [];
  const S = STORE_FILE_SHEETS;
  const storeSheet = sheetRows(sheets, S.store, ['الحقل', 'القيمة'], problems);
  const cuisineSheet = sheetRows(sheets, S.cuisines, S.cuisines.columns, problems);
  const categorySheet = sheetRows(sheets, S.categories, S.categories.columns, problems);
  const productSheet = sheetRows(sheets, S.products, S.products.columns.filter((c) => !c.startsWith('صورة ')).concat('صورة 1'), problems);
  const optionSheet = sheetRows(sheets, S.options, S.options.columns, problems);
  const ingredientSheet = sheetRows(sheets, S.ingredients, S.ingredients.columns, problems);

  const fail = (sheet: string, row: number, column: string, message: string) => problems.push({ sheet, row, message: `${column}: ${message}` });
  /** Reads a cell with `read`; a failure is noted and gives null. */
  const cell = <T>(sheet: string, row: number, column: string, read: Read<T>): T | null => {
    if (read.ok) return read.value;
    fail(sheet, row, column, read.message);
    return null;
  };

  const store: Partial<Record<keyof StoreSnapshotStore, unknown>> = {};
  if (storeSheet) {
    const byLabel = new Map(storeSheet.rows.map((r) => [textOf(r.get('الحقل')) ?? '', r]));
    for (const f of STORE_FILE_FIELDS) {
      const r = byLabel.get(f.label);
      if (!r) {
        if (f.mayMiss) continue;
        problems.push({ sheet: S.store.name, row: null, message: `الحقل «${f.label}» مش موجود` });
        continue;
      }
      const raw = r.get('القيمة');
      const kind = f.kind;
      let value: unknown;
      if (kind === 'bool') value = cell(S.store.name, r.row, f.label, readBool(raw));
      else if (kind === 'number') value = cell(S.store.name, r.row, f.label, readNumber(raw));
      else if (kind === 'time') value = cell(S.store.name, r.row, f.label, readTime(raw));
      else if (typeof kind === 'object') {
        const code = textOf(raw)?.toLowerCase() ?? null;
        if (code !== null && !kind.codes.includes(code)) fail(S.store.name, r.row, f.label, `قيمة غير معروفة «${textOf(raw)}» (المسموح: ${kind.codes.join(' / ')})`);
        value = code;
      } else value = textOf(raw);
      if (value === null && !f.optional && kind !== 'text') {
        if (!problems.some((p) => p.sheet === S.store.name && p.row === r.row)) fail(S.store.name, r.row, f.label, 'مطلوب');
      }
      store[f.key] = value;
    }
  }

  const cuisines = cuisineSheet ? cuisineSheet.rows.map((r) => textOf(r.get('الاسم'))).filter((n): n is string => n !== null) : [];

  const categories: StoreSnapshotCategory[] = (categorySheet?.rows ?? []).map((r) => {
    const sheet = S.categories.name;
    return {
      key: keyOf(r.get('الرقم')),
      parent: keyOf(r.get('القسم الأب')),
      name: textOf(r.get('الاسم')) ?? '',
      image: textOf(r.get('الصورة')),
      sortOrder: cell(sheet, r.row, 'الترتيب', readNumber(r.get('الترتيب'))) ?? 0,
      appPercent: cell(sheet, r.row, 'نسبة التطبيق %', readNumber(r.get('نسبة التطبيق %'))),
    };
  });

  const products: StoreSnapshotProduct[] = (productSheet?.rows ?? []).map((r) => {
    const sheet = S.products.name;
    const num = (column: string) => cell(sheet, r.row, column, readNumber(r.get(column)));
    const paidBy = textOf(r.get('الخصم على'))?.toLowerCase() ?? 'store';
    if (!(PAID_BY as readonly string[]).includes(paidBy)) fail(sheet, r.row, 'الخصم على', `قيمة غير معروفة «${paidBy}» (المسموح: ${PAID_BY.join(' / ')})`);
    return {
      key: keyOf(r.get('الرقم')),
      category: keyOf(r.get('القسم')) ?? '',
      name: textOf(r.get('الاسم')) ?? '',
      description: textOf(r.get('الوصف')),
      price: num('السعر') ?? Number.NaN,
      oldPrice: num('السعر قبل الخصم'),
      discountPaidBy: paidBy as PaidBy,
      unit: textOf(r.get('الوحدة')),
      images: imageColumns.map((c) => textOf(r.get(c))).filter((u): u is string => u !== null),
      calories: num('السعرات'),
      active: cell(sheet, r.row, 'متاح', readBool(r.get('متاح'))) ?? true,
      sortOrder: num('الترتيب') ?? 0,
      appPercent: num('نسبة التطبيق %'),
      optionGroups: [],
      ingredients: [],
    };
  });

  const productByKey = new Map(products.filter((p) => p.key !== null).map((p) => [p.key!, p]));
  const productOf = (sheet: string, row: number, key: string | null) => {
    // Without a readable المنتجات sheet that problem is reported once, not on every row here.
    if (!productSheet) return undefined;
    const product = key === null ? undefined : productByKey.get(key);
    if (!product) problems.push({ sheet, row, message: `المنتج «${key ?? ''}» مش موجود في ورقة المنتجات` });
    return product;
  };

  for (const r of optionSheet?.rows ?? []) {
    const sheet = S.options.name;
    const product = productOf(sheet, r.row, keyOf(r.get('المنتج')));
    const title = textOf(r.get('المجموعة')) ?? '';
    const required = cell(sheet, r.row, 'مطلوب', readBool(r.get('مطلوب'))) ?? false;
    const maxChoices = cell(sheet, r.row, 'أقصى اختيارات', readNumber(r.get('أقصى اختيارات'))) ?? 1;
    const name = textOf(r.get('الاختيار'));
    const priceDelta = cell(sheet, r.row, 'فرق السعر', readNumber(r.get('فرق السعر'))) ?? 0;
    if (!product) continue;
    let group = product.optionGroups.find((g) => g.title === title);
    if (!group) {
      group = { title, required, maxChoices, options: [] };
      product.optionGroups.push(group);
    } else {
      if (group.required !== required) fail(sheet, r.row, 'مطلوب', 'مختلف عن أول صف في نفس المجموعة');
      if (group.maxChoices !== maxChoices) fail(sheet, r.row, 'أقصى اختيارات', 'مختلف عن أول صف في نفس المجموعة');
    }
    if (name !== null) group.options.push({ name, priceDelta });
  }

  for (const r of ingredientSheet?.rows ?? []) {
    const product = productOf(S.ingredients.name, r.row, keyOf(r.get('المنتج')));
    const name = textOf(r.get('المكون'));
    if (product && name !== null) product.ingredients.push(name);
  }

  problems.sort(byPlace);
  if (problems.length) return { snapshot: null, problems };
  return { snapshot: { store: store as unknown as StoreSnapshotStore, cuisines, categories, products }, problems };
}

/** One CSV back to its sheets (the "الورقة" column says which); a cell the download guarded loses its '. */
export function parseStoreCsv(text: string): StoreFileSheet[] {
  const records = csvRecords(text.replace(/^﻿/, ''));
  const header = (records[0] ?? []).map((h) => h.trim());
  const sheetAt = header.indexOf(CSV_SHEET_COLUMN);
  if (sheetAt < 0) throw new Error(`عمود «${CSV_SHEET_COLUMN}» مش موجود في أول سطر`);
  const sheets = new Map<string, StoreFileSheet>();
  const columns = header.filter((_, i) => i !== sheetAt);
  for (const record of records.slice(1)) {
    if (record.every((v) => v.trim() === '')) continue;
    const name = (record[sheetAt] ?? '').trim();
    if (!sheets.has(name)) sheets.set(name, { name, columns, rows: [] });
    sheets.get(name)!.rows.push(
      header
        .map((_, i) => record[i] ?? '')
        .filter((_, i) => i !== sheetAt)
        .map((v) => (v === '' ? null : /^'[=+\-@\t\r]/.test(v) ? v.slice(1) : v)),
    );
  }
  return [...sheets.values()];
}

/** RFC 4180 records: quoted fields may hold commas, quotes ("") and line breaks. */
function csvRecords(text: string): string[][] {
  const records: string[][] = [];
  let record: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"' && field === '') quoted = true;
    else if (c === ',') {
      record.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      record.push(field);
      records.push(record);
      record = [];
      field = '';
    } else field += c;
  }
  if (quoted) throw new Error('الملف فيه علامة تنصيص (") مش مقفولة');
  if (field !== '' || record.length) {
    record.push(field);
    records.push(record);
  }
  return records;
}

// ── The rules between rows ───────────────────────────────────────────────

const isMoney = (n: number | null, max = MAX_MONEY) => n !== null && Number.isFinite(n) && n >= 0 && n <= max && Math.round(n * 100) === Math.round(n * 100 * 1e6) / 1e6;
const isPercent = (n: number | null) => n === null || (Number.isFinite(n) && n >= 0 && n <= 100);
const isImage = (v: string | null) => v === null || IMAGE_PATH.test(v) || IMAGE_URL.test(v);
const IMAGE_RULE = 'مسار من /uploads أو رابط http(s)';
const NAME_MAX = 120;

/** Products one file may hold; a market's whole catalog is several thousand. */
export const STORE_FILE_PRODUCTS_MAX = 20_000;
/** The biggest upload the API and nginx take (preview and save send the whole file as JSON). */
export const STORE_FILE_BODY_MAX = 20 * 1024 * 1024;
/** The upload's size as sent: UTF-8 bytes, so an Arabic letter counts 2. */
export function storeFileBodyBytes(snapshot: StoreSnapshot): number {
  // Counted by hand: this package builds without DOM or Node types, so no TextEncoder or Buffer.
  const text = JSON.stringify({ snapshot });
  let bytes = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 0x80) bytes += 1;
    else if (code < 0x800) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length) {
      bytes += 4; // a pair of UTF-16 halves is one 4-byte letter (an emoji)
      i++;
    } else bytes += 3;
  }
  return bytes;
}

/** The row each product's choices start on in the الإضافات sheet, as storeFileSheets writes them. */
function optionRows(products: StoreSnapshotProduct[]): Map<StoreSnapshotProduct['optionGroups'][number], number> {
  const rows = new Map<StoreSnapshotProduct['optionGroups'][number], number>();
  let row = 2;
  for (const p of products) {
    for (const g of p.optionGroups) {
      rows.set(g, row);
      row += Math.max(1, g.options.length);
    }
  }
  return rows;
}

/**
 * What a store file breaks, with the sheet and row storeFileSheets would put it on: the rules the
 * store and product forms keep (required zone, HH:MM hours, busy 5–120, sub-categories one level
 * deep, every reference to a row of the file, limits of the choices).
 */
export function storeSnapshotProblems(s: StoreSnapshot): StoreFileProblem[] {
  const problems: StoreFileProblem[] = [];
  const S = STORE_FILE_SHEETS;
  const storeRow = (key: keyof StoreSnapshotStore) => STORE_FILE_FIELDS.findIndex((f) => f.key === key) + 2;
  const atStore = (key: keyof StoreSnapshotStore, message: string) => problems.push({ sheet: S.store.name, row: storeRow(key), message });
  const st = s.store;

  if (!st.name || st.name.length > NAME_MAX) atStore('name', 'اسم المتجر مطلوب (120 حرف بالكتير)');
  if (!isImage(st.logo)) atStore('logo', `الشعار: ${IMAGE_RULE}`);
  if (!isImage(st.cover)) atStore('cover', `الغلاف: ${IMAGE_RULE}`);
  if (!(Number.isInteger(st.deliveryMinutes) && st.deliveryMinutes >= 1 && st.deliveryMinutes <= 600)) atStore('deliveryMinutes', 'مدة التوصيل (دقيقة): رقم صحيح من 1 لـ 600');
  if (!isMoney(st.minimumOrder)) atStore('minimumOrder', 'الحد الأدنى للطلب (ج.م): رقم من 0 لـ 100000');
  if (!isPercent(st.appPercent)) atStore('appPercent', 'نسبة التطبيق %: من 0 لـ 100');
  if (!HHMM.test(st.opensAt ?? '')) atStore('opensAt', 'يفتح: الوقت يكون HH:MM');
  if (!HHMM.test(st.closesAt ?? '')) atStore('closesAt', 'يقفل: الوقت يكون HH:MM');
  if (st.busyMinutes !== null && !(Number.isInteger(st.busyMinutes) && st.busyMinutes >= 5 && st.busyMinutes <= 120)) atStore('busyMinutes', 'زحمة (دقيقة): من 5 لـ 120 أو فاضي');
  if (!st.zone) atStore('zone', 'المنطقة مطلوبة');
  if ((st.lat === null) !== (st.lng === null)) atStore('lat', 'خط العرض وخط الطول: الاتنين أو ولا واحد');
  else if (st.lat !== null && !(Math.abs(st.lat) <= 90 && Math.abs(st.lng!) <= 180)) atStore('lat', 'خط العرض وخط الطول: إحداثيات غير صحيحة');
  if (st.addressText && st.addressText.length > CATALOG.addressMaxLength) atStore('addressText', `العنوان: ${CATALOG.addressMaxLength} حرف بالكتير`);
  if (st.freeDeliveryFrom !== null && !isMoney(st.freeDeliveryFrom)) atStore('freeDeliveryFrom', 'توصيل مجاني من (ج.م): رقم من 0 لـ 100000 أو فاضي');
  if (s.products.length > STORE_FILE_PRODUCTS_MAX) {
    problems.push({ sheet: S.products.name, row: null, message: `الملف فيه ${s.products.length} منتج، والحد ${STORE_FILE_PRODUCTS_MAX}` });
  }
  if (s.cuisines.length && st.vertical !== 'restaurant') problems.push({ sheet: S.cuisines.name, row: null, message: 'أنواع الأكل للمطاعم بس' });
  if (new Set(s.cuisines).size !== s.cuisines.length) problems.push({ sheet: S.cuisines.name, row: null, message: 'نوع أكل متكرر' });

  const categoryKeys = new Map<string, StoreSnapshotCategory>();
  for (const c of s.categories) if (c.key !== null && !categoryKeys.has(c.key)) categoryKeys.set(c.key, c);
  s.categories.forEach((c, i) => {
    const at = (message: string) => problems.push({ sheet: S.categories.name, row: i + 2, message });
    if (c.key !== null && categoryKeys.get(c.key) !== c) at(`الرقم «${c.key}» متكرر`);
    if (!c.name || c.name.length > NAME_MAX) at(c.name ? 'الاسم: 120 حرف بالكتير' : 'الاسم مطلوب');
    if (c.parent !== null) {
      const parent = categoryKeys.get(c.parent);
      if (!parent) at(`القسم الأب «${c.parent}» مش موجود في ورقة الأقسام`);
      else if (parent === c) at('القسم مينفعش يبقى أب لنفسه');
      else if (parent.parent !== null) at(`القسم الأب «${c.parent}» قسم فرعي؛ الأقسام الفرعية مستوى واحد بس`);
    }
    if (!isImage(c.image)) at(`الصورة: ${IMAGE_RULE}`);
    if (!Number.isInteger(c.sortOrder)) at('الترتيب: رقم صحيح');
    if (!isPercent(c.appPercent)) at('نسبة التطبيق %: من 0 لـ 100');
  });

  const groupRows = optionRows(s.products);
  const productKeys = new Set<string>();
  s.products.forEach((p, i) => {
    const at = (message: string) => problems.push({ sheet: S.products.name, row: i + 2, message });
    if (p.key !== null) {
      if (productKeys.has(p.key)) at(`الرقم «${p.key}» متكرر`);
      productKeys.add(p.key);
    }
    if (!categoryKeys.has(p.category)) at(`القسم «${p.category}» مش موجود في ورقة الأقسام`);
    if (!p.name || p.name.length > NAME_MAX) at(p.name ? 'الاسم: 120 حرف بالكتير' : 'الاسم مطلوب');
    if (p.description !== null && p.description.length > 1000) at('الوصف: 1000 حرف بالكتير');
    if (!isMoney(p.price)) at('السعر: رقم من 0 لـ 100000');
    if (p.oldPrice !== null && !isMoney(p.oldPrice)) at('السعر قبل الخصم: رقم من 0 لـ 100000 أو فاضي');
    if (!(PAID_BY as readonly string[]).includes(p.discountPaidBy)) at('الخصم على: store أو app');
    if (p.unit !== null && p.unit.length > 40) at('الوحدة: 40 حرف بالكتير');
    if (p.images.length > PRODUCT_IMAGES_MAX) at(`الصور: ${PRODUCT_IMAGES_MAX} بالكتير`);
    else if (!p.images.every(isImage)) at(`الصور: ${IMAGE_RULE}`);
    if (p.calories !== null && !(Number.isInteger(p.calories) && p.calories >= 0 && p.calories <= 10_000)) at('السعرات: رقم صحيح من 0 لـ 10000');
    if (!Number.isInteger(p.sortOrder)) at('الترتيب: رقم صحيح');
    if (!isPercent(p.appPercent)) at('نسبة التطبيق %: من 0 لـ 100');
    if (p.optionGroups.length > 10) at('مجموعات الإضافات: 10 بالكتير');
    if (p.ingredients.length > 30) problems.push({ sheet: S.ingredients.name, row: null, message: `المنتج «${p.name}»: 30 مكون بالكتير` });
    if (p.ingredients.some((n) => n.length > NAME_MAX)) problems.push({ sheet: S.ingredients.name, row: null, message: `المنتج «${p.name}»: اسم المكون 120 حرف بالكتير` });
    for (const g of p.optionGroups) {
      const atGroup = (message: string) => problems.push({ sheet: S.options.name, row: groupRows.get(g) ?? null, message });
      if (!g.title || g.title.length > NAME_MAX) atGroup(g.title ? 'المجموعة: 120 حرف بالكتير' : 'اسم المجموعة مطلوب');
      if (!g.options.length) atGroup(`المجموعة «${g.title}» محتاجة اختيار واحد على الأقل`);
      else if (g.options.length > 30) atGroup(`المجموعة «${g.title}»: 30 اختيار بالكتير`);
      if (!Number.isInteger(g.maxChoices) || g.maxChoices < 1) atGroup('أقصى اختيارات: رقم صحيح من 1');
      else if (g.options.length && g.maxChoices > g.options.length) atGroup(`أقصى اختيارات أكتر من عدد اختيارات المجموعة «${g.title}»`);
      if (g.options.some((o) => !o.name || o.name.length > NAME_MAX)) atGroup('اسم الاختيار مطلوب (120 حرف بالكتير)');
      if (g.options.some((o) => !isMoney(o.priceDelta))) atGroup('فرق السعر: رقم من 0 لـ 100000');
    }
  });
  return problems;
}

// ── What an upload changes ──────────────────────────────────────────────

export interface StoreFileChanges {
  adds: string[];
  changes: string[];
  deletes: string[];
}

/** POST …/import/preview: what the file would change, by name, and the totals for the dialog. */
export interface StoreFileDiff {
  /** The labels of the store's fields that change. */
  store: string[];
  cuisines: boolean;
  categories: StoreFileChanges;
  products: StoreFileChanges;
  adds: number;
  changes: number;
  deletes: number;
  /** A number the store does not have, once it has products (a new row takes a name, not a number). */
  problems: StoreFileProblem[];
}

/** JSON with every object's keys sorted, so two equal values compare equal whatever built them. */
const canon = (v: unknown): string =>
  Array.isArray(v)
    ? `[${v.map(canon).join(',')}]`
    : v !== null && typeof v === 'object'
      ? `{${Object.keys(v)
          .sort()
          .map((k) => `${JSON.stringify(k)}:${canon((v as Record<string, unknown>)[k])}`)
          .join(',')}}`
      : JSON.stringify(v ?? null);
const same = (a: unknown, b: unknown) => canon(a) === canon(b);
const NUMBER_KEY = /^\d+$/;

/** `ownNumbers`: a number the store does not have is the file's own, on a new row, not a mistake. */
function changesOf<T extends { key: StoreFileKey; name: string }>(sheet: string, current: T[], next: T[], problems: StoreFileProblem[], ownNumbers: boolean): StoreFileChanges {
  const now = new Map(current.map((r) => [r.key, r]));
  const kept = new Set<StoreFileKey>();
  const out: StoreFileChanges = { adds: [], changes: [], deletes: [] };
  next.forEach((row, i) => {
    const before = row.key === null ? undefined : now.get(row.key);
    if (before) {
      kept.add(row.key);
      if (!same({ ...before, key: null }, { ...row, key: null })) out.changes.push(row.name);
    } else if (!ownNumbers && row.key !== null && NUMBER_KEY.test(row.key)) {
      problems.push({ sheet, row: i + 2, message: `الرقم «${row.key}» مش موجود في المتجر ده؛ للصف الجديد اكتب اسم مش رقم أو سيبه فاضي` });
    } else out.adds.push(row.name);
  });
  for (const row of current) if (!kept.has(row.key)) out.deletes.push(row.name);
  return out;
}

/**
 * The store as it is (its snapshot) against the uploaded file: what would be added, changed and deleted.
 * A store without products takes a file that numbers its own rows 1, 2, 3 … (a market's catalog from
 * another system). One with products does not: such a number may be another product of this store, and
 * carts would then hold the wrong one.
 */
export function storeFileDiff(current: StoreSnapshot, next: StoreSnapshot): StoreFileDiff {
  const problems: StoreFileProblem[] = [];
  const ownNumbers = current.products.length === 0;
  const store = STORE_FILE_FIELDS.filter((f) => !(f.mayMiss && next.store[f.key] === undefined) && !same(current.store[f.key], next.store[f.key])).map((f) => f.label);
  const cuisines = !same([...current.cuisines].sort(), [...next.cuisines].sort());
  const categories = changesOf(STORE_FILE_SHEETS.categories.name, current.categories, next.categories, problems, ownNumbers);
  const products = changesOf(STORE_FILE_SHEETS.products.name, current.products, next.products, problems, ownNumbers);
  return {
    store,
    cuisines,
    categories,
    products,
    adds: categories.adds.length + products.adds.length,
    changes: store.length + (cuisines ? 1 : 0) + categories.changes.length + products.changes.length,
    deletes: categories.deletes.length + products.deletes.length,
    problems,
  };
}

/** Problems in the file's order: by sheet, then by row. */
export const sortStoreFileProblems = (problems: StoreFileProblem[]): StoreFileProblem[] => [...problems].sort(byPlace);

type Shape = 'string' | 'string?' | 'number' | 'number?' | 'boolean' | { list: Shape } | { [key: string]: Shape };

const GROUP_SHAPE: Shape = { title: 'string', required: 'boolean', maxChoices: 'number', options: { list: { name: 'string', priceDelta: 'number' } } };
const SNAPSHOT_SHAPE: Shape = {
  store: Object.fromEntries(
    STORE_FILE_FIELDS.filter((f) => !f.mayMiss).map((f) => [f.key, f.kind === 'bool' ? 'boolean' : f.kind === 'number' ? (f.optional ? 'number?' : 'number') : f.optional ? 'string?' : 'string']),
  ),
  cuisines: { list: 'string' },
  categories: { list: { key: 'string?', parent: 'string?', name: 'string', image: 'string?', sortOrder: 'number', appPercent: 'number?' } },
  products: {
    list: {
      key: 'string?',
      category: 'string',
      name: 'string',
      description: 'string?',
      price: 'number',
      oldPrice: 'number?',
      discountPaidBy: 'string',
      unit: 'string?',
      images: { list: 'string' },
      calories: 'number?',
      active: 'boolean',
      sortOrder: 'number',
      appPercent: 'number?',
      optionGroups: { list: GROUP_SHAPE },
      ingredients: { list: 'string' },
    },
  },
};

function shapeProblem(value: unknown, shape: Shape, path: string): string | null {
  if (typeof shape === 'string') {
    const optional = shape.endsWith('?');
    if (optional && value === null) return null;
    const type = optional ? shape.slice(0, -1) : shape;
    return typeof value === type && (type !== 'number' || Number.isFinite(value)) ? null : path;
  }
  if ('list' in shape && Object.keys(shape).length === 1) {
    // Only a guard against a malformed request: the real limits (STORE_FILE_PRODUCTS_MAX, the 20 MB
    // body) come back as problems the dashboard shows.
    if (!Array.isArray(value) || value.length > 100_000) return path;
    for (const [i, item] of value.entries()) {
      const problem = shapeProblem(item, shape.list as Shape, `${path}[${i}]`);
      if (problem) return problem;
    }
    return null;
  }
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return path;
  for (const [key, inner] of Object.entries(shape)) {
    const problem = shapeProblem((value as Record<string, unknown>)[key], inner as Shape, path ? `${path}.${key}` : key);
    if (problem) return problem;
  }
  return null;
}

/** The first field of an uploaded snapshot with the wrong type (a malformed request), or null. */
export const storeSnapshotShapeProblem = (value: unknown): string | null => {
  const problem = shapeProblem(value, SNAPSHOT_SHAPE, '');
  if (problem) return problem;
  const { store } = value as { store: Record<string, unknown> };
  const wrong = STORE_FILE_FIELDS.find((f) => f.mayMiss && store[f.key] !== undefined && shapeProblem(store[f.key], 'string?', f.key));
  return wrong ? `store.${wrong.key}` : null;
};

/** POST /v1/admin/stores/:id/import/preview: what the file changes, its problems, and the hash the save sends back. */
export interface StoreFilePreview {
  diff: StoreFileDiff;
  problems: StoreFileProblem[];
  hash: string;
}

/**
 * GET (and the answer of POST) /v1/admin/stores/:id/import: the store's last upload. `photos`: its new
 * links are being downloaded; `saving`: the store is being written; `none`: no upload since the API
 * started, so one the dashboard was following was cut off and saved nothing.
 */
export interface StoreImportStatus {
  state: 'none' | 'photos' | 'saving' | 'saved' | 'failed';
  photosDone: number;
  photosTotal: number;
  /** What a saved file changed. */
  diff: StoreFileDiff | null;
  /** The links that did not work, on every row they were: the file was saved without them. */
  skipped: StoreFileProblem[];
  /** Why it failed; null for an error with no code. */
  code: ApiErrorCode | null;
  problems: StoreFileProblem[];
}
