import { ADMIN_NAV_KEYS, allows, type PermissionHolder } from '@tawsela/shared';
import { Bike, ChartLine, ClipboardList, House, LayoutTemplate, type LucideIcon, Megaphone, Package, Scale, Settings, Store, UserRound, Users, Wallet } from 'lucide-react';

export interface NavItem {
  label: string;
  href: string;
}

export interface NavGroup {
  label: string;
  icon: LucideIcon;
  /** A group without items is a page itself (الرئيسية). */
  href?: string;
  items: NavItem[];
}

/**
 * The admin sidebar, in Tawsilty's order and words (contract §11, admin/admin-orders-list-sidebar-status-tabs-flags.png).
 * الإعدادات is the contract's [Needed] section. The pages arrive with their phases.
 */
export const ADMIN_NAV: NavGroup[] = [
  { label: 'الرئيسية', icon: House, href: '/', items: [] },
  { label: 'الطلبات', icon: ClipboardList, items: [{ label: 'الطلبات', href: '/orders' }] },
  {
    label: 'العملاء',
    icon: Users,
    items: [
      // Phase 17: the list with each wallet, add and deduct (§11 A3, A5) [Open: layout ours].
      { label: 'العملاء', href: '/customers' },
      { label: 'الشكاوى والاقتراحات', href: '/customers/complaints' },
      // D17: who can redeem points, the wallets and every wallet movement.
      { label: 'نقاط العملاء', href: '/customers/points' },
      { label: 'المحافظ', href: '/customers/wallets' },
      { label: 'حركة المحافظ', href: '/customers/wallets/movements' },
      // L12 #15: the customers' live support chats [Open: name and layout ours].
      { label: 'المحادثات', href: '/customers/chats' },
    ],
  },
  { label: 'الموردين', icon: Store, items: [{ label: 'الموردين', href: '/stores' }] },
  {
    label: 'المندوبين',
    icon: Bike,
    items: [
      { label: 'المندوبين', href: '/drivers' },
      // Phase 13: the global week and the shift, offer and skip numbers (§15.1 #5) [Open: name and layout ours].
      { label: 'نوبات العمل والقواعد', href: '/drivers/rules' },
      // D6: each courier's balance and "تصفير" (replaces تم الصرف) [Open: name and layout ours].
      { label: 'التصفير', href: '/drivers/settlement' },
      // Live tracking (owner, 2026-12-14, §11): every delivery man on the map [Open: name and layout ours].
      { label: 'الخريطة', href: '/drivers/map' },
    ],
  },
  {
    // D5: rewards and penalties on couriers and suppliers, and the regulations they follow [Open: names and layout ours].
    label: 'المكافآت والمخالفات',
    icon: Scale,
    items: [
      { label: 'المكافآت والمخالفات', href: '/rewards-penalties' },
      { label: 'اللوائح', href: '/rewards-penalties/regulations' },
    ],
  },
  {
    label: 'المنتجات والكتالوج',
    icon: Package,
    items: [
      { label: 'منتجات الموردين', href: '/products' },
      { label: 'منتجات غير فعالة', href: '/products/inactive' },
      // D18: every product's photos, by store and without a photo, with replace.
      { label: 'صور المنتجات', href: '/products/images' },
      // [Client] A12: not in the Tawsilty photo; the names are ours [Open].
      { label: 'أنواع الأكل', href: '/catalog/cuisines' },
    ],
  },
  {
    // H1: every page that shapes the app's home, in one place [Owner, 2026-11-29; name and layout ours].
    label: 'الشاشة الرئيسية',
    icon: LayoutTemplate,
    items: [
      // H2: the blocks' order and switches.
      { label: 'ترتيب الشاشة الرئيسية', href: '/home-screen' },
      { label: 'مربعات الرئيسية', href: '/home-screen/tiles' },
      // §8.2, A14: the banners page split by place (H1).
      { label: 'البنرات المتحركة', href: '/home-screen/carousel' },
      // [Owner, 2026-12-20, after Rabbito's]: an image over the home when the app opens.
      { label: 'الإعلانات المنبثقة', href: '/home-screen/popups' },
      // L1 #2: the coloured store sections on the app's home [Client, 2026-11-28].
      { label: 'أقسام الرئيسية الملونة', href: '/home-screen/sections' },
      { label: 'أشرطة المنتجات', href: '/home-screen/rails' },
      // H3: the fixed blocks' headings and the offer tiles' titles and pictures.
      { label: 'نصوص وصور الرئيسية', href: '/home-screen/texts' },
    ],
  },
  {
    label: 'التسويق والعروض',
    icon: Megaphone,
    items: [
      { label: 'الإشعارات التفاعلية', href: '/marketing/notifications' },
      // Phase 19: the invite rewards, limits and cap (§8.17, A17) [Open: name and layout ours].
      { label: 'مكافآت الدعوة', href: '/marketing/invites' },
      // Phase 20: codes and product discounts (§8.10, A15) [Open: names and layout ours]. Banners moved to الشاشة الرئيسية (H1).
      { label: 'الكوبونات والقسائم', href: '/marketing/coupons' },
      { label: 'خصومات المنتجات', href: '/marketing/discounts' },
    ],
  },
  {
    // D7: what the app spends, in the Admin's categories [Open: names and layout ours].
    label: 'المصاريف',
    icon: Wallet,
    items: [
      { label: 'المصاريف', href: '/expenses' },
      { label: 'أقسام المصاريف', href: '/expenses/categories' },
    ],
  },
  {
    label: 'التقارير',
    icon: ChartLine,
    // D0: one page per report, added with its phase.
    items: [
      // D4: per supplier, the app's commission and the supplier's net.
      { label: 'تقرير الإيرادات', href: '/reports/revenue' },
      // D7: by category and month, and the app's net after them.
      { label: 'تقرير المصاريف', href: '/reports/expenses' },
      // D8: cancelled and rejected orders, by party, reason, stage and hour, with notes.
      { label: 'تقرير الطلبات الملغية', href: '/reports/cancellations' },
      // D9: orders by hour and weekday, the peak against the rest of the day.
      { label: 'تقرير ساعات الذروة', href: '/reports/peak-hours' },
      // D10: each store's minutes to accept and prepare, each courier's to take an offer.
      { label: 'تقرير سرعة القبول والتجهيز', href: '/reports/speed' },
      // B2: each complaint and suggestion timed (taken, closed) against the team's bands.
      { label: 'تقرير الشكاوى والاقتراحات', href: '/reports/tickets' },
      // D11: five customer lists in tabs, each row with the 🔔 and a selection box.
      { label: 'تقارير العملاء', href: '/reports/customers' },
      // D15: one supplier's customers in segments (جديد، متكرر، VIP، متعثر، متسرب).
      { label: 'العملاء الأوفياء لكل مورد', href: '/reports/loyal-customers' },
      // D16: the couriers' delivered orders, per courier and zone, times coloured by speed.
      { label: 'إحصائيات المندوبين', href: '/reports/couriers' },
      // Contract §14 (2026-12-02): accounts per app build, before raising minBuild.
      { label: 'إصدارات التطبيق', href: '/reports/app-versions' },
      // [Owner, 2026-12-20]: the API's requests and the people sending them, per second, minute, hour and day.
      { label: 'تقرير الزيارات', href: '/reports/traffic' },
    ],
  },
  {
    label: 'الإعدادات',
    icon: Settings,
    items: [
      // Phase 8: delivery zones (§8.9) [Open: name and layout ours].
      { label: 'المناطق', href: '/settings/zones' },
      // Phase 11: the delivery fee rule and who pays whom (§8.7) [Open: name and layout ours].
      { label: 'رسوم التوصيل والدفع', href: '/settings/delivery' },
      // C1 (item 12): the distance table, its service fee and the stores on it.
      { label: 'جدول مسافات التوصيل', href: '/settings/delivery-tiers' },
      // L7 #18: the zone-to-zone prices of "ابعت أي حاجة" [Open: name and layout ours].
      { label: 'أسعار ابعت أي حاجة', href: '/settings/send' },
      // Phase 18: what earns a point, what a point pays, the minimum (§8.16, A21) [Open: name and layout ours].
      { label: 'النقاط', href: '/settings/points' },
      // Phase 15: the numbers "تواصل معنا" shows (§8.14) [Open: name and layout ours].
      { label: 'أرقام التواصل', href: '/settings/support' },
      // L12 #15: أسئلة بتتكرر in the app's المساعدة [Open: name and layout ours].
      { label: 'الأسئلة المتكررة', href: '/settings/faq' },
      // Owner 2026-12-22: the support chat's automatic reply, per side [Open: name and layout ours].
      { label: 'الرد التلقائي', href: '/settings/auto-reply' },
      // A2 (item 6.1): when an order rings the bell as late.
      { label: 'التنبيهات', href: '/settings/notifications' },
      // E2 (item 1): مساعد وصّل's switch, daily questions and today's use.
      { label: 'مساعد وصّل', href: '/settings/bot' },
      // وصّلها (item 3): the game's switch, stamps, prizes and this week's use.
      { label: 'وصّلها', href: '/settings/game' },
      { label: 'حسابات الإدارة', href: '/settings/admins' },
      // Review F70: who changed accounts, stores and zones [Open: not in Tawsilty's captures].
      { label: 'سجل التغييرات', href: '/settings/audit' },
      // Owner 2026-11-30: what failed in the app, on which phone [Open: name and layout ours].
      { label: 'تقارير الأعطال', href: '/settings/crash-reports' },
    ],
  },
];

/**
 * The partner area (contract §11.1): same look as the admin sidebar, its own pages, no sections.
 * الحساب holds the profile and sign-out.
 */
export const PARTNER_NAV: NavGroup[] = [
  { label: 'الطلبات', icon: ClipboardList, href: '/partner/orders', items: [] },
  { label: 'المنتجات', icon: Package, href: '/partner/products', items: [] },
  { label: 'المتجر', icon: Store, href: '/partner/store', items: [] },
  { label: 'التقارير', icon: ChartLine, href: '/partner/reports', items: [] },
  { label: 'الحساب', icon: UserRound, href: '/partner/account', items: [] },
];

/** The page's name as the sidebar shows it, for its heading. */
export function pageTitle(pathname: string): string {
  for (const group of [...ADMIN_NAV, ...PARTNER_NAV]) {
    if (group.href === pathname) return group.label;
    const item = group.items.find((i) => i.href === pathname);
    if (item) return item.label;
  }
  return 'لوحة التحكم';
}

/** Folds the spellings people mix up when typing Arabic: أ/إ/آ → ا, ة → ه, ى → ي. */
export function foldArabic(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي');
}

/** The sidebar search: a section whose name matches stays whole; otherwise only its matching pages stay. */
export function filterNav(groups: NavGroup[], query: string): NavGroup[] {
  const q = foldArabic(query);
  if (!q) return groups;
  return groups.flatMap((group) => {
    if (foldArabic(group.label).includes(q)) return [group];
    const items = group.items.filter((item) => foldArabic(item.label).includes(q));
    return items.length ? [{ ...group, items }] : [];
  });
}

/** Whether the current path is this page or one of its sub-pages. */
export function isActive(pathname: string, href: string): boolean {
  if (href === '/') return pathname === '/';
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** Every page the sidebar links to. */
export const navHrefs = (nav: NavGroup[]): string[] => nav.flatMap((g) => [...(g.href ? [g.href] : []), ...g.items.map((i) => i.href)]);

/** The one page to mark: the most specific match, so /products/inactive does not also mark /products. */
export function activeHref(pathname: string, hrefs: string[]): string | undefined {
  return hrefs.filter((href) => isActive(pathname, href)).sort((a, b) => b.length - a.length)[0];
}

/** A1: whether the account may open this page; a page inside a sidebar page (e.g. /stores/5) follows it. */
export function canOpen(pathname: string, holder: PermissionHolder): boolean {
  if (holder.owner) return true;
  const href = activeHref(pathname, navHrefs(ADMIN_NAV));
  const keys = href ? ADMIN_NAV_KEYS[href] : undefined;
  return keys ? allows(holder, keys) : false;
}

/** A1: the sidebar with only the pages the account may open; a section left empty goes. */
export function navFor(nav: NavGroup[], holder: PermissionHolder): NavGroup[] {
  if (holder.owner) return nav;
  return nav.flatMap((group) => {
    if (group.href) return canOpen(group.href, holder) ? [group] : [];
    const items = group.items.filter((item) => canOpen(item.href, holder));
    return items.length ? [{ ...group, items }] : [];
  });
}

/** A1: the first page the account may open, in the sidebar's order (null: none). */
export function firstAllowed(nav: NavGroup[], holder: PermissionHolder): string | null {
  return navHrefs(navFor(nav, holder))[0] ?? null;
}
