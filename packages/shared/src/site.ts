/**
 * The public pages on wassal.team (store review S2, S3): the privacy policy, the terms, support and
 * account deletion. The stores link to them, and the app opens them from حسابي and the sign-up line.
 */
export const SITE_URL = 'https://wassal.team';

export const SITE_PATHS = {
  privacy: '/privacy',
  terms: '/terms',
  support: '/support',
  deleteAccount: '/delete-account',
} as const;

export type SitePage = keyof typeof SITE_PATHS;

export const siteUrl = (page: SitePage): string => `${SITE_URL}${SITE_PATHS[page]}`;
