import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  Category,
  OrderStatus,
  PartnerAction,
  PartnerOrder,
  PartnerOrderCounts,
  PartnerOrderDetails,
  PartnerStepInput,
  PartnerStore,
  Product,
  StoreReviews,
} from '@tawsela/shared';
import { api } from '@/core/api/client';
import { pollEvery, readLive } from '@/core/api/live-lists';
import { useSession } from '@/core/auth/session';

/** The signed-in partner, so one partner never sees the previous one's cached orders. */
const usePartnerId = () => useSession((s) => (s.user?.role === 'partner' ? s.user.id : undefined));

/** Every query about the store's orders starts with this key, so one refresh covers them all. */
export const partnerOrdersKey = ['partner', 'orders'] as const;

/** One status of the store's orders, newest first. Live events change it (orders-live.ts); the slow read is the fallback. */
export function usePartnerOrders(status: OrderStatus) {
  const id = usePartnerId();
  const queryKey = [...partnerOrdersKey, id, 'list', status];
  return useQuery({
    queryKey,
    queryFn: () => readLive(queryKey, () => api<PartnerOrder[]>(`/partner/orders?status=${status}`)),
    enabled: id !== undefined,
    refetchInterval: pollEvery(60_000),
  });
}

export function usePartnerOrder(orderId: number | undefined) {
  const id = usePartnerId();
  return useQuery({
    queryKey: [...partnerOrdersKey, id, 'one', orderId],
    queryFn: () => api<PartnerOrderDetails>(`/partner/orders/${orderId}`),
    enabled: id !== undefined && orderId !== undefined,
  });
}

export function usePartnerOrderCounts() {
  const id = usePartnerId();
  const queryKey = [...partnerOrdersKey, id, 'counts'];
  return useQuery({
    queryKey,
    queryFn: () => readLive(queryKey, () => api<PartnerOrderCounts>('/partner/orders/counts')),
    enabled: id !== undefined,
    refetchInterval: pollEvery(60_000),
  });
}

/**
 * قبول, رفض, تم التجهيز, تم الاستلام; قبول of a pharmacy request carries its price (§8.11). Either way the
 * lists are read again: a 409 means it moved on elsewhere.
 */
/** "رفض" (D1): why, from the store's list; the note when it was "غير ذلك". */
export type PartnerRejectWhy = Pick<PartnerStepInput, 'reason' | 'note'>;

export function usePartnerStep() {
  const queries = useQueryClient();
  return useMutation({
    mutationFn: ({ id, action, price, why, prescriptionChecked }: { id: number; action: PartnerAction; price?: number; why?: PartnerRejectWhy; prescriptionChecked?: boolean }) => {
      const body = { ...(price === undefined ? {} : { price }), ...(prescriptionChecked ? { prescriptionChecked } : {}), ...(why ?? {}) };
      return api<PartnerOrderDetails>(`/partner/orders/${id}/${action}`, { method: 'POST', body: Object.keys(body).length ? body : undefined });
    },
    onSettled: () => queries.invalidateQueries({ queryKey: partnerOrdersKey }),
  });
}

/** منتجات: the store's menu. */
export function usePartnerMenu() {
  const id = usePartnerId();
  const categories = useQuery({ queryKey: ['partner', 'menu', id, 'categories'], queryFn: () => api<Category[]>('/partner/categories'), enabled: id !== undefined });
  const products = useQuery({ queryKey: ['partner', 'menu', id, 'products'], queryFn: () => api<Product[]>('/partner/products'), enabled: id !== undefined });
  return { categories, products };
}

/** حسابي's store block (L10, p05): the store, its hours and whether it takes orders. */
export function usePartnerStore() {
  const id = usePartnerId();
  return useQuery({ queryKey: ['partner', 'store', id], queryFn: () => api<PartnerStore>('/partner/store'), enabled: id !== undefined });
}

/** مواعيد العمل and استقبال الطلبات (مفتوح · زحمة · مقفول, L10 #21): the saved store comes back. */
export function useUpdatePartnerStore() {
  const queries = useQueryClient();
  const id = usePartnerId();
  return useMutation({
    mutationFn: (body: Partial<Pick<PartnerStore, 'opensAt' | 'closesAt' | 'closedNow' | 'busyMinutes'>>) =>
      api<PartnerStore>('/partner/store', { method: 'PATCH', body }),
    onSuccess: (store) => queries.setQueryData(['partner', 'store', id], store),
  });
}

/** The pencil on منتجات (L10 #24): live for customers at once; the API logs it for the admin. */
export function useProductPrice() {
  const queries = useQueryClient();
  const id = usePartnerId();
  return useMutation({
    mutationFn: ({ productId, ...body }: { productId: number; price: number; calories?: number | null }) => api<Product>(`/partner/products/${productId}`, { method: 'PATCH', body }),
    onSuccess: (saved) =>
      queries.setQueryData<Product[]>(['partner', 'menu', id, 'products'], (list) => list?.map((p) => (p.id === saved.id ? saved : p))),
  });
}

/** آراء العملاء (L10 #23): the store's reviews with words, newest first. */
export function usePartnerReviews() {
  const id = usePartnerId();
  return useQuery({ queryKey: ['partner', 'reviews', id], queryFn: () => api<StoreReviews>('/partner/reviews'), enabled: id !== undefined });
}

/** The متاح switch: shown at once, put back if the server refuses. */
export function useProductAvailability() {
  const queries = useQueryClient();
  const id = usePartnerId();
  const key = ['partner', 'menu', id, 'products'];
  return useMutation({
    mutationFn: ({ productId, active }: { productId: number; active: boolean }) =>
      api<Product>(`/partner/products/${productId}`, { method: 'PATCH', body: { active } }),
    onMutate: async ({ productId, active }) => {
      await queries.cancelQueries({ queryKey: key });
      const before = queries.getQueryData<Product[]>(key);
      queries.setQueryData<Product[]>(key, (list) => list?.map((p) => (p.id === productId ? { ...p, active } : p)));
      return { before };
    },
    onError: (_e, _v, context) => queries.setQueryData(key, context?.before),
    onSettled: () => queries.invalidateQueries({ queryKey: key }),
  });
}
