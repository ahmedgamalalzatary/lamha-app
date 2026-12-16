import { CHAT, CHAT_PARTIES, type ChatParty, type ChatUnread } from '@tawsela/shared';

const PARTY_LABELS: Record<ChatParty, string> = { customer: 'العملاء', driver: 'المناديب' };

/** B1: a tab per side the API answered for (only the sides this account may read), customers first. */
export const partyTabs = (unread: ChatUnread | undefined): { party: ChatParty; label: string; waiting: number }[] =>
  CHAT_PARTIES.filter((party) => unread?.[party] !== undefined).map((party) => ({ party, label: PARTY_LABELS[party], waiting: unread![party]! }));

/** An answer takes up to 3 photos: the ones already picked stay, the rest are dropped. */
export function keepPhotos<T>(current: readonly T[], picked: readonly T[]): { photos: T[]; dropped: number } {
  const photos = [...current, ...picked].slice(0, CHAT.photosMax);
  return { photos, dropped: current.length + picked.length - photos.length };
}
