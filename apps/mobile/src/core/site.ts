import { type SitePage, siteUrl } from '@tawsela/shared';
import * as WebBrowser from 'expo-web-browser';

/** Opens one of wassal.team's public pages in the in-app browser (store review S3). */
export const openSitePage = (page: SitePage) => void WebBrowser.openBrowserAsync(siteUrl(page)).catch(() => undefined);
