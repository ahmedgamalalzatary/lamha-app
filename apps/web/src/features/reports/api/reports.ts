'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { HomeReport, ReportPeriod } from '@tawsela/shared';
import { api } from '@/core/api/client';
import { reportSearch } from '../period';

/** الرئيسية (D2). The cards keep the last numbers while another period loads. */
export const useHomeReport = (period: ReportPeriod) =>
  useQuery({
    queryKey: ['admin', 'reports', 'home', period.from, period.to],
    queryFn: () => api.request<HomeReport>(`/admin/reports/home?${reportSearch(period)}`),
    placeholderData: keepPreviousData,
    // The orders going now change all the time.
    refetchInterval: 60_000,
  });
