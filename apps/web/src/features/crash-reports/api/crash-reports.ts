import { useInfiniteQuery } from '@tanstack/react-query';
import type { CrashReportPage } from '@tawsela/shared';
import { api } from '@/core/api/client';

export function useCrashReports() {
  return useInfiniteQuery({
    queryKey: ['admin', 'crash-reports'],
    queryFn: ({ pageParam }) => api.request<CrashReportPage>(`/admin/crash-reports${pageParam ? `?before=${pageParam}` : ''}`),
    initialPageParam: 0,
    getNextPageParam: (last) => last.next ?? undefined,
  });
}
