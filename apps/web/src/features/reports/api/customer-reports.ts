'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { ActiveAfterWeekReport, ActivityReport, CustomerPurchases, InactiveReport, NeverOrderedReport, ReportPeriod, TopCustomersReport } from '@tawsela/shared';
import { api } from '@/core/api/client';
import { reportSearch } from '../period';

/** تقارير العملاء (D11). Each keeps its last rows while another period loads. */
const useReport = <T>(path: string, key: unknown[], enabled = true) =>
  useQuery({
    queryKey: ['admin', 'reports', 'customers', ...key],
    queryFn: () => api.request<T>(`/admin/reports/customers/${path}`),
    placeholderData: keepPreviousData,
    enabled,
  });

export const useInactiveCustomers = (since: string) => useReport<InactiveReport>(`inactive?since=${since}`, ['inactive', since]);
export const useNeverOrdered = (p: ReportPeriod) => useReport<NeverOrderedReport>(`never-ordered?${reportSearch(p)}`, ['never', p.from, p.to]);
export const useTopCustomers = (p: ReportPeriod) => useReport<TopCustomersReport>(`top?${reportSearch(p)}`, ['top', p.from, p.to]);
export const useActiveAfterWeek = (p: ReportPeriod) => useReport<ActiveAfterWeekReport>(`active-after-week?${reportSearch(p)}`, ['active', p.from, p.to]);
export const useCustomerPurchases = (id: number | null, p: ReportPeriod) =>
  useReport<CustomerPurchases>(`${id}/purchases?${reportSearch(p)}`, ['purchases', id, p.from, p.to], id !== null);
export const useCustomerActivity = (p: ReportPeriod) => useReport<ActivityReport>(`activity?${reportSearch(p)}`, ['activity', p.from, p.to]);
