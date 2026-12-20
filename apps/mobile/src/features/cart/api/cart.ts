import type { AddCartLine, CartMode, CartResponse, CartsResponse } from '@tawsela/shared';
import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiRequestError } from '@/core/api/client';
import { session, useSession } from '@/core/auth/session';
import { guestCartApi } from './guest-cart';

/** A guest (L8 #17) keeps the carts on the phone; the same calls answer from there. */
const isGuest = () => useSession.getState().status === 'signedOut';

const accountCartApi = {
  list: () => api<CartsResponse>('/me/carts'),
  clearAll: () => api<CartsResponse>('/me/carts', { method: 'DELETE' }),
  clearStore: (storeId: number) => api<CartsResponse>(`/me/carts/${storeId}`, { method: 'DELETE' }),
  get: (storeId: number) => api<CartResponse>(`/me/carts/${storeId}`),
  add: (body: AddCartLine) => api<CartResponse>('/me/cart/lines', { method: 'POST', body }),
  adjust: (id: number, delta: -1 | 1) => api<CartResponse>(`/me/cart/lines/${id}`, { method: 'PATCH', body: { delta } }),
  remove: (id: number) => api<CartResponse>(`/me/cart/lines/${id}`, { method: 'DELETE' }),
  edit: (body: { cartId: number; note?: string; mode?: CartMode }) => api<CartResponse>('/me/cart', { method: 'PATCH', body }),
  validate: (storeId: number) => api<CartResponse>(`/me/carts/${storeId}/validate`, { method: 'POST' }),
};

/** The account's server carts, used to merge a guest's after sign-in. */
export const serverCartApi = accountCartApi;

export const cartApi: typeof accountCartApi = {
  /** "سلاتي": one cart per store (contract §8.6). */
  list: () => (isGuest() ? guestCartApi.list() : accountCartApi.list()),
  clearAll: () => (isGuest() ? guestCartApi.clearAll() : accountCartApi.clearAll()),
  /** سلاتي's delete on one store's card: the carts left. */
  clearStore: (storeId) => (isGuest() ? guestCartApi.clearStore(storeId) : accountCartApi.clearStore(storeId)),
  get: (storeId) => (isGuest() ? guestCartApi.get(storeId) : accountCartApi.get(storeId)),
  /** Goes to the cart of the product's store. */
  add: (body) => (isGuest() ? guestCartApi.add(body) : accountCartApi.add(body)),
  adjust: (id, delta) => (isGuest() ? guestCartApi.adjust(id, delta) : accountCartApi.adjust(id, delta)),
  remove: (id) => (isGuest() ? guestCartApi.remove(id) : accountCartApi.remove(id)),
  edit: (body) => (isGuest() ? guestCartApi.edit(body) : accountCartApi.edit(body)),
  validate: (storeId) => (isGuest() ? guestCartApi.validate(storeId) : accountCartApi.validate(storeId)),
};

/** The customer's id, or undefined for a guest; another role has no carts (null). */
const cartOwner = (s: ReturnType<typeof useSession.getState>): number | undefined | null =>
  s.status === 'signedOut' ? undefined : s.user?.role === 'customer' ? s.user.id : null;

export const cartKeys = {
  list: (userId: number | undefined) => ['carts', userId] as const,
  store: (userId: number | undefined, storeId: number) => ['cart', userId, storeId] as const,
};

/**
 * سلاتي's card shows the cart and "<n> أصناف" (its lines): the same cart with as many lines as
 * before (a quantity, a note, the mode) leaves it as it was, so it is not read again (capacity review #8).
 */
export function cartListUnchanged(before: CartResponse | undefined, after: CartResponse): boolean {
  const was = before?.cart;
  const now = after.cart;
  return !!was && !!now && was.id === now.id && was.lines.length === now.lines.length;
}

/** After a store's cart changed: "سلاتي" counts again. */
export function cartChanged(client: QueryClient, userId: number | undefined) {
  void client.invalidateQueries({ queryKey: cartKeys.list(userId), exact: true });
}

/** "سلاتي": the customer's carts (or a guest's on the phone), newest first. */
export function useCarts() {
  const owner = useSession(cartOwner);
  const userId = owner ?? undefined;
  return useQuery({ queryKey: cartKeys.list(userId), queryFn: cartApi.list, enabled: owner !== null });
}

/** One store's cart: the store screens, its cart screen and checkout read the same account-scoped snapshot. */
export function useCart(storeId: number) {
  const owner = useSession(cartOwner);
  const userId = owner ?? undefined;
  const key = cartKeys.store(userId, storeId);
  const client = useQueryClient();
  const query = useQuery({ queryKey: key, queryFn: () => cartApi.get(storeId), enabled: owner !== null && storeId > 0 });
  const mutation = useMutation({
    // A delayed response from one button cannot undo a newer change from another screen.
    scope: { id: `cart:${userId}` },
    mutationFn: async ({ run, generation }: { run: () => Promise<CartResponse>; generation: number }) => {
      const current = () => session.generation() === generation && owner !== null && cartOwner(useSession.getState()) === owner;
      if (!current()) {
        throw new Error('The customer session changed');
      }
      try {
        const result = await run();
        if (current()) {
          await client.cancelQueries({ queryKey: key, exact: true });
          if (current()) {
            const before = client.getQueryData<CartResponse>(key);
            client.setQueryData(key, result);
            if (!cartListUnchanged(before, result)) cartChanged(client, userId);
          }
        }
        return result;
      } catch (e) {
        if (current() && e instanceof ApiRequestError && (e.status === 404 || e.status === 409)) {
          void client.invalidateQueries({ queryKey: key, exact: true });
        }
        throw e;
      }
    },
  });
  const run = (operation: () => Promise<CartResponse>) => mutation.mutateAsync({ run: operation, generation: session.generation() });
  return { query, cart: query.data?.cart, run };
}
