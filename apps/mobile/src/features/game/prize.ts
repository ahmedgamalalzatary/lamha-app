import { formatMoney, type GameWin, type Locale } from '@tawsela/shared';
import type { TranslationKey } from '@/core/i18n';

type T = (key: TranslationKey, values?: Record<string, string | number>) => string;

/** "50 نقطة" or "10 ج.م". */
export const prizeText = (t: T, prize: GameWin, locale: Locale) =>
  prize.kind === 'points' ? t('game.prizePoints', { amount: prize.amount }) : formatMoney(prize.amount, locale);
