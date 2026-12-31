/**
 * Staff permissions (A1, item 19; like capellastore's ERP permissions): every dashboard page and
 * action has a key, each admin account has its own set, ticked in الإعدادات › حسابات الإدارة ›
 * الصلاحيات. There are no roles. The owner account (users.is_owner) always has every key.
 * A key is "area.action"; a key may need others (PERMISSION_DEPENDENCIES), which are ticked with it.
 */

interface PermissionItem {
  key: string;
  label: string;
}

interface PermissionGroupDef {
  /** The sidebar section the keys belong to. */
  label: string;
  items: readonly PermissionItem[];
}

/** The checkbox page, in the sidebar's order and words. */
export const PERMISSION_GROUPS = [
  { label: 'الرئيسية', items: [{ key: 'dashboard.read', label: 'عرض الرئيسية' }] },
  {
    label: 'الطلبات',
    items: [
      { key: 'orders.read', label: 'عرض الطلبات' },
      { key: 'orders.cancel', label: 'إلغاء طلب' },
      { key: 'orders.assign', label: 'تعيين مندوب لطلب' },
      { key: 'orders.chat.read', label: 'عرض محادثة المندوب والعميل' },
      { key: 'orders.update', label: 'تعديل طلب' },
      { key: 'orders.status', label: 'تغيير حالة طلب' },
    ],
  },
  {
    label: 'العملاء',
    items: [
      { key: 'customers.read', label: 'عرض العملاء' },
      { key: 'customers.disable', label: 'إيقاف وتفعيل عميل' },
      { key: 'wallets.adjust', label: 'إضافة وخصم رصيد المحفظة' },
      { key: 'points.adjust', label: 'إضافة وخصم النقاط' },
      { key: 'tickets.read', label: 'عرض الشكاوى والاقتراحات' },
      { key: 'tickets.take', label: 'استلام الشكاوى والاقتراحات' },
      { key: 'tickets.done', label: 'إغلاق وإعادة فتح الشكاوى والاقتراحات' },
      { key: 'ratings.read', label: 'عرض التقييمات' },
      { key: 'ratings.manage', label: 'إخفاء التقييمات والرد عليها' },
      { key: 'points.read', label: 'عرض نقاط العملاء' },
      { key: 'wallets.read', label: 'عرض المحافظ' },
      { key: 'wallets.movements', label: 'عرض حركة المحافظ' },
      { key: 'chats.customers.read', label: 'عرض محادثات العملاء والمتاجر' },
      { key: 'chats.customers.reply', label: 'الرد على محادثات العملاء والمتاجر' },
      { key: 'chats.status', label: 'إغلاق وإعادة فتح المحادثات' },
    ],
  },
  {
    label: 'الموردين',
    items: [
      { key: 'stores.read', label: 'عرض الموردين' },
      { key: 'stores.create', label: 'إضافة مورد' },
      { key: 'stores.update', label: 'تعديل مورد' },
      { key: 'stores.commissions', label: 'نسب التطبيق' },
      { key: 'stores.export', label: 'تحميل بيانات المتجر (Excel أو CSV)' },
      { key: 'stores.import', label: 'رفع ملف بيانات المتجر (يستبدل بياناته)' },
      { key: 'stores.copy', label: 'نسخ الشريك (متجر جديد بنفس البيانات وحساب جديد)' },
      { key: 'partners.manage', label: 'حسابات الموردين (إضافة، كلمة المرور، إيقاف، حذف)' },
    ],
  },
  {
    label: 'المندوبين',
    items: [
      { key: 'drivers.read', label: 'عرض المندوبين' },
      { key: 'drivers.create', label: 'إضافة مندوب' },
      { key: 'drivers.update', label: 'تعديل مندوب (المواعيد، الأجر، كلمة المرور، بدء نوبة)' },
      { key: 'drivers.disable', label: 'إيقاف وتفعيل مندوب' },
      { key: 'drivers.delete', label: 'حذف مندوب' },
      { key: 'drivers.documents.read', label: 'عرض مستندات المندوب (البطاقة والرخصة)' },
      { key: 'drivers.documents.manage', label: 'رفع وحذف مستندات المندوب' },
      { key: 'drivers.rules.read', label: 'عرض نوبات العمل والقواعد' },
      { key: 'drivers.rules.update', label: 'تعديل نوبات العمل والقواعد' },
      { key: 'drivers.settlements.read', label: 'عرض التصفير' },
      { key: 'drivers.settle', label: 'تصفير حساب مندوب' },
      { key: 'drivers.map', label: 'عرض الخريطة' },
      { key: 'chats.drivers.read', label: 'عرض محادثات المناديب' },
      { key: 'chats.drivers.reply', label: 'الرد على محادثات المناديب' },
    ],
  },
  {
    label: 'المكافآت والمخالفات',
    items: [
      { key: 'records.read', label: 'عرض المكافآت والمخالفات' },
      { key: 'records.create', label: 'إضافة مكافأة أو مخالفة' },
      { key: 'records.update', label: 'تعديل مكافأة أو مخالفة' },
      { key: 'records.delete', label: 'حذف مكافأة أو مخالفة' },
      { key: 'regulations.read', label: 'عرض اللوائح' },
      { key: 'regulations.manage', label: 'إضافة وتعديل اللوائح' },
    ],
  },
  {
    label: 'المنتجات والكتالوج',
    items: [
      { key: 'products.read', label: 'عرض المنتجات والأقسام' },
      { key: 'products.create', label: 'إضافة منتج أو قسم' },
      { key: 'products.update', label: 'تعديل منتج أو قسم' },
      { key: 'products.delete', label: 'حذف منتج أو قسم' },
      { key: 'cuisines.read', label: 'عرض أنواع الأكل' },
      { key: 'cuisines.manage', label: 'إضافة وتعديل وحذف أنواع الأكل' },
    ],
  },
  {
    label: 'الشاشة الرئيسية',
    items: [
      { key: 'home.read', label: 'عرض الشاشة الرئيسية' },
      { key: 'home.manage', label: 'تعديل الشاشة الرئيسية (الترتيب، المربعات، البنرات، الأقسام، الأشرطة، النصوص)' },
    ],
  },
  {
    label: 'التسويق والعروض',
    items: [
      { key: 'campaigns.read', label: 'عرض الإشعارات التفاعلية' },
      { key: 'campaigns.send', label: 'إرسال إشعار تفاعلي' },
      { key: 'outreach.send', label: 'إرسال إشعار لعملاء مختارين (🔔)' },
      { key: 'invites.read', label: 'عرض مكافآت الدعوة' },
      { key: 'invites.settings', label: 'تعديل مكافآت الدعوة' },
      { key: 'coupons.read', label: 'عرض الكوبونات' },
      { key: 'coupons.create', label: 'إضافة كوبون' },
      { key: 'coupons.update', label: 'تعديل كوبون وعملائه' },
      { key: 'coupons.delete', label: 'حذف كوبون' },
      { key: 'discounts.manage', label: 'خصومات المنتجات' },
    ],
  },
  {
    label: 'المصاريف',
    items: [
      { key: 'expenses.read', label: 'عرض المصاريف' },
      { key: 'expenses.create', label: 'إضافة مصروف' },
      { key: 'expenses.update', label: 'تعديل مصروف' },
      { key: 'expenses.delete', label: 'حذف مصروف' },
      { key: 'expenses.categories', label: 'أقسام المصاريف' },
    ],
  },
  {
    label: 'التقارير',
    items: [
      { key: 'reports.revenue', label: 'تقرير الإيرادات' },
      { key: 'reports.expenses', label: 'تقرير المصاريف' },
      { key: 'reports.cancellations', label: 'تقرير الطلبات الملغية' },
      { key: 'reports.peak_hours', label: 'تقرير ساعات الذروة' },
      { key: 'reports.speed', label: 'تقرير سرعة القبول والتجهيز' },
      { key: 'reports.tickets', label: 'تقرير الشكاوى والاقتراحات' },
      { key: 'reports.tickets.bands', label: 'ضبط نطاقات أداء الشكاوى' },
      { key: 'reports.customers', label: 'تقارير العملاء' },
      { key: 'reports.loyalty', label: 'العملاء الأوفياء لكل مورد' },
      { key: 'reports.couriers', label: 'إحصائيات المندوبين' },
      { key: 'reports.app_versions', label: 'إصدارات التطبيق' },
      { key: 'reports.traffic', label: 'تقرير الزيارات' },
    ],
  },
  {
    label: 'الإعدادات',
    items: [
      { key: 'zones.read', label: 'عرض المناطق' },
      { key: 'zones.manage', label: 'إضافة وتعديل المناطق' },
      { key: 'delivery.read', label: 'عرض رسوم التوصيل والدفع' },
      { key: 'delivery.update', label: 'تعديل رسوم التوصيل والدفع' },
      { key: 'pricing.tiers.read', label: 'عرض جدول مسافات التوصيل' },
      { key: 'pricing.tiers.manage', label: 'تعديل جدول مسافات التوصيل' },
      { key: 'pricing.tiers.stores', label: 'تفعيل جدول المسافات للمتاجر' },
      { key: 'send_prices.read', label: 'عرض أسعار ابعت أي حاجة' },
      { key: 'send_prices.update', label: 'تعديل أسعار ابعت أي حاجة' },
      { key: 'points_settings.read', label: 'عرض إعدادات النقاط' },
      { key: 'points_settings.update', label: 'تعديل إعدادات النقاط' },
      { key: 'support_phones.read', label: 'عرض أرقام التواصل' },
      { key: 'support_phones.update', label: 'تعديل أرقام التواصل' },
      { key: 'faqs.read', label: 'عرض الأسئلة المتكررة' },
      { key: 'faqs.manage', label: 'إضافة وتعديل وحذف الأسئلة المتكررة' },
      { key: 'chat_auto_reply.read', label: 'عرض الرد التلقائي في المحادثات' },
      { key: 'chat_auto_reply.update', label: 'تعديل الرد التلقائي في المحادثات' },
      { key: 'notifications.read', label: 'جرس التنبيهات في لوحة التحكم' },
      { key: 'notifications.settings', label: 'إعدادات التنبيهات (مهلة المورد والمندوب)' },
      { key: 'bot.read', label: 'عرض مساعد وصّل واستخدامه اليوم' },
      { key: 'bot.settings', label: 'تشغيل وإيقاف مساعد وصّل وحد الأسئلة' },
      { key: 'game.read', label: 'عرض لعبة وصّلها واستخدامها هذا الأسبوع' },
      { key: 'game.settings', label: 'تشغيل وإيقاف وصّلها والأختام والجوائز' },
      { key: 'staff.read', label: 'عرض حسابات الإدارة' },
      { key: 'staff.manage', label: 'إضافة حساب إدارة، كلمة المرور، الإيقاف' },
      { key: 'staff.permissions', label: 'تعديل الصلاحيات' },
      { key: 'audit.read', label: 'سجل التغييرات' },
      { key: 'crash_reports.read', label: 'تقارير الأعطال' },
    ],
  },
] as const satisfies readonly PermissionGroupDef[];

export type PermissionKey = (typeof PERMISSION_GROUPS)[number]['items'][number]['key'];

export const PERMISSION_KEYS: readonly PermissionKey[] = PERMISSION_GROUPS.flatMap((g) => g.items.map((i) => i.key));

const KEY_SET: ReadonlySet<string> = new Set(PERMISSION_KEYS);

export const isPermissionKey = (key: string): key is PermissionKey => KEY_SET.has(key);

/** What a key needs to work: changing a thing needs seeing it. Ticked and locked with it. */
export const PERMISSION_DEPENDENCIES: Partial<Record<PermissionKey, readonly PermissionKey[]>> = {
  'orders.cancel': ['orders.read'],
  'orders.assign': ['orders.read'],
  'orders.chat.read': ['orders.read'],
  'orders.update': ['orders.read'],
  'orders.status': ['orders.read'],
  'customers.disable': ['customers.read'],
  'wallets.adjust': ['customers.read'],
  'points.adjust': ['customers.read'],
  'tickets.done': ['tickets.read'],
  'tickets.take': ['tickets.read'],
  'reports.tickets.bands': ['reports.tickets'],
  'ratings.manage': ['ratings.read'],
  'chats.customers.reply': ['chats.customers.read'],
  'chats.status': ['chats.customers.read'],
  'chats.drivers.reply': ['chats.drivers.read'],
  'stores.create': ['stores.read'],
  'stores.update': ['stores.read'],
  'stores.commissions': ['stores.read'],
  'stores.export': ['stores.read', 'products.read'],
  // The file replaces everything: the store, its commissions, and its products added, changed or deleted.
  // A copy is a new store, its partner account, and the source's products and codes read.
  'stores.copy': ['stores.create', 'partners.manage', 'products.read', 'coupons.read'],
  'stores.import': ['stores.export', 'stores.update', 'stores.commissions', 'products.create', 'products.update', 'products.delete'],
  'partners.manage': ['stores.read'],
  'drivers.create': ['drivers.read'],
  'drivers.update': ['drivers.read'],
  'drivers.disable': ['drivers.read'],
  'drivers.delete': ['drivers.read'],
  'drivers.documents.read': ['drivers.read'],
  'drivers.documents.manage': ['drivers.documents.read'],
  'drivers.rules.update': ['drivers.rules.read'],
  'drivers.settle': ['drivers.settlements.read'],
  'records.create': ['records.read'],
  'records.update': ['records.read'],
  'records.delete': ['records.read'],
  'regulations.manage': ['regulations.read'],
  'products.create': ['products.read'],
  'products.update': ['products.read'],
  'products.delete': ['products.read'],
  'cuisines.manage': ['cuisines.read'],
  'home.manage': ['home.read'],
  'campaigns.send': ['campaigns.read'],
  'invites.settings': ['invites.read'],
  'coupons.create': ['coupons.read'],
  'coupons.update': ['coupons.read'],
  'coupons.delete': ['coupons.read'],
  'expenses.create': ['expenses.read'],
  'expenses.update': ['expenses.read'],
  'expenses.delete': ['expenses.read'],
  'zones.manage': ['zones.read'],
  'delivery.update': ['delivery.read'],
  'pricing.tiers.manage': ['pricing.tiers.read'],
  'pricing.tiers.stores': ['pricing.tiers.read'],
  'send_prices.update': ['send_prices.read'],
  'points_settings.update': ['points_settings.read'],
  'support_phones.update': ['support_phones.read'],
  'faqs.manage': ['faqs.read'],
  'chat_auto_reply.update': ['chat_auto_reply.read'],
  'bot.settings': ['bot.read'],
  'game.settings': ['game.read'],
  'staff.manage': ['staff.read'],
  'staff.permissions': ['staff.read'],
};

/** The keys given, with everything they need, without unknown keys or repeats, sorted. */
export function normalizePermissions(keys: readonly string[]): PermissionKey[] {
  const out = new Set<PermissionKey>();
  const add = (key: string) => {
    if (!isPermissionKey(key) || out.has(key)) return;
    out.add(key);
    for (const need of PERMISSION_DEPENDENCIES[key] ?? []) add(need);
  };
  keys.forEach(add);
  return [...out].sort();
}

/** An admin account as far as permissions go. */
export interface PermissionHolder {
  owner: boolean;
  keys: readonly string[];
}

/** Whether the account may: the owner always; others need any one of the keys. No keys means any staff account. */
export function allows(holder: PermissionHolder, anyOf: readonly PermissionKey[]): boolean {
  if (holder.owner || anyOf.length === 0) return true;
  return anyOf.some((key) => holder.keys.includes(key));
}

/** The key (any one of them) that opens each sidebar page; a page inside one (e.g. /stores/5) follows it. */
export const ADMIN_NAV_KEYS: Readonly<Record<string, readonly PermissionKey[]>> = {
  '/': ['dashboard.read'],
  '/orders': ['orders.read'],
  '/customers': ['customers.read'],
  '/customers/complaints': ['tickets.read', 'ratings.read'],
  '/customers/points': ['points.read'],
  '/customers/wallets': ['wallets.read'],
  '/customers/wallets/movements': ['wallets.movements'],
  '/customers/chats': ['chats.customers.read', 'chats.drivers.read'],
  '/stores': ['stores.read'],
  '/drivers': ['drivers.read'],
  '/drivers/rules': ['drivers.rules.read'],
  '/drivers/settlement': ['drivers.settlements.read'],
  '/drivers/map': ['drivers.map'],
  '/rewards-penalties': ['records.read'],
  '/rewards-penalties/regulations': ['regulations.read'],
  '/products': ['products.read'],
  '/products/inactive': ['products.read'],
  '/products/images': ['products.read'],
  '/catalog/cuisines': ['cuisines.read'],
  '/home-screen': ['home.read'],
  '/home-screen/tiles': ['home.read'],
  '/home-screen/carousel': ['home.read'],
  '/home-screen/popups': ['home.read'],
  '/home-screen/sections': ['home.read'],
  '/home-screen/rails': ['home.read'],
  '/home-screen/texts': ['home.read'],
  '/marketing/notifications': ['campaigns.read'],
  '/marketing/invites': ['invites.read'],
  '/marketing/coupons': ['coupons.read'],
  '/marketing/discounts': ['discounts.manage'],
  '/expenses': ['expenses.read'],
  '/expenses/categories': ['expenses.categories'],
  '/reports/revenue': ['reports.revenue'],
  '/reports/expenses': ['reports.expenses'],
  '/reports/cancellations': ['reports.cancellations'],
  '/reports/peak-hours': ['reports.peak_hours'],
  '/reports/speed': ['reports.speed'],
  '/reports/tickets': ['reports.tickets'],
  '/reports/customers': ['reports.customers'],
  '/reports/loyal-customers': ['reports.loyalty'],
  '/reports/couriers': ['reports.couriers'],
  '/reports/app-versions': ['reports.app_versions'],
  '/reports/traffic': ['reports.traffic'],
  '/settings/zones': ['zones.read'],
  '/settings/delivery': ['delivery.read'],
  '/settings/delivery-tiers': ['pricing.tiers.read'],
  '/settings/send': ['send_prices.read'],
  '/settings/points': ['points_settings.read'],
  '/settings/support': ['support_phones.read'],
  '/settings/faq': ['faqs.read'],
  '/settings/auto-reply': ['chat_auto_reply.read'],
  '/settings/notifications': ['notifications.settings'],
  '/settings/bot': ['bot.read'],
  '/settings/game': ['game.read'],
  '/settings/admins': ['staff.read'],
  '/settings/audit': ['audit.read'],
  '/settings/crash-reports': ['crash_reports.read'],
};
