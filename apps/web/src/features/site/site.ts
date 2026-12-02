/**
 * The public pages on wassal.team (store review S2, owner 2026-12-02): the privacy policy, the terms,
 * support and account deletion, which both stores link to. Each page is in Arabic, then English.
 */
export const SUPPORT_EMAIL = 'applamha3@gmail.com';

/** The day these texts were last changed, shown on the policy and the terms. */
export const SITE_UPDATED = { ar: '2 ديسمبر 2026', en: '2 December 2026' } as const;

export const SITE_PAGES = [
  { href: '/privacy', ar: 'سياسة الخصوصية', en: 'Privacy policy' },
  { href: '/terms', ar: 'الشروط والأحكام', en: 'Terms of use' },
  { href: '/support', ar: 'الدعم', en: 'Support' },
  { href: '/delete-account', ar: 'حذف الحساب', en: 'Delete account' },
] as const;
