import { describe, expect, it } from 'vitest';
import { COUPON } from '../../src/offers.js';
import { copiedCouponCode, COPY_CODE_CHARS } from '../../src/store-copy.js';

describe('a copied store\'s codes (item 17)', () => {
  it('adds 3 characters from the code alphabet to the original', () => {
    expect(copiedCouponCode('SAQIA10', () => 0)).toBe(`SAQIA10${COPY_CODE_CHARS[0]!.repeat(3)}`);
    const code = copiedCouponCode('SAQIA10', Math.random);
    expect(code).toMatch(/^SAQIA10[A-Z0-9]{3}$/);
    expect(COPY_CODE_CHARS).not.toMatch(/[O0I1]/);
  });

  it('keeps within the code length, cutting the original', () => {
    const long = 'X'.repeat(COUPON.codeMaxLength);
    const code = copiedCouponCode(long, () => 0.5);
    expect(code).toHaveLength(COUPON.codeMaxLength);
    expect(code.startsWith('X'.repeat(COUPON.codeMaxLength - 3))).toBe(true);
  });
});
