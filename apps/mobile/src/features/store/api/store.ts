import type { CatalogStore, Product, ReviewReportInput, StorePage, StoreReviews } from '@tawsela/shared';
import { type QueryClient, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/core/api/client';
import { useSession } from '@/core/auth/session';
import { signInFor } from '@/features/auth/finish';
import { useDeliveryScope } from '@/features/addresses/hooks/chosen-address';

/**
 * A store page (contract §8.4): the store, its categories and their products with choices. Its delivery
 * fee is the one to the chosen address (§8.7); it waits for the addresses so the fee never jumps.
 */
export function useStorePage(id: number) {
  const scope = useDeliveryScope();
  const addressId = scope.addressId;
  return useQuery({
    queryKey: ['store', id, addressId ?? null],
    queryFn: () => api<StorePage>(addressId === undefined ? `/catalog/stores/${id}` : `/catalog/stores/${id}?addressId=${addressId}`),
    enabled: Number.isInteger(id) && (scope.ready || scope.failed),
  });
}

/** A whole product, with its choices, for a rail's short card when it is opened (load test v5, problem 4). */
export const fetchProduct = (client: QueryClient, id: number) =>
  client.fetchQuery({ queryKey: ['product', id], queryFn: () => api<Product>(`/catalog/products/${id}`), staleTime: 60_000 });

/** The store's reviews (L2 #5), loaded when the sheet opens, twenty at a time. */
export function useStoreReviews(id: number, enabled: boolean) {
  return useInfiniteQuery({
    queryKey: ['store-reviews', id],
    queryFn: ({ pageParam }) => api<StoreReviews>(`/catalog/stores/${id}/reviews${pageParam ? `?before=${pageParam}` : ''}`),
    initialPageParam: 0,
    getNextPageParam: (last) => last.next ?? undefined,
    enabled,
  });
}

/** "إبلاغ" on a review (store review S4): once per customer; a second report changes the reason. */
export function useReportReview() {
  return useMutation({
    mutationFn: ({ id, reason }: { id: number } & ReviewReportInput) => api<void>(`/catalog/reviews/${id}/report`, { method: 'POST', body: { reason } }),
  });
}

/** "حظر" (store review S8 g): that review's author's reviews stop showing to this customer. */
export function useBlockReviewer() {
  const queries = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api<void>(`/catalog/reviews/${id}/block`, { method: 'POST' }),
    // Not awaited: the refreshed list drops the review (and its form), and the caller's own onSuccess
    // (the toast) must run before that.
    onSuccess: () => void queries.invalidateQueries({ queryKey: ['store-reviews'] }),
  });
}

const FAVORITES = ['favorites'] as const;

const isGuest = () => useSession.getState().status === 'signedOut';

/** The customer's favourite stores (§8.14 "الخدمات المفضلة"), the newest first; a guest has none (L8 #17). */
export const useFavorites = () => useQuery({ queryKey: FAVORITES, queryFn: () => (isGuest() ? Promise.resolve([]) : api<CatalogStore[]>('/me/favorites')) });

/** The heart on the store page: adds or removes, then the list reloads. A guest signs in first, then comes back. */
export function useToggleFavorite() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ storeId, on }: { storeId: number; on: boolean }) => {
      if (isGuest()) {
        signInFor(`/store/${storeId}`);
        return;
      }
      await api<void>(`/me/favorites/${storeId}`, { method: on ? 'PUT' : 'DELETE' });
    },
    onSuccess: () => client.invalidateQueries({ queryKey: FAVORITES }),
  });
}
