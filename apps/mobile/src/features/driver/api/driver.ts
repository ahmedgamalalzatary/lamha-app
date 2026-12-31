import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { DriverAction, DriverEarnings, DriverHistory, DriverMoney, DriverOffer, DriverOrder, DriverOrderDetails, DriverPoints, DriverShiftState, HeatZone, SkipResult } from '@tawsela/shared';
import { api } from '@/core/api/client';
import { pollEvery, readLive } from '@/core/api/live-lists';
import { useSession } from '@/core/auth/session';
import { spotHeaders } from './spot';

/** The signed-in delivery man, so one never sees the previous one's cached shift or orders. */
const useDriverId = () => useSession((s) => (s.user?.role === 'driver' ? s.user.id : undefined));

/** Every query of the driver area starts with this key, so one refresh covers them all. */
export const driverKey = ['driver'] as const;

/** His shift: a slow fallback refresh; the times on screen move on their own. */
export function useDriverShift() {
  const id = useDriverId();
  return useQuery({
    queryKey: [...driverKey, id, 'shift'],
    queryFn: () => api<DriverShiftState>('/driver/shift'),
    enabled: id !== undefined,
    refetchInterval: 60_000,
  });
}

/** المناطق الزحمة on his map (owner, 2026-12-31): asked only while they show. */
export function useHeat(on: boolean) {
  const id = useDriverId();
  return useQuery({ queryKey: [...driverKey, id, 'heat'], queryFn: () => api<HeatZone[]>('/driver/heat'), enabled: on && id !== undefined, refetchInterval: 60_000 });
}

/** بدء نوبة العمل, تمديد, إنهاء: the answer is the new state; offers change with it. */
export function useShiftAction() {
  const queries = useQueryClient();
  const id = useDriverId();
  return useMutation({
    mutationFn: (action: 'start' | 'extend' | 'end') => api<DriverShiftState>(`/driver/shift/${action}`, { method: 'POST' }),
    onSuccess: (state) => queries.setQueryData([...driverKey, id, 'shift'], state),
    onSettled: () => queries.invalidateQueries({ queryKey: driverKey }),
  });
}

/**
 * The offers he may take now (none off shift or while blocked). The socket changes the list itself
 * (offers-live.ts); reading it is the fallback. With his location each says how far its store is, the
 * nearest first (spot.ts). The phone's position is read only while his shift runs and he is not blocked
 * (store review S8 d).
 */
export function useDriverOffers() {
  const id = useDriverId();
  const queries = useQueryClient();
  // Asked once his shift is known, so the first request already knows whether to send the spot.
  const shiftKnown = useDriverShift().data !== undefined;
  const queryKey = [...driverKey, id, 'offers'];
  const read = async () => {
    const working = () => {
      const shift = queries.getQueryData<DriverShiftState>([...driverKey, id, 'shift']);
      return shift?.status === 'on' && !shift.blockedUntil;
    };
    const headers = working() ? await spotHeaders() : undefined;
    // Asked again after the read: a shift ended meanwhile sends no spot.
    return api<DriverOffer[]>('/driver/offers', { headers: working() ? headers : undefined });
  };
  return useQuery({
    queryKey,
    queryFn: () => readLive(queryKey, read),
    enabled: id !== undefined && shiftKnown,
    refetchInterval: pollEvery(30_000),
  });
}

/** قبول: either way everything is read again (OFFER_TAKEN means someone else was first). */
export function useAcceptOffer() {
  const queries = useQueryClient();
  return useMutation({
    mutationFn: (orderId: number) => api<DriverOrderDetails>(`/driver/offers/${orderId}/accept`, { method: 'POST' }),
    onSettled: () => queries.invalidateQueries({ queryKey: driverKey }),
  });
}

/** تخطي: the answer says whether it brought a warning or a block. */
export function useSkipOffer() {
  const queries = useQueryClient();
  return useMutation({
    mutationFn: (orderId: number) => api<SkipResult>(`/driver/offers/${orderId}/skip`, { method: 'POST' }),
    onSettled: () => queries.invalidateQueries({ queryKey: driverKey }),
  });
}

/** An offer whose whole countdown ran on his screen with no answer (owner, 2026-12-31); the answer is as a skip's. */
export function useIgnoreOffer() {
  const queries = useQueryClient();
  return useMutation({
    mutationFn: (orderId: number) => api<SkipResult>(`/driver/offers/${orderId}/ignore`, { method: 'POST' }),
    onSettled: () => queries.invalidateQueries({ queryKey: driverKey }),
  });
}

/** He gives back an order he took: it is no longer his to read. */
export function useGiveBack() {
  const queries = useQueryClient();
  const id = useDriverId();
  return useMutation({
    mutationFn: (orderId: number) => api<SkipResult>(`/driver/orders/${orderId}/give-back`, { method: 'POST' }),
    onSuccess: (_, orderId) => queries.invalidateQueries({ queryKey: driverKey, predicate: (q) => !(q.queryKey[1] === id && q.queryKey[2] === 'order' && q.queryKey[3] === orderId) }),
    onError: () => queries.invalidateQueries({ queryKey: driverKey }),
  });
}

/** الطلبات الحالية. */
export function useDriverOrders() {
  const id = useDriverId();
  return useQuery({
    queryKey: [...driverKey, id, 'orders'],
    queryFn: () => api<DriverOrder[]>('/driver/orders'),
    enabled: id !== undefined,
    refetchInterval: 60_000,
  });
}

export function useDriverOrder(orderId: number | undefined) {
  const id = useDriverId();
  return useQuery({
    queryKey: [...driverKey, id, 'order', orderId],
    queryFn: () => api<DriverOrderDetails>(`/driver/orders/${orderId}`),
    enabled: id !== undefined && orderId !== undefined,
  });
}

/** وصلت للمتجر, خارج للتوصيل, تم التوصيل. */
export function useDriverStep() {
  const queries = useQueryClient();
  return useMutation({
    // collected: what he took on delivery when it was more than the cash due (owner, 2026-12-20).
    mutationFn: ({ id, action, collected }: { id: number; action: DriverAction; collected?: number }) =>
      api<DriverOrderDetails>(`/driver/orders/${id}/${action}`, { method: 'POST', ...(collected === undefined ? {} : { body: { collected } }) }),
    onSettled: () => queries.invalidateQueries({ queryKey: driverKey }),
  });
}

/** طلباتى between two Cairo days ("YYYY-MM-DD"), read again when "بحث" sets new ones. */
export function useDriverHistory(from: string, to: string) {
  const id = useDriverId();
  return useQuery({
    queryKey: [...driverKey, id, 'history', from, to],
    queryFn: () => api<DriverHistory>(`/driver/history?from=${from}&to=${to}`),
    enabled: id !== undefined,
  });
}

/** أرباحي (L9 #26): today's statement, the week's bars and today's trips; the home's status line reads it too. */
export function useDriverEarnings() {
  const id = useDriverId();
  return useQuery({ queryKey: [...driverKey, id, 'earnings'], queryFn: () => api<DriverEarnings>('/driver/earnings'), enabled: id !== undefined });
}

/** فواتيري: his net earnings, and the fines. */
export function useDriverMoney() {
  const id = useDriverId();
  return useQuery({ queryKey: [...driverKey, id, 'money'], queryFn: () => api<DriverMoney>('/driver/money'), enabled: id !== undefined });
}

/** نقاطي: his speed points. */
export function useDriverPoints() {
  const id = useDriverId();
  return useQuery({ queryKey: [...driverKey, id, 'points'], queryFn: () => api<DriverPoints>('/driver/points'), enabled: id !== undefined });
}
