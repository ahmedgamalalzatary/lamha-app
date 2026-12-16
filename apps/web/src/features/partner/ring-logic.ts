/** A3 (item 7): the rules of the store's new-order ring, kept apart from the sound and the page. */

/** New orders still ringing: in قيد المراجعة and not seen (popup closed or details opened). */
export const unseenCount = (pending: readonly { id: number }[] | undefined, seen: ReadonlySet<number>): number =>
  (pending ?? []).filter((o) => !seen.has(o.id)).length;

/** The tab title while it rings. */
export const ringTitle = (n: number): string => `(${n}) ${n === 1 ? 'طلب جديد' : 'طلبات جديدة'}`;

/** The repeating ring plays only while wanted, after a click unlocked the page, and not muted. */
export const loopPlays = (s: { wanted: boolean; unlocked: boolean; muted: boolean }): boolean => s.wanted && s.unlocked && !s.muted;
