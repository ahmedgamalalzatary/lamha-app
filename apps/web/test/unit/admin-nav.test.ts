import { describe, expect, it } from 'vitest';
import { ADMIN_NAV_KEYS } from '@tawsela/shared';
import { ADMIN_NAV, activeHref, canOpen, filterNav, firstAllowed, isActive, navFor, navHrefs, PARTNER_NAV, pageTitle } from '@/features/nav/admin-nav';

const labels = (groups: ReturnType<typeof filterNav>) =>
  groups.map((g) => [g.label, ...g.items.map((i) => i.label)]);

describe('ADMIN_NAV (Tawsilty admin sidebar, contract §11)', () => {
  it('lists the sections in Tawsilty order', () => {
    expect(ADMIN_NAV.map((g) => g.label)).toEqual([
      'الرئيسية',
      'الطلبات',
      'العملاء',
      'الموردين',
      'المندوبين',
      'المكافآت والمخالفات',
      'المنتجات والكتالوج',
      'الشاشة الرئيسية',
      'التسويق والعروض',
      'المصاريف',
      'التقارير',
      'الإعدادات',
    ]);
  });

  it('keeps Tawsilty\'s two catalog pages first, then صور المنتجات (D18) and cuisines (A12, Phase 4)', () => {
    expect(ADMIN_NAV.find((g) => g.label === 'المنتجات والكتالوج')?.items.map((i) => i.href)).toEqual([
      '/products',
      '/products/inactive',
      '/products/images',
      '/catalog/cuisines',
    ]);
  });

  it('gathers every page that sets the app\'s home under الشاشة الرئيسية (H1)', () => {
    expect(ADMIN_NAV.find((g) => g.label === 'الشاشة الرئيسية')?.items).toEqual([
      { label: 'ترتيب الشاشة الرئيسية', href: '/home-screen' },
      { label: 'مربعات الرئيسية', href: '/home-screen/tiles' },
      { label: 'البنرات المتحركة', href: '/home-screen/carousel' },
      { label: 'الإعلانات المنبثقة', href: '/home-screen/popups' },
      { label: 'أقسام الرئيسية الملونة', href: '/home-screen/sections' },
      { label: 'أشرطة المنتجات', href: '/home-screen/rails' },
      { label: 'نصوص وصور الرئيسية', href: '/home-screen/texts' },
    ]);
  });

  it('puts the delivery zones (§8.9), the delivery fee and payment settings (§8.7), the distance table (C1), the send-anything prices (L7), the points rules (§8.16), the contact numbers (§8.14), the bell settings (A2), مساعد وصّل (E2), وصّلها (item 3), the admin accounts (A23), the change log (review F70) and the crash reports under الإعدادات', () => {
    expect(ADMIN_NAV.at(-1)?.items).toEqual([
      { label: 'المناطق', href: '/settings/zones' },
      { label: 'رسوم التوصيل والدفع', href: '/settings/delivery' },
      { label: 'جدول مسافات التوصيل', href: '/settings/delivery-tiers' },
      { label: 'أسعار ابعت أي حاجة', href: '/settings/send' },
      { label: 'النقاط', href: '/settings/points' },
      { label: 'أرقام التواصل', href: '/settings/support' },
      { label: 'الأسئلة المتكررة', href: '/settings/faq' },
      { label: 'الرد التلقائي', href: '/settings/auto-reply' },
      { label: 'التنبيهات', href: '/settings/notifications' },
      { label: 'مساعد وصّل', href: '/settings/bot' },
      { label: 'وصّلها', href: '/settings/game' },
      { label: 'حسابات الإدارة', href: '/settings/admins' },
      { label: 'سجل التغييرات', href: '/settings/audit' },
      { label: 'تقارير الأعطال', href: '/settings/crash-reports' },
    ]);
  });
});

describe('المندوبين › التصفير (D6)', () => {
  it('sits after نوبات العمل والقواعد', () => {
    expect(ADMIN_NAV.find((g) => g.label === 'المندوبين')?.items.map((i) => i.href)).toEqual(['/drivers', '/drivers/rules', '/drivers/settlement', '/drivers/map']);
  });
});

describe('المندوبين › الخريطة (live tracking, §11)', () => {
  it('comes last in المندوبين', () => {
    expect(ADMIN_NAV.find((g) => g.label === 'المندوبين')?.items.at(-1)).toEqual({ label: 'الخريطة', href: '/drivers/map' });
  });
});

describe('المكافآت والمخالفات (D5)', () => {
  it('has the records and the regulations, after المندوبين', () => {
    expect(ADMIN_NAV.find((g) => g.label === 'المكافآت والمخالفات')?.items).toEqual([
      { label: 'المكافآت والمخالفات', href: '/rewards-penalties' },
      { label: 'اللوائح', href: '/rewards-penalties/regulations' },
    ]);
    expect(pageTitle('/rewards-penalties/regulations')).toBe('اللوائح');
  });
});

describe('التقارير (D0: one page per report, as each arrives)', () => {
  it('lists the reports that exist', () => {
    expect(ADMIN_NAV.find((g) => g.label === 'التقارير')?.items).toEqual([
      { label: 'تقرير الإيرادات', href: '/reports/revenue' },
      { label: 'تقرير المصاريف', href: '/reports/expenses' },
      { label: 'تقرير الطلبات الملغية', href: '/reports/cancellations' },
      { label: 'تقرير ساعات الذروة', href: '/reports/peak-hours' },
      { label: 'تقرير سرعة القبول والتجهيز', href: '/reports/speed' },
      { label: 'تقرير الشكاوى والاقتراحات', href: '/reports/tickets' },
      { label: 'تقارير العملاء', href: '/reports/customers' },
      { label: 'العملاء الأوفياء لكل مورد', href: '/reports/loyal-customers' },
      { label: 'إحصائيات المندوبين', href: '/reports/couriers' },
      { label: 'إصدارات التطبيق', href: '/reports/app-versions' },
      { label: 'تقرير الزيارات', href: '/reports/traffic' },
    ]);
    expect(ADMIN_NAV.find((g) => g.label === 'المصاريف')?.items.map((i) => i.href)).toEqual(['/expenses', '/expenses/categories']);
  });
});

describe('PARTNER_NAV (the partner area, contract §11.1)', () => {
  it('lists the partner pages, all under /partner', () => {
    expect(PARTNER_NAV.map((g) => [g.label, g.href])).toEqual([
      ['الطلبات', '/partner/orders'],
      ['المنتجات', '/partner/products'],
      ['المتجر', '/partner/store'],
      ['التقارير', '/partner/reports'],
      ['الحساب', '/partner/account'],
    ]);
  });
});

describe('pageTitle', () => {
  it("names the page from the sidebar, and falls back to the area's name", () => {
    expect(pageTitle('/products/inactive')).toBe('منتجات غير فعالة');
    expect(pageTitle('/partner/store')).toBe('المتجر');
    expect(pageTitle('/')).toBe('الرئيسية');
    expect(pageTitle('/nowhere')).toBe('لوحة التحكم');
  });
});

describe('filterNav ("ابحث عن شاشة…")', () => {
  it('returns everything for an empty search', () => {
    expect(filterNav(ADMIN_NAV, '  ')).toEqual(ADMIN_NAV);
  });

  it('keeps only the matching pages, under their section', () => {
    expect(labels(filterNav(ADMIN_NAV, 'غير فعالة'))).toEqual([['المنتجات والكتالوج', 'منتجات غير فعالة']]);
  });

  it('keeps a whole section when its own name matches', () => {
    expect(labels(filterNav(ADMIN_NAV, 'التسويق'))).toEqual([['التسويق والعروض', 'الإشعارات التفاعلية', 'مكافآت الدعوة', 'الكوبونات والقسائم', 'خصومات المنتجات']]);
  });

  it('ignores alef and taa marbuta spelling differences', () => {
    expect(labels(filterNav(ADMIN_NAV, 'الاشعارات'))).toEqual([['التسويق والعروض', 'الإشعارات التفاعلية']]);
    expect(labels(filterNav(ADMIN_NAV, 'فعاله'))).toEqual([['المنتجات والكتالوج', 'منتجات غير فعالة']]);
  });

  it('returns nothing when no page matches', () => {
    expect(filterNav(ADMIN_NAV, 'zzz')).toEqual([]);
  });
});

describe('isActive', () => {
  it('marks the page and its sub-pages', () => {
    expect(isActive('/orders', '/orders')).toBe(true);
    expect(isActive('/orders/504578', '/orders')).toBe(true);
  });

  it('does not mark a page whose path only starts the same', () => {
    expect(isActive('/products-inactive', '/products')).toBe(false);
  });

  it('marks home only on home', () => {
    expect(isActive('/', '/')).toBe(true);
    expect(isActive('/orders', '/')).toBe(false);
  });
});

describe('activeHref', () => {
  it('marks only the most specific page: /products/inactive is not also /products', () => {
    const hrefs = ['/products', '/products/inactive', '/orders'];
    expect(activeHref('/products/inactive', hrefs)).toBe('/products/inactive');
    expect(activeHref('/products/12', hrefs)).toBe('/products');
    expect(activeHref('/settings', hrefs)).toBeUndefined();
  });

  it('reads every page of the sidebar, in sections or alone', () => {
    const all = navHrefs(ADMIN_NAV);
    expect(all).toContain('/');
    expect(all).toContain('/products/inactive');
  });
});

describe('staff permissions in the sidebar (A1)', () => {
  const staff = (keys: string[]) => ({ owner: false, keys });

  it('names a key for every admin page', () => {
    expect(navHrefs(ADMIN_NAV).filter((href) => !ADMIN_NAV_KEYS[href])).toEqual([]);
  });

  it('shows the owner everything', () => {
    expect(navFor(ADMIN_NAV, { owner: true, keys: [] })).toEqual(ADMIN_NAV);
  });

  it('shows only the pages the account may open, and drops empty sections', () => {
    expect(labels(navFor(ADMIN_NAV, staff(['orders.read', 'wallets.read'])))).toEqual([
      ['الطلبات', 'الطلبات'],
      ['العملاء', 'المحافظ'],
    ]);
  });

  it('keeps الرئيسية (a page itself) only with its key', () => {
    expect(navFor(ADMIN_NAV, staff(['dashboard.read'])).map((g) => g.label)).toEqual(['الرئيسية']);
  });

  it('a page inside a sidebar page follows it', () => {
    expect(canOpen('/stores/5', staff(['stores.read']))).toBe(true);
    expect(canOpen('/stores/5', staff(['orders.read']))).toBe(false);
    expect(canOpen('/customers/complaints', staff(['ratings.read']))).toBe(true);
    expect(canOpen('/', staff(['orders.read']))).toBe(false);
  });

  it('the first page the account may open, for a staff account landing on الرئيسية without it', () => {
    expect(firstAllowed(ADMIN_NAV, staff(['reports.speed', 'orders.read']))).toBe('/orders');
    expect(firstAllowed(ADMIN_NAV, staff([]))).toBeNull();
  });
});
