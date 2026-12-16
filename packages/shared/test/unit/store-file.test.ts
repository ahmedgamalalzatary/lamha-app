import { describe, expect, it } from 'vitest';
import { STORE_FILE_SHEETS, storeFileCsv, storeFileSheets, type StoreSnapshot } from '../../src/store-file.js';

const SNAPSHOT: StoreSnapshot = {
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
  },
  cuisines: ['شاورما', 'سندوتشات'],
  categories: [
    { key: '7', parent: null, name: 'سندوتشات', image: null, sortOrder: 0, appPercent: null },
    { key: '9', parent: '7', name: 'فراخ', image: '/uploads/c.webp', sortOrder: 1, appPercent: 10 },
  ],
  products: [
    {
      key: '41',
      category: '9',
      name: 'شاورما فراخ',
      description: 'بالثومية, "حار"',
      price: 85,
      oldPrice: 95,
      discountPaidBy: 'app',
      unit: null,
      images: ['/uploads/p1.webp', '/uploads/p2.webp'],
      calories: 420,
      active: true,
      sortOrder: 0,
      appPercent: null,
      optionGroups: [
        { title: 'الحجم', required: true, maxChoices: 1, options: [{ name: 'كبير', priceDelta: 20 }, { name: 'صغير', priceDelta: 0 }] },
        { title: 'إضافات', required: false, maxChoices: 3, options: [] },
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

const sheet = (name: string) => storeFileSheets(SNAPSHOT).find((s) => s.name === name)!;

describe('the store file (item 16): sheets', () => {
  it('has the sheets in order, each with its Arabic headers', () => {
    expect(storeFileSheets(SNAPSHOT).map((s) => s.name)).toEqual(['المتجر', 'المطابخ', 'الأقسام', 'المنتجات', 'الإضافات', 'المكونات']);
    expect(STORE_FILE_SHEETS.products.columns.slice(0, 4)).toEqual(['الرقم', 'القسم', 'الاسم', 'الوصف']);
  });

  it('lists the store\'s fields as rows: label, value, and the codes it takes', () => {
    const rows = sheet('المتجر').rows;
    expect(sheet('المتجر').columns).toEqual(['الحقل', 'القيمة', 'ملاحظة']);
    expect(rows.find((r) => r[0] === 'اسم المتجر')).toEqual(['اسم المتجر', 'شاورما الساقية', '']);
    expect(rows.find((r) => r[0] === 'النوع')).toEqual(['النوع', 'restaurant', 'restaurant / market / pharmacy / courier']);
    expect(rows.find((r) => r[0] === 'استلام من المتجر')?.[1]).toBe('نعم');
    expect(rows.find((r) => r[0] === 'مقفول الآن')?.[1]).toBe('لا');
    expect(rows.find((r) => r[0] === 'طريقة الحساب')?.[1]).toBeNull();
    expect(rows.find((r) => r[0] === 'نسبة التطبيق %')?.[1]).toBe(12.5);
    expect(rows.find((r) => r[0] === 'يفتح')?.[1]).toBe('09:00');
    expect(rows.find((r) => r[0] === 'المنطقة')?.[1]).toBe('المعادي');
  });

  it('keeps the cuisines and the categories with their parents by number', () => {
    expect(sheet('المطابخ').rows).toEqual([['شاورما'], ['سندوتشات']]);
    expect(sheet('الأقسام').columns).toEqual(['الرقم', 'القسم الأب', 'الاسم', 'الصورة', 'الترتيب', 'نسبة التطبيق %']);
    expect(sheet('الأقسام').rows).toEqual([
      ['7', null, 'سندوتشات', null, 0, null],
      ['9', '7', 'فراخ', '/uploads/c.webp', 1, 10],
    ]);
  });

  it('puts each photo in its own column and the yes/no fields as نعم/لا', () => {
    const { columns, rows } = sheet('المنتجات');
    expect(columns.filter((c) => c.startsWith('صورة'))).toEqual(['صورة 1', 'صورة 2', 'صورة 3', 'صورة 4', 'صورة 5', 'صورة 6']);
    const at = (row: number, column: string) => rows[row]![columns.indexOf(column)];
    expect(at(0, 'صورة 1')).toBe('/uploads/p1.webp');
    expect(at(0, 'صورة 3')).toBeNull();
    expect(at(0, 'السعر قبل الخصم')).toBe(95);
    expect(at(0, 'الخصم على')).toBe('app');
    expect(at(0, 'متاح')).toBe('نعم');
    expect(at(1, 'متاح')).toBe('لا');
    expect(at(1, 'نسبة التطبيق %')).toBe(5);
  });

  it('writes one row per option, with its group beside it; a group without options keeps one row', () => {
    expect(sheet('الإضافات').columns).toEqual(['المنتج', 'المجموعة', 'مطلوب', 'أقصى اختيارات', 'الاختيار', 'فرق السعر']);
    expect(sheet('الإضافات').rows).toEqual([
      ['41', 'الحجم', 'نعم', 1, 'كبير', 20],
      ['41', 'الحجم', 'نعم', 1, 'صغير', 0],
      ['41', 'إضافات', 'لا', 3, null, null],
    ]);
    expect(sheet('المكونات').rows).toEqual([
      ['41', 'خس'],
      ['41', 'طماطم'],
    ]);
  });
});

describe('the store file (item 16): one CSV', () => {
  const csv = storeFileCsv(storeFileSheets(SNAPSHOT));
  const lines = csv.slice(1).split('\r\n');

  it('starts with a BOM so Excel reads the Arabic, and a sheet column on every row', () => {
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(lines[0]!.split(',')[0]).toBe('الورقة');
    expect(lines.slice(1).filter(Boolean).every((l) => STORE_FILE_SHEETS_NAMES.some((n) => l.startsWith(`${n},`)))).toBe(true);
  });

  it('shares a column between sheets that name it the same, once', () => {
    const header = lines[0]!.split(',');
    expect(header.filter((h) => h === 'الاسم')).toHaveLength(1);
    expect(header.filter((h) => h === 'الرقم')).toHaveLength(1);
  });

  it('quotes commas and quotes, and keeps text from running as a formula', () => {
    expect(csv).toContain('"بالثومية, ""حار"""');
    expect(csv).toContain(",'=SUM(A1),");
    expect(csv).not.toMatch(/,=SUM/);
  });

  it('leaves an empty value empty', () => {
    const header = lines[0]!.split(',');
    const cover = lines.find((l) => l.startsWith('المتجر,الغلاف'))!;
    expect(cover.split(',')[header.indexOf('القيمة')]).toBe('');
  });
});

const STORE_FILE_SHEETS_NAMES = ['المتجر', 'المطابخ', 'الأقسام', 'المنتجات', 'الإضافات', 'المكونات'];
