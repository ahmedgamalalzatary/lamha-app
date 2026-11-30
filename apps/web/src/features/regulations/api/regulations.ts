'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { RecordAudience, RecordInput, RecordKind, RecordsPage, Regulation, RegulationInput, RegulationsPage, ReportPeriod, RewardRecord } from '@tawsela/shared';
import { api } from '@/core/api/client';
import { reportSearch } from '@/features/reports/period';

const REGULATIONS = ['admin', 'regulations'] as const;
const RECORDS = ['admin', 'records'] as const;
/** A courier's فواتيري on المندوبين › الحساب, and the reports, change with every record. */
const TOUCHED = [REGULATIONS, RECORDS, ['admin', 'drivers'], ['admin', 'reports']] as const;

export interface RecordsFilter {
  q: string;
  kind: RecordKind | '';
  audience: RecordAudience | '';
}

/** اللوائح (D5). */
export const useRegulations = () => useQuery({ queryKey: REGULATIONS, queryFn: () => api.request<RegulationsPage>('/admin/regulations') });

/** المكافآت والمخالفات (D5): the period, the search and the filters; the last list stays while the next loads. */
export const useRecords = (period: ReportPeriod, filter: RecordsFilter) => {
  const q = new URLSearchParams(reportSearch(period));
  if (filter.q.trim()) q.set('q', filter.q.trim());
  if (filter.kind) q.set('kind', filter.kind);
  if (filter.audience) q.set('audience', filter.audience);
  return useQuery({
    queryKey: [...RECORDS, q.toString()],
    queryFn: () => api.request<RecordsPage>(`/admin/records?${q.toString()}`),
    placeholderData: keepPreviousData,
  });
};

function useChange<A, R>(fn: (args: A) => Promise<R>) {
  const client = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: () => Promise.all(TOUCHED.map((queryKey) => client.invalidateQueries({ queryKey }))) });
}

export const useSaveRegulation = () =>
  useChange(({ id, body }: { id: number | null; body: RegulationInput }) =>
    api.request<Regulation>(id === null ? '/admin/regulations' : `/admin/regulations/${id}`, { method: id === null ? 'POST' : 'PUT', body }),
  );

export const useSaveRecord = () =>
  useChange(({ id, body }: { id: number | null; body: RecordInput }) =>
    api.request<RewardRecord>(id === null ? '/admin/records' : `/admin/records/${id}`, { method: id === null ? 'POST' : 'PUT', body }),
  );

export const useRemoveRecord = () => useChange((id: number) => api.request<void>(`/admin/records/${id}`, { method: 'DELETE' }));
