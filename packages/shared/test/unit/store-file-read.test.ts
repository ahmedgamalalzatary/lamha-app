import { describe, expect, it } from 'vitest';
import {
  parseStoreCsv,
  readStoreFile,
  STORE_FILE_BODY_MAX,
  STORE_FILE_PRODUCTS_MAX,
  STORE_FILE_SHEETS,
  storeFileBodyBytes,
  storeFileCsv,
  storeFileDiff,
  storeFileSheets,
  type StoreFileSheet,
  type StoreSnapshot,
  storeSnapshotProblems,
  storeSnapshotShapeProblem,
} from '../../src/store-file.js';

const BASE: StoreSnapshot = {
  store: {
    name: 'شاورما الساقية',
    vertical: 'restaurant',
    layout: 'list',
    logo: '/uploads/stores/logo.webp',
    cover: null,
    deliveryMinutes: 35,
    minimumOrder: 50,
    deliveredBy: 'platform',
    pickupAllowed: true,
    payoutOption: null,
    appPercent: 12.5,
    opensAt: '09:00',
    closesAt: '23:30',
    closedNow: false,
    busyMinutes: null,
    active: true,
    zone: 'المعادي',
    lat: 29.96,
    lng: 31.25,
    freeDeliveryFrom: null,
    freeDeliveryPaidBy: 'store',
    usesTiers: false,
    addressText: 'المسلة، ميدان المسلة',
  },
  cuisines: ['شاورما'],
  categories: [
    { key: '7', parent: null, name: 'سندوتشات', image: null, sortOrder: 0, appPercent: null },
    { key: '9', parent: '7', name: 'فراخ', image: '/uploads/c.webp', sortOrder: 1, appPercent: 10 },
  ],
  products: [
    {
      key: '41',
      category: '9',
      name: 'شاورما فراخ',
      description: 'بالثومية, "حار"\nسطر تاني',
      price: 85,
      oldPrice: 95,
      discountPaidBy: 'app',
      unit: null,
      images: ['/uploads/p1.webp', 'https://cdn.example.com/p2.jpg'],
      calories: 420,
      active: true,
      sortOrder: 0,
      appPercent: null,
      optionGroups: [
        { title: 'الحجم', required: true, maxChoices: 1, options: [{ name: 'كبير', priceDelta: 20 }, { name: 'صغير', priceDelta: 0 }] },
        { title: 'إضافات', required: false, maxChoices: 2, options: [{ name: 'جبنة', priceDelta: 10 }, { name: 'بطاطس', priceDelta: 5 }] },
      ],
      ingredients: ['خس', 'طماطم'],
    },
    {
      key: '42',
      category: '7',
      name: '=SUM(A1)',
      description: null,
      price: 30,
      oldPrice: null,
      discountPaidBy: 'store',
      unit: 'قطعة',
      images: [],
      calories: null,
      active: false,
      sortOrder: 1,
      appPercent: 5,
      optionGroups: [],
      ingredients: [],
    },
  ],
};

const copy = (): StoreSnapshot => JSON.parse(JSON.stringify(BASE)) as StoreSnapshot;
/** The sheets with one cell changed: the row (from 0 after the header) and the column by name. */
function withCell(sheetName: string, row: number, column: string, value: string | number | null): StoreFileSheet[] {
  const sheets = storeFileSheets(BASE);
  const sheet = sheets.find((s) => s.name === sheetName)!;
  sheet.rows[row]![sheet.columns.indexOf(column)] = value;
  return sheets;
}
const storeRow = (label: string) => storeFileSheets(BASE)[0]!.rows.findIndex((r) => r[0] === label);

describe('reading the store file back (item 16)', () => {
  it('gives back the same store from the sheets, and from the CSV', () => {
    const sheets = storeFileSheets(BASE);
    expect(readStoreFile(sheets)).toEqual({ snapshot: BASE, problems: [] });
    expect(readStoreFile(parseStoreCsv(storeFileCsv(sheets)))).toEqual({ snapshot: BASE, problems: [] });
  });

  it('reads what people type in Excel: numbers as text, Arabic digits, yes/no in either language, a time without its zero', () => {
    const sheets = withCell('المنتجات', 0, 'السعر', '٨٥');
    sheets[0]!.rows[storeRow('يفتح')]![1] = '9:00';
    sheets[0]!.rows[storeRow('استلام من المتجر')]![1] = 'yes';
    sheets.find((s) => s.name === 'الأقسام')!.rows[0]![0] = 7;
    expect(readStoreFile(sheets)).toEqual({ snapshot: BASE, problems: [] });
  });

  it('reads the sheets in any column order, and leaves extra columns alone', () => {
    const sheets = storeFileSheets(BASE).map((s) => ({ name: s.name, columns: [...s.columns].reverse().concat('ملاحظاتي'), rows: s.rows.map((r) => [...r].reverse().concat('x')) }));
    expect(readStoreFile(sheets).snapshot).toEqual(BASE);
  });

  it('names the sheet and row of every cell it cannot read (header = row 1)', () => {
    const sheets = withCell('المنتجات', 1, 'السعر', 'ثلاثين');
    sheets.find((s) => s.name === 'المنتجات')!.rows[0]![sheets[3]!.columns.indexOf('متاح')] = 'ربما';
    sheets[0]!.rows[storeRow('النوع')]![1] = 'bakery';
    const { snapshot, problems } = readStoreFile(sheets);
    expect(snapshot).toBeNull();
    expect(problems).toEqual([
      { sheet: 'المتجر', row: storeRow('النوع') + 2, message: 'النوع: قيمة غير معروفة «bakery» (المسموح: restaurant / market / pharmacy / courier)' },
      { sheet: 'المنتجات', row: 2, message: 'متاح: اكتب نعم أو لا' },
      { sheet: 'المنتجات', row: 3, message: 'السعر: لازم يكون رقم' },
    ]);
  });

  it('says which sheet or column is missing', () => {
    const sheets = storeFileSheets(BASE).filter((s) => s.name !== 'المكونات');
    sheets[3]!.columns[sheets[3]!.columns.indexOf('السعر')] = 'سعر';
    expect(readStoreFile(sheets).problems).toEqual([
      { sheet: 'المنتجات', row: 1, message: 'عمود «السعر» مش موجود' },
      { sheet: 'المكونات', row: null, message: 'الورقة مش موجودة في الملف' },
    ]);
  });

  it('builds each group from its option rows; a row that disagrees with its group is an error', () => {
    const sheets = withCell('الإضافات', 1, 'مطلوب', 'لا');
    expect(readStoreFile(sheets).problems).toEqual([{ sheet: 'الإضافات', row: 3, message: 'مطلوب: مختلف عن أول صف في نفس المجموعة' }]);
  });

  it('refuses choices or ingredients of a product the file does not have', () => {
    const sheets = withCell('المكونات', 0, 'المنتج', '77');
    expect(readStoreFile(sheets).problems).toEqual([{ sheet: 'المكونات', row: 2, message: 'المنتج «77» مش موجود في ورقة المنتجات' }]);
  });

  it('takes off the apostrophe the CSV put before text Excel could run, and reads quoted newlines', () => {
    const csv = storeFileCsv(storeFileSheets(BASE));
    const products = parseStoreCsv(csv).find((s) => s.name === STORE_FILE_SHEETS.products.name)!;
    const names = products.rows.map((r) => r[products.columns.indexOf('الاسم')]);
    expect(names).toEqual(['شاورما فراخ', '=SUM(A1)']);
    expect(products.rows[0]![products.columns.indexOf('الوصف')]).toBe('بالثومية, "حار"\nسطر تاني');
  });

  it('refuses a CSV without the sheet column', () => {
    expect(() => parseStoreCsv('﻿الاسم\r\nx\r\n')).toThrow('الورقة');
  });
});

describe('the rules a store file must keep (item 16)', () => {
  it('passes the exported store', () => {
    expect(storeSnapshotProblems(BASE)).toEqual([]);
  });

  it('checks the store: zone required, hours, busy minutes, both coordinates, cuisines only for restaurants', () => {
    const s = copy();
    s.store.zone = null;
    s.store.closesAt = '25:00';
    s.store.busyMinutes = 3;
    s.store.lng = null;
    s.store.vertical = 'market';
    expect(storeSnapshotProblems(s)).toEqual([
      { sheet: 'المتجر', row: storeRow('يقفل') + 2, message: 'يقفل: الوقت يكون HH:MM' },
      { sheet: 'المتجر', row: storeRow('زحمة (دقيقة)') + 2, message: 'زحمة (دقيقة): من 5 لـ 120 أو فاضي' },
      { sheet: 'المتجر', row: storeRow('المنطقة') + 2, message: 'المنطقة مطلوبة' },
      { sheet: 'المتجر', row: storeRow('خط العرض') + 2, message: 'خط العرض وخط الطول: الاتنين أو ولا واحد' },
      { sheet: 'المطابخ', row: null, message: 'أنواع الأكل للمطاعم بس' },
    ]);
  });

  it('checks categories: one level of sub-categories, a parent in the file, numbers once', () => {
    const s = copy();
    s.categories.push({ key: 'جديد', parent: '9', name: 'تحت فراخ', image: null, sortOrder: 2, appPercent: null });
    s.categories.push({ key: '7', parent: 'مفيش', name: '', image: 'ftp://x', sortOrder: 3, appPercent: 120 });
    expect(storeSnapshotProblems(s)).toEqual([
      { sheet: 'الأقسام', row: 4, message: 'القسم الأب «9» قسم فرعي؛ الأقسام الفرعية مستوى واحد بس' },
      { sheet: 'الأقسام', row: 5, message: 'الرقم «7» متكرر' },
      { sheet: 'الأقسام', row: 5, message: 'الاسم مطلوب' },
      { sheet: 'الأقسام', row: 5, message: 'القسم الأب «مفيش» مش موجود في ورقة الأقسام' },
      { sheet: 'الأقسام', row: 5, message: 'الصورة: مسار من /uploads أو رابط http(s)' },
      { sheet: 'الأقسام', row: 5, message: 'نسبة التطبيق %: من 0 لـ 100' },
    ]);
  });

  it('checks products and their choices', () => {
    const s = copy();
    s.products[1]!.category = 'x';
    s.products[1]!.price = -1;
    s.products[1]!.images = Array.from({ length: 7 }, (_, i) => `/uploads/${i}.webp`);
    s.products[0]!.optionGroups[1]!.maxChoices = 3;
    expect(storeSnapshotProblems(s)).toEqual([
      { sheet: 'الإضافات', row: 4, message: 'أقصى اختيارات أكتر من عدد اختيارات المجموعة «إضافات»' },
      { sheet: 'المنتجات', row: 3, message: 'القسم «x» مش موجود في ورقة الأقسام' },
      { sheet: 'المنتجات', row: 3, message: 'السعر: رقم من 0 لـ 100000' },
      { sheet: 'المنتجات', row: 3, message: 'الصور: 6 بالكتير' },
    ]);
  });
});

describe('what an upload will change (item 16)', () => {
  it('counts nothing for the same store', () => {
    expect(storeFileDiff(BASE, copy())).toEqual({
      store: [],
      cuisines: false,
      categories: { adds: [], changes: [], deletes: [] },
      products: { adds: [], changes: [], deletes: [] },
      adds: 0,
      changes: 0,
      deletes: 0,
      problems: [],
    });
  });

  it('lists additions, changes and deletions by name; a row without a number is new', () => {
    const next = copy();
    next.store.minimumOrder = 60;
    next.cuisines = ['شاورما', 'سندوتشات'];
    next.categories.push({ key: 'حلو', parent: null, name: 'حلويات', image: null, sortOrder: 2, appPercent: null });
    next.products[0]!.optionGroups[0]!.options[0]!.priceDelta = 25;
    next.products.splice(1, 1);
    next.products.push({ ...BASE.products[1]!, key: null, name: 'بسبوسة', category: 'حلو' });
    expect(storeFileDiff(BASE, next)).toMatchObject({
      store: ['الحد الأدنى للطلب (ج.م)'],
      cuisines: true,
      categories: { adds: ['حلويات'], changes: [], deletes: [] },
      products: { adds: ['بسبوسة'], changes: ['شاورما فراخ'], deletes: ['=SUM(A1)'] },
      adds: 2,
      changes: 3,
      deletes: 1,
      problems: [],
    });
  });

  it('refuses a number this store does not have: a new row takes a name, not a number', () => {
    const next = copy();
    next.products[1]!.key = '999';
    expect(storeFileDiff(BASE, next).problems).toEqual([
      { sheet: 'المنتجات', row: 3, message: 'الرقم «999» مش موجود في المتجر ده؛ للصف الجديد اكتب اسم مش رقم أو سيبه فاضي' },
    ]);
  });
});

describe('a file that numbers its own rows 1, 2, 3 … (a market\'s catalog, 2026-12-18)', () => {
  const numbered = () => {
    const next = copy();
    next.categories = [{ key: '1', parent: null, name: 'بقالة', image: null, sortOrder: 0, appPercent: null }];
    next.products = [1, 2, 3].map((n) => ({ ...BASE.products[1]!, key: String(n), name: `منتج ${n}`, category: '1' }));
    return next;
  };

  it('a store without products takes them all as new', () => {
    const diff = storeFileDiff({ ...copy(), products: [] }, numbered());
    expect(diff.problems).toEqual([]);
    expect(diff.products).toEqual({ adds: ['منتج 1', 'منتج 2', 'منتج 3'], changes: [], deletes: [] });
    expect(diff.categories.adds).toContain('بقالة');
  });

  it('a store with products still refuses them: its own numbers may be other products', () => {
    const next = numbered();
    next.products.forEach((p) => (p.key = `90${p.key}`));
    expect(storeFileDiff(BASE, next).problems.filter((p) => p.sheet === 'المنتجات')).toHaveLength(3);
  });
});

describe('the shape the upload sends (item 16)', () => {
  it('passes a snapshot, and names the first field of the wrong type', () => {
    expect(storeSnapshotShapeProblem(BASE)).toBeNull();
    expect(storeSnapshotShapeProblem({ store: 1 })).toBe('store');
    expect(storeSnapshotShapeProblem({ ...BASE, cuisines: [1] })).toBe('cuisines[0]');
    const s = copy();
    (s.products[0]!.optionGroups[0]!.options[0] as { priceDelta: unknown }).priceDelta = '20';
    expect(storeSnapshotShapeProblem(s)).toBe('products[0].optionGroups[0].options[0].priceDelta');
    const t = copy();
    (t.store as { pickupAllowed: unknown }).pickupAllowed = 'نعم';
    expect(storeSnapshotShapeProblem(t)).toBe('store.pickupAllowed');
  });

  it("passes a big market's file: more than 5,000 products is not a malformed request", () => {
    const s = copy();
    s.products = Array.from({ length: 8000 }, (_, i) => ({ ...BASE.products[1]!, key: null, name: `منتج ${i}` }));
    expect(storeSnapshotShapeProblem(s)).toBeNull();
  });
});

describe('how big a store file may be (item 16)', () => {
  it(`names a file with more than ${STORE_FILE_PRODUCTS_MAX} products, in the products sheet`, () => {
    const s = copy();
    s.products = Array.from({ length: STORE_FILE_PRODUCTS_MAX + 1 }, (_, i) => ({ ...BASE.products[1]!, key: null, name: `منتج ${i}` }));
    expect(storeSnapshotProblems(s)).toContainEqual({ sheet: 'المنتجات', row: null, message: `الملف فيه ${STORE_FILE_PRODUCTS_MAX + 1} منتج، والحد ${STORE_FILE_PRODUCTS_MAX}` });
  });

  it('measures the upload in bytes as it is sent (Arabic letters are 2 bytes), against the 20 MB the server takes', () => {
    expect(STORE_FILE_BODY_MAX).toBe(20 * 1024 * 1024);
    const s = copy();
    const text = JSON.stringify({ snapshot: s });
    const twoByte = text.match(/[\u0080-\u07ff]/g)?.length ?? 0;
    const threeByte = text.match(/[\u0800-\ud7ff\ue000-\uffff]/g)?.length ?? 0;
    expect(twoByte).toBeGreaterThan(0);
    expect(storeFileBodyBytes(s)).toBe(text.length + twoByte + 2 * threeByte);
    s.store.name = '🍔';
    expect(storeFileBodyBytes(s) - storeFileBodyBytes({ ...s, store: { ...s.store, name: 'a' } })).toBe(3);
  });
});

describe('the store address in the file (العنوان)', () => {
  const withAddress = (addressText: string | null): StoreSnapshot => ({ ...BASE, store: { ...BASE.store, addressText } });

  it('goes out to the file and comes back the same', () => {
    const { snapshot, problems } = readStoreFile(storeFileSheets(withAddress('المسلة، ميدان المسلة')));
    expect(problems).toEqual([]);
    expect(snapshot!.store.addressText).toBe('المسلة، ميدان المسلة');
  });

  it('a file downloaded before the field is still read, and leaves the address as it is', () => {
    const sheets = storeFileSheets(withAddress('المسلة، ميدان المسلة')).map((s) => ({ ...s, rows: s.rows.filter((r) => r[0] !== 'العنوان') }));
    const { snapshot, problems } = readStoreFile(sheets);
    expect(problems).toEqual([]);
    expect(storeSnapshotShapeProblem(snapshot)).toBeNull();
    expect(storeFileDiff(withAddress('المسلة، ميدان المسلة'), snapshot!).store).toEqual([]);
  });

  it('an emptied cell clears it, and the change is listed', () => {
    const { snapshot } = readStoreFile(storeFileSheets(withAddress(null)));
    expect(storeFileDiff(withAddress('المسلة'), snapshot!).store).toEqual(['العنوان']);
  });

  it('refuses one over 255 letters, or of the wrong type', () => {
    expect(storeSnapshotProblems(withAddress('م'.repeat(256))).map((p) => p.message)).toEqual(['العنوان: 255 حرف بالكتير']);
    expect(storeSnapshotProblems(withAddress('م'.repeat(255)))).toEqual([]);
    expect(storeSnapshotShapeProblem({ ...BASE, store: { ...BASE.store, addressText: 5 } })).toBe('store.addressText');
  });
});
