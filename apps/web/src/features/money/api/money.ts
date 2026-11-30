'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { PointsHistory, RedeemableReport, ReportPeriod, WalletKind, WalletMovements, WalletReason, WalletsReport } from '@tawsela/shared';
import { api } from '@/core/api/client';
import { reportSearch } from '@/features/reports/period';

/** D17: who can redeem points now. */
export const useRedeemable = () => useQuery({ queryKey: ['admin', 'points', 'redeemable'], queryFn: () => api.request<RedeemableReport>('/admin/points/redeemable') });

/** D17: one customer's points history, asked for on its export. */
export const fetchPointsHistory = (id: number) => api.request<PointsHistory>(`/admin/customers/${id}/points`);

/** D17 المحافظ: the balances, and the top-ups in the period. */
export const useWallets = (period: ReportPeriod) =>
  useQuery({
    queryKey: ['admin', 'wallets', period.from, period.to],
    queryFn: () => api.request<WalletsReport>(`/admin/wallets?${reportSearch(period)}`),
    placeholderData: keepPreviousData,
  });

/** D17 حركة المحافظ, with its filters. */
export const useWalletMovements = (period: ReportPeriod, kind: WalletKind | 'all', reason: WalletReason | 'all') =>
  useQuery({
    queryKey: ['admin', 'wallets', 'movements', period.from, period.to, kind, reason],
    queryFn: () => {
      const q = new URLSearchParams(reportSearch(period));
      if (kind !== 'all') q.set('kind', kind);
      if (reason !== 'all') q.set('reason', reason);
      return api.request<WalletMovements>(`/admin/wallets/movements?${q}`);
    },
    placeholderData: keepPreviousData,
  });
