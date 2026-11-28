import type { StorePage } from '@tawsela/shared';

const DAY = 24 * 3600_000;

/** Whole days since a review was written: 0 reads "النهارده" (L2 #5). */
export function daysAgo(iso: string, now: Date = new Date()): number {
  return Math.max(0, Math.floor((now.getTime() - new Date(iso).getTime()) / DAY));
}

/** "المواعيد" on the info sheet (L2 #5). */
export type HoursLine = { kind: 'allDay' } | { kind: 'openUntil'; time: string } | { kind: 'opensAt'; time: string } | { kind: 'closed' };

/**
 * Open and closing at the same time is open all day; open shows until when; closed by its hours shows when it
 * opens; closed by the store's switch has no time.
 */
export function hoursLine(store: Pick<StorePage, 'isOpen' | 'opensAt' | 'hours'>): HoursLine {
  if (store.isOpen) return store.hours.opensAt === store.hours.closesAt ? { kind: 'allDay' } : { kind: 'openUntil', time: store.hours.closesAt };
  return store.opensAt ? { kind: 'opensAt', time: store.opensAt } : { kind: 'closed' };
}

/** The link "شارك" sends: it opens the store in the app (L2 #5). [Open] A web link once the app has a domain. */
export const storeLink = (id: number) => `wassal://store/${id}`;
