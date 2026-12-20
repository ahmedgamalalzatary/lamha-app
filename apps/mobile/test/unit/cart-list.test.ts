import type { CartResponse } from '@tawsela/shared';
import { cartListUnchanged } from '@/features/cart/api/cart';

/** A cart with this id and this many lines; the rest does not matter to سلاتي. */
const cart = (id: number, lines: number, quantity = 1): CartResponse => ({
  cart: { id, lines: Array.from({ length: lines }, (_, i) => ({ id: i + 1, quantity })), count: lines * quantity } as never,
});

describe('سلاتي is read again only when its card can change (capacity review #8)', () => {
  it('a quantity change, a note or a mode keeps the same lines: nothing to read', () => {
    expect(cartListUnchanged(cart(4, 2, 1), cart(4, 2, 3))).toBe(true);
  });

  it('a new line, a removed line or a line merged changes "<n> أصناف": read it again', () => {
    expect(cartListUnchanged(cart(4, 2), cart(4, 3))).toBe(false);
    expect(cartListUnchanged(cart(4, 2), cart(4, 1))).toBe(false);
  });

  it('a cart made, emptied or not known before: read it again', () => {
    expect(cartListUnchanged({ cart: null }, cart(4, 1))).toBe(false);
    expect(cartListUnchanged(cart(4, 1), { cart: null })).toBe(false);
    expect(cartListUnchanged(undefined, cart(4, 1))).toBe(false);
    expect(cartListUnchanged(cart(4, 1), cart(5, 1))).toBe(false);
  });
});
