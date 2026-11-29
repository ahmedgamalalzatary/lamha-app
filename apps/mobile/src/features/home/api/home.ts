import type { HomeScreen } from '@tawsela/shared';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/core/api/client';
import { useDeliveryScope } from '@/features/addresses/hooks/chosen-address';

/**
 * The customer home (contract §8.2). H6: for the chosen address, or else the zone picked in "نوصلك فين؟", so
 * blocks the admin limited to some zones show where they belong. If the addresses fail to load, home still
 * comes, with only the blocks for every zone.
 */
export function useHome() {
  const { ready, failed, addressId, zoneId } = useDeliveryScope();
  const params = new URLSearchParams();
  if (!failed && addressId !== undefined) params.set('addressId', String(addressId));
  if (!failed && zoneId !== undefined) params.set('zoneId', String(zoneId));
  const query = params.toString();
  return useQuery({
    queryKey: ['home', failed ? null : addressId, failed ? null : zoneId],
    queryFn: () => api<HomeScreen>(`/catalog/home${query ? `?${query}` : ''}`),
    enabled: ready || failed,
  });
}
