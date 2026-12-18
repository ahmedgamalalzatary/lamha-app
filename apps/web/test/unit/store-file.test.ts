import { readStoreFile, type StoreSnapshot, storeFileSheets } from '@tawsela/shared';
import { describe, expect, it } from 'vitest';
import { readWorkbook, storeWorkbook } from '@/features/stores/store-file';

const SNAPSHOT: StoreSnapshot = {
  store: {
    name: 'شاورما الساقية',
    vertical: 'restaurant',
    layout: 'list',
    logo: '/uploads/l.webp',
    cover: null,
    deliveryMinutes: 35,
    minimumOrder: 50,
    deliveredBy: 'platform',
    pickupAllowed: true,
    payoutOption: 'app_share',
    appPercent: 12.5,
    opensAt: '09:00',
    closesAt: '23:30',
    closedNow: false,
    busyMinutes: null,
    active: true,
    zone: 'المعادي',
    lat: 29.96,
    lng: 31.25,
    freeDeliveryFrom: 200,
    freeDeliveryPaidBy: 'app',
    usesTiers: true, addressText: 'المسلة، ميدان المسلة',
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
      name: '=SUM(A1)',
      description: 'بالثومية, "حار"',
      price: 85.5,
      oldPrice: 95,
      discountPaidBy: 'app',
      unit: null,
      images: ['/uploads/p1.webp', 'https://cdn.example.com/p2.jpg'],
      calories: 420,
      active: false,
      sortOrder: 0,
      appPercent: null,
      optionGroups: [{ title: 'الحجم', required: true, maxChoices: 1, options: [{ name: 'كبير', priceDelta: 20 }, { name: 'صغير', priceDelta: 0 }] }],
      ingredients: ['خس'],
    },
  ],
};

describe('the store file as Excel (item 16)', () => {
  it('writes the sheets and reads the same store back', async () => {
    const sheets = await readWorkbook(await storeWorkbook(storeFileSheets(SNAPSHOT)));
    expect(sheets.map((s) => s.name)).toEqual(['المتجر', 'المطابخ', 'الأقسام', 'المنتجات', 'الإضافات', 'المكونات']);
    expect(readStoreFile(sheets)).toEqual({ snapshot: SNAPSHOT, problems: [] });
  });
});
