import { SITE_PATHS } from '@tawsela/shared';

/**
 * The public pages on wassal.team (store review S2, owner 2026-12-02): the privacy policy, the terms,
 * support and account deletion, which both stores link to. Each page is in Arabic, then English.
 */
export const SUPPORT_EMAIL = 'applamha3@gmail.com';

/** The day these texts were last changed, shown on the policy and the terms. */
export const SITE_UPDATED = { ar: '20 ديسمبر 2026', en: '20 December 2026' } as const;

/** The paths are shared with the app, which opens these pages (SITE_PATHS). */
export const SITE_PAGES = [
  { href: SITE_PATHS.privacy, ar: 'سياسة الخصوصية', en: 'Privacy policy' },
  { href: SITE_PATHS.terms, ar: 'الشروط والأحكام', en: 'Terms of use' },
  { href: SITE_PATHS.support, ar: 'الدعم', en: 'Support' },
  { href: SITE_PATHS.deleteAccount, ar: 'حذف الحساب', en: 'Delete account' },
] as const;
