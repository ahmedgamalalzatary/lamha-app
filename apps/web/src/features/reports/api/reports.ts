'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AppVersionsReport, CancelsReport, CourierReport, HomeReport, LoyaltyReport, PeakReport, SpeedReport, ReportPeriod, RevenueReport, StoreReport, TicketBands, TicketReport, TrafficReport } from '@tawsela/shared';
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

/** تقرير الإيرادات (D4). */
export const useRevenueReport = (period: ReportPeriod) =>
  useQuery({
    queryKey: ['admin', 'reports', 'revenue', period.from, period.to],
    queryFn: () => api.request<RevenueReport>(`/admin/reports/revenue?${reportSearch(period)}`),
    placeholderData: keepPreviousData,
  });

/** تقرير الطلبات الملغية (D8). */
export const useCancelReport = (period: ReportPeriod) =>
  useQuery({
    queryKey: ['admin', 'reports', 'cancellations', period.from, period.to],
    queryFn: () => api.request<CancelsReport>(`/admin/reports/cancellations?${reportSearch(period)}`),
    placeholderData: keepPreviousData,
  });

/** تقرير ساعات الذروة (D9). */
export const usePeakReport = (period: ReportPeriod) =>
  useQuery({
    queryKey: ['admin', 'reports', 'peak-hours', period.from, period.to],
    queryFn: () => api.request<PeakReport>(`/admin/reports/peak-hours?${reportSearch(period)}`),
    placeholderData: keepPreviousData,
  });

/** تقرير الزيارات [Owner, 2026-12-20]: requests and people, peak and average. The counts land once a minute. */
export const useTrafficReport = (period: ReportPeriod) =>
  useQuery({
    queryKey: ['admin', 'reports', 'traffic', period.from, period.to],
    queryFn: () => api.request<TrafficReport>(`/admin/reports/traffic?${reportSearch(period)}`),
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
  });

/** تقرير سرعة القبول والتجهيز (D10). */
export const useSpeedReport = (period: ReportPeriod) =>
  useQuery({
    queryKey: ['admin', 'reports', 'speed', period.from, period.to],
    queryFn: () => api.request<SpeedReport>(`/admin/reports/speed?${reportSearch(period)}`),
    placeholderData: keepPreviousData,
  });

/** The store's التقارير (D4): a partner's own store; the API never takes another one from it. */
export const useStoreReport = (period: ReportPeriod) =>
  useQuery({
    queryKey: ['partner', 'reports', period.from, period.to],
    queryFn: () => api.request<StoreReport>(`/reports/store?${reportSearch(period)}`),
    placeholderData: keepPreviousData,
  });

/** العملاء الأوفياء لكل مورد (D15): waits for a supplier. */
export const useLoyaltyReport = (storeId: number | null, period: ReportPeriod) =>
  useQuery({
    queryKey: ['admin', 'reports', 'loyal-customers', storeId, period.from, period.to],
    queryFn: () => api.request<LoyaltyReport>(`/admin/reports/loyal-customers?storeId=${storeId}&${reportSearch(period)}`),
    placeholderData: keepPreviousData,
    enabled: storeId !== null,
  });

/** إحصائيات المندوبين (D16). */
export const useCourierReport = (period: ReportPeriod) =>
  useQuery({
    queryKey: ['admin', 'reports', 'couriers', period.from, period.to],
    queryFn: () => api.request<CourierReport>(`/admin/reports/couriers?${reportSearch(period)}`),
    placeholderData: keepPreviousData,
  });

/** إصدارات التطبيق (contract §14): the last 30 days, no period. */
export const useAppVersionsReport = () =>
  useQuery({
    queryKey: ['admin', 'reports', 'app-versions'],
    queryFn: () => api.request<AppVersionsReport>('/admin/reports/app-versions'),
  });

/** B2 تقرير الشكاوى والاقتراحات: every ticket of the period, timed against the bands. */
export const useTicketReport = (period: ReportPeriod) =>
  useQuery({
    queryKey: ['admin', 'reports', 'tickets', period.from, period.to],
    queryFn: () => api.request<TicketReport>(`/admin/reports/tickets?${reportSearch(period)}`),
    placeholderData: keepPreviousData,
  });

export function useSaveTicketBands() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (bands: TicketBands) => api.request<TicketBands>('/admin/reports/tickets/bands', { method: 'PUT', body: bands }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['admin', 'reports', 'tickets'] }),
  });
}
