import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  type AddCartLine,
  addGuestLine,
  CART_QUANTITY_LIMIT,
  type CartMode,
  type CartPreviewInput,
  type CartResponse,
  type CartsResponse,
  type GuestLine,
  type CustomerCart,
} from '@tawsela/shared';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { api, ApiRequestError } from '@/core/api/client';
import { session } from '@/core/auth/session';

/** One store's cart on the phone, with the store's name and logo for "سلاتي". */
interface GuestCart {
  store: { id: number; name: string; logo: string | null };
  lines: GuestLine[];
  note: string;
  mode: CartMode;
  /** Last change, for "سلاتي"'s newest first. */
  at: number;
}

/** A guest's carts (L8 #17), kept on this phone until they sign in, one per store. */
export const useGuestCarts = create<{ carts: Record<number, GuestCart> }>()(
  persist(() => ({ carts: {} }), { name: 'tawsela.guest.carts', storage: createJSONStorage(() => AsyncStorage) }),
);

const preview = (body: CartPreviewInput) => api<CartResponse>('/catalog/cart-preview', { method: 'POST', body, auth: false });

/**
 * A guest cart's lines have no ids on the server: each is numbered after its store, so a line id
 * finds its cart again (store 12's third line is 12003). The cart's id is its store's.
 */
const LINE_BASE = 1000;
const lineIdOf = (storeId: number, index: number) => storeId * LINE_BASE + index + 1;
const placeOf = (lineId: number) => ({ storeId: Math.floor(lineId / LINE_BASE), index: (lineId % LINE_BASE) - 1 });

function save(storeId: number, cart: GuestCart | null) {
  useGuestCarts.setState((s) => {
    const carts = { ...s.carts };
    if (cart && cart.lines.length) carts[storeId] = cart;
    else delete carts[storeId];
    return { carts };
  });
}

/** The store's cart as the API prices it, with the phone's line ids. */
async function priced(cart: GuestCart): Promise<CartResponse> {
  const { cart: shown } = await preview({ lines: cart.lines, note: cart.note, mode: cart.mode });
  if (!shown) return { cart: null };
  const numbered: CustomerCart = { ...shown, id: shown.store.id, lines: shown.lines.map((l, i) => ({ ...l, id: lineIdOf(shown.store.id, i) })) };
  // Keep the store's latest name and logo for "سلاتي", on the cart as it is now: a change or a delete
  // made while this was priced must stay, so the lines priced here are never written back.
  const store = { id: shown.store.id, name: shown.store.name, logo: shown.store.logo };
  useGuestCarts.setState((s) => {
    const now = s.carts[store.id];
    return now ? { carts: { ...s.carts, [store.id]: { ...now, store } } } : s;
  });
  return { cart: numbered };
}

const cartOf = (storeId: number) => useGuestCarts.getState().carts[storeId];

const missing = () => new ApiRequestError(404, 'Cart or item not found', 'NOT_FOUND');

/** The account cart's calls, answered from the phone for a guest (same shapes, so the screens are the same). */
export const guestCartApi = {
  list: async (): Promise<CartsResponse> => ({
    carts: Object.values(useGuestCarts.getState().carts)
      .sort((a, b) => b.at - a.at)
      .map((c) => ({ id: c.store.id, store: c.store, items: c.lines.length })),
  }),
  clearAll: async (): Promise<CartsResponse> => {
    useGuestCarts.setState({ carts: {} });
    return { carts: [] };
  },
  clearStore: async (storeId: number): Promise<CartsResponse> => {
    save(storeId, null);
    return guestCartApi.list();
  },
  get: async (storeId: number): Promise<CartResponse> => {
    const cart = cartOf(storeId);
    return cart ? priced(cart) : { cart: null };
  },
  /** The product's store is learnt from the API; an item switched off is refused, as for an account. */
  add: async (body: AddCartLine): Promise<CartResponse> => {
    const line: GuestLine = { ...body, note: body.note?.trim() ?? '' };
    const alone = (await preview({ lines: [line] })).cart;
    if (!alone || !alone.lines[0]?.available) throw new ApiRequestError(409, 'An item or its choices are unavailable', 'CART_ITEM_UNAVAILABLE');
    const storeId = alone.store.id;
    const current = cartOf(storeId) ?? { store: { id: storeId, name: alone.store.name, logo: alone.store.logo }, lines: [], note: '', mode: 'delivery' as CartMode, at: 0 };
    const next = { ...current, lines: addGuestLine(current.lines, line, CART_QUANTITY_LIMIT), at: Date.now() };
    save(storeId, next);
    return priced(next);
  },
  adjust: async (id: number, delta: -1 | 1): Promise<CartResponse> => {
    const { storeId, index } = placeOf(id);
    const cart = cartOf(storeId);
    const line = cart?.lines[index];
    if (!cart || !line) throw missing();
    const quantity = Math.min(CART_QUANTITY_LIMIT, line.quantity + delta);
    const lines = quantity < 1 ? cart.lines.filter((_, i) => i !== index) : cart.lines.map((l, i) => (i === index ? { ...l, quantity } : l));
    const next = { ...cart, lines, at: Date.now() };
    save(storeId, next);
    return lines.length ? priced(next) : { cart: null };
  },
  remove: async (id: number): Promise<CartResponse> => {
    const { storeId, index } = placeOf(id);
    const cart = cartOf(storeId);
    if (!cart?.lines[index]) throw missing();
    const next = { ...cart, lines: cart.lines.filter((_, i) => i !== index), at: Date.now() };
    save(storeId, next);
    return next.lines.length ? priced(next) : { cart: null };
  },
  edit: async (body: { cartId: number; note?: string; mode?: CartMode }): Promise<CartResponse> => {
    const cart = cartOf(body.cartId);
    if (!cart) throw missing();
    const next = { ...cart, note: body.note ?? cart.note, mode: body.mode ?? cart.mode };
    save(body.cartId, next);
    return priced(next);
  },
  validate: (storeId: number): Promise<CartResponse> => guestCartApi.get(storeId),
};

/** The store refused the line (gone, switched off, choices changed): it will never join. */
const refused = (e: unknown) => e instanceof ApiRequestError && [400, 404, 409, 422].includes(e.status);

/** Guest carts still on the phone, for the next try once signed in. */
export const hasGuestCarts = () => Object.keys(useGuestCarts.getState().carts).length > 0;

/**
 * After sign-in: the guest's carts go into the account's, line by line as adding them would, then
 * their notes and delivery or pickup. Lines the store refused are left out (the count is returned);
 * a line that failed for now (no network, the server busy) stays on the phone for the next try.
 */
export function mergeGuestCarts(add: (line: AddCartLine) => Promise<CartResponse>, edit: (body: { cartId: number; note?: string; mode?: CartMode }) => Promise<CartResponse>): Promise<number> {
  // Sign-in and the next-launch try may start together: they share one run, so no line is added twice.
  // A join for a newer account waits for the running one (which stops at the account change), then
  // brings in what it left, so the two never add lines at once.
  const gen = session.generation();
  if (joining?.gen === gen) return joining.run;
  const run = (joining?.run.catch(() => 0) ?? Promise.resolve(0))
    .then(() => joinAll(add, edit))
    .finally(() => {
      if (joining?.run === run) joining = null;
    });
  joining = { gen, run };
  return run;
}

let joining: { gen: number; run: Promise<number> } | null = null;

async function joinAll(add: (line: AddCartLine) => Promise<CartResponse>, edit: (body: { cartId: number; note?: string; mode?: CartMode }) => Promise<CartResponse>): Promise<number> {
  const carts = Object.values(useGuestCarts.getState().carts);
  // The account this join is for: once someone signs out or in, the rest waits for the next join, so
  // no line lands in another account's cart (review #11).
  const gen = session.generation();
  let skipped = 0;
  for (const cart of carts) {
    if (session.generation() !== gen) break;
    let cartId: number | undefined;
    const left: GuestLine[] = [];
    for (const [i, line] of cart.lines.entries()) {
      if (session.generation() !== gen) {
        left.push(...cart.lines.slice(i));
        break;
      }
      try {
        cartId = (await add(line)).cart?.id ?? cartId;
      } catch (e) {
        if (refused(e)) skipped++;
        else left.push(line);
      }
    }
    if (cartId !== undefined && (cart.note || cart.mode !== 'delivery')) {
      await edit({ cartId, note: cart.note || undefined, mode: cart.mode }).catch(() => undefined);
    }
    save(cart.store.id, left.length ? { ...cart, lines: left } : null);
  }
  return skipped;
}
