import type { Locale } from '@tawsela/shared';
import { ar, type TranslationKey } from './ar';
import { en } from './en';
import { DEFAULT_LOCALE, useLocale } from './locale';

export type { TranslationKey };
export { DEFAULT_LOCALE, isRTL, useLabelStart, useLocale, useTextStart } from './locale';

const dictionaries: Record<Locale, Record<TranslationKey, string>> = { ar, en };

/**
 * A text may hold two forms, "one|many" (English counts: "{count} account|{count} accounts"); `count` picks
 * the form, 1 the first and anything else the second (L13 English pass). Arabic texts keep one form.
 */
function pick(text: string, count: unknown): string {
  const bar = text.indexOf('|');
  if (bar < 0) return text;
  return Number(count) === 1 ? text.slice(0, bar) : text.slice(bar + 1);
}

export function translate(key: TranslationKey, locale: Locale = DEFAULT_LOCALE, params?: Record<string, string | number>) {
  // Only a text given a count has forms; others may use '|' themselves (home.searchWords).
  const text = params && 'count' in params ? pick(dictionaries[locale][key], params.count) : dictionaries[locale][key];
  if (!params) return text;
  return text.replace(/\{(\w+)\}/g, (match, name: string) => (name in params ? String(params[name]) : match));
}

/** The translate function for the current language. */
export function useT() {
  const locale = useLocale();
  return (key: TranslationKey, params?: Record<string, string | number>) => translate(key, locale, params);
}
