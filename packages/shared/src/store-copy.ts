// نسخ الشريك (item 17): a new store from an existing one, with its own partner account.
import type { CreatedStore } from './catalog.js';
import { COUPON } from './offers.js';

/** Letters and digits that cannot be misread (no O, 0, I, 1). */
export const COPY_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/**
 * A copied store's code: the original and 3 random characters (codes are unique), the original cut
 * when the whole would pass the code length. `random` gives [0, 1), as Math.random.
 */
export function copiedCouponCode(code: string, random: () => number): string {
  const tail = Array.from({ length: 3 }, () => COPY_CODE_CHARS[Math.floor(random() * COPY_CODE_CHARS.length)]).join('');
  return `${code.trim().slice(0, COUPON.codeMaxLength - 3)}${tail}`;
}

/** POST /v1/admin/stores/:id/copy: the new store's name and its first partner account. */
export interface StoreCopyInput {
  name: string;
  partner: { firstName: string; lastName?: string; phone: string };
}

/** The copy (hidden until the admin shows it) and the partner's password, shown once. */
export type StoreCopied = CreatedStore & { coupons: number };
