import { describe, expect, it } from 'vitest';
import { addGuestLine, type GuestLine, sameGuestLine } from '../../src/guest.js';

const line = (over: Partial<GuestLine> = {}): GuestLine => ({ productId: 1, quantity: 1, optionIds: [3, 2], removedIngredientIds: [], note: '', ...over });

describe("a guest's cart on the phone (L8 #17)", () => {
  it('treats the same item, choices (in any order) and note as one line', () => {
    expect(sameGuestLine(line(), line({ optionIds: [2, 3], quantity: 4 }))).toBe(true);
    expect(sameGuestLine(line(), line({ note: 'من غير بصل' }))).toBe(false);
    expect(sameGuestLine(line(), line({ optionIds: [2] }))).toBe(false);
    expect(sameGuestLine(line(), line({ productId: 2 }))).toBe(false);
  });

  it('adds to the quantity of the same line, up to the limit, or adds a new line at the end', () => {
    expect(addGuestLine([line({ quantity: 2 })], line({ quantity: 3 }), 99)).toEqual([line({ quantity: 5 })]);
    expect(addGuestLine([line({ quantity: 98 })], line({ quantity: 3 }), 99)).toEqual([line({ quantity: 99 })]);
    expect(addGuestLine([line()], line({ productId: 7 }), 99)).toEqual([line(), line({ productId: 7 })]);
  });
});
