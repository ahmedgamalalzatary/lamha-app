import type { AdminOrder } from '@tawsela/shared';

/** "2 ي - 3 س", "3 س - 2 د", "5 د": the two largest parts, as the orders table shows a length of time. */
export function spanText(minutes: number): string {
  const m = Math.max(0, Math.floor(minutes));
  const days = Math.floor(m / 1440);
  const hours = Math.floor((m % 1440) / 60);
  const rest = m % 60;
  const parts = days ? [`${days} ي`, hours ? `${hours} س` : ''] : hours ? [`${hours} س`, rest ? `${rest} د` : ''] : [`${rest} د`];
  return parts.filter(Boolean).join(' - ');
}

/** منذ: how long ago, in its largest part only. */
export const sinceText = (iso: string, now: number) => {
  const minutes = (now - new Date(iso).getTime()) / 60_000;
  return minutes < 1 ? 'الآن' : `منذ ${spanText(minutes).split(' - ')[0]!}`;
};

const CAIRO = { timeZone: 'Africa/Cairo' } as const;
export const cairoDate = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { ...CAIRO, day: 'numeric', month: 'numeric', year: 'numeric' });
export const cairoTime = (iso: string) => new Date(iso).toLocaleTimeString('en-US', { ...CAIRO, hour: 'numeric', minute: '2-digit' });

export const mapLink = (p: { lat: number; lng: number }) => `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}`;

/** التوصيل: who brings it. */
export const deliveryText = (o: Pick<AdminOrder, 'mode' | 'deliveredBy'>) => (o.mode === 'pickup' ? 'استلام' : o.deliveredBy === 'store' ? 'المتجر' : 'التطبيق');
