'use client';

import { replaceEqualDeep, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  type AdminDriverMoney,
  type AdminDriverPin,
  type CreatedAccount,
  type DeliveryFeeRule,
  type DriverAccount,
  type DriverSettings,
  type DriverSettlement,
  type GeneratedPassword,
  newerSpot,
  type SettleInput,
  type SettlementBalance,
  type WeekSchedule,
} from '@tawsela/shared';
import { api } from '@/core/api/client';

const KEY = ['admin', 'drivers'] as const;
const SETTINGS_KEY = ['admin', 'settings', 'drivers'] as const;

/** المندوبين, optionally matching a name or phone. The shift column changes on its own, so it looks again every half minute. */
export const useDrivers = (q = '') =>
  useQuery({
    queryKey: [...KEY, q.trim()],
    queryFn: () => api.request<DriverAccount[]>(q.trim() ? `/admin/drivers?q=${encodeURIComponent(q.trim())}` : '/admin/drivers'),
    refetchInterval: 30_000,
  });

/**
 * المندوبين › الخريطة (live tracking, §11): read again every half minute; the socket moves live pins in
 * between. Four parts, so no search of the list (three parts, e.g. "map") ever shares its key.
 */
export const DRIVERS_MAP_KEY = [...KEY, 'map', 'pins'] as const;
export const useDriversMap = () =>
  useQuery({
    queryKey: DRIVERS_MAP_KEY,
    queryFn: () => api.request<AdminDriverPin[]>('/admin/drivers/map'),
    refetchInterval: 30_000,
    structuralSharing: keepNewerPins,
  });

/**
 * A read that left before a live spot arrived never moves his pin back: of two live spots the newer
 * stays. A read saying he is no longer live (his delivery ended) always wins.
 */
function keepNewerPins(old: unknown, next: unknown): unknown {
  const was = old as AdminDriverPin[] | undefined;
  const now = next as AdminDriverPin[] | undefined;
  const merged = now?.map((p) => {
    const before = was?.find((o) => o.id === p.id)?.live;
    return p.live && before ? { ...p, live: newerSpot(before, p.live) } : p;
  });
  return replaceEqualDeep(old, merged);
}

/** Every change refreshes the list afterwards. */
function useDriverMutation<A, R>(fn: (args: A) => Promise<R>) {
  const client = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: () => client.invalidateQueries({ queryKey: KEY }) });
}

export const useCreateDriver = () =>
  useDriverMutation((body: { firstName: string; lastName: string; phone: string }) => api.request<CreatedAccount>('/admin/drivers', { method: 'POST', body }));

export const useResetDriverPassword = () =>
  useDriverMutation((id: number) => api.request<GeneratedPassword>(`/admin/drivers/${id}/password`, { method: 'POST' }));

export const useSetDriverDisabled = () =>
  useDriverMutation(({ id, disabled }: { id: number; disabled: boolean }) => api.request<DriverAccount>(`/admin/drivers/${id}`, { method: 'PATCH', body: { disabled } }));

/** S8 b: deletes the account; his past orders stay without his name. */
export const useDeleteDriver = () => useDriverMutation((id: number) => api.request<void>(`/admin/drivers/${id}`, { method: 'DELETE' }));

export const useSetDriverSchedule = () =>
  useDriverMutation(({ id, schedule }: { id: number; schedule: WeekSchedule | null }) =>
    api.request<DriverAccount>(`/admin/drivers/${id}/schedule`, { method: 'PUT', body: { schedule } }),
  );

export const useSetDriverFee = () =>
  useDriverMutation(({ id, fee }: { id: number; fee: DeliveryFeeRule | null }) => api.request<DriverAccount>(`/admin/drivers/${id}/fee`, { method: 'PUT', body: { fee } }));

/** His فواتيري, rewards and penalties, and speed points balance (المندوبين › الحساب). */
export const useDriverMoney = (id: number) => useQuery({ queryKey: [...KEY, id, 'money'], queryFn: () => api.request<AdminDriverMoney>(`/admin/drivers/${id}/money`) });

/** التصفير on المندوبين (D6): every courier's open balance. */
export const useSettlements = () =>
  useQuery({ queryKey: [...KEY, 'settlements'], queryFn: () => api.request<{ driver: { id: number; name: string; phone: string }; balance: SettlementBalance }[]>('/admin/drivers/settlements') });

/** "تصفير" (D6): settles exactly the balance the admin saw; anything newer waits for the next one. */
export const useSettle = (id: number) => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (seen: SettleInput) => api.request<DriverSettlement>(`/admin/drivers/${id}/settlements`, { method: 'POST', body: seen }),
    // His money, the التصفير list, and his records (now settled).
    onSuccess: () => Promise.all([client.invalidateQueries({ queryKey: KEY }), client.invalidateQueries({ queryKey: ['admin', 'records'] })]),
  });
};

export const useStartDriverShift = () => useDriverMutation((id: number) => api.request<DriverAccount>(`/admin/drivers/${id}/shift`, { method: 'POST' }));

export const useDriverSettings = () => useQuery({ queryKey: SETTINGS_KEY, queryFn: () => api.request<DriverSettings>('/admin/settings/drivers') });

export function useSaveDriverSettings() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: DriverSettings) => api.request<DriverSettings>('/admin/settings/drivers', { method: 'PATCH', body }),
    onSuccess: (saved) => client.setQueryData(SETTINGS_KEY, saved),
  });
}

/** The 🛵 in الطلبات: the order table reads again afterwards. */
export function useAssignDriver() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ orderId, driverId }: { orderId: number; driverId: number }) =>
      api.request<void>(`/admin/orders/${orderId}/driver`, { method: 'POST', body: { driverId } }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['admin', 'orders'] }),
  });
}
