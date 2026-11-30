import type { ReportPeriod } from '@tawsela/shared';

/** A report call's query (D0): its Cairo days, and the store when the admin picked one. */
export function reportSearch(period: ReportPeriod, storeId?: number | null): string {
  const q = new URLSearchParams({ from: period.from, to: period.to });
  if (storeId) q.set('storeId', String(storeId));
  return q.toString();
}
