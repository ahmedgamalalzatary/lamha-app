/** A3 (item 7): the rules of the store's new-order ring, kept apart from the sound and the page. */

/**
 * Orders ringing: every order still in قيد المراجعة (owner, 2026-12-23, as on the partner app). Closing
 * its popup or opening its details does not stop it; only قبول or رفض (or the customer cancelling) does.
 */
export const waitingCount = (pending: readonly { id: number }[] | undefined): number => pending?.length ?? 0;

/** The tab title while it rings. */
export const ringTitle = (n: number): string => `(${n}) ${n === 1 ? 'طلب جديد' : 'طلبات جديدة'}`;

/** The repeating ring plays only while wanted, after a click unlocked the page, and not muted. */
export const loopPlays = (s: { wanted: boolean; unlocked: boolean; muted: boolean }): boolean => s.wanted && s.unlocked && !s.muted;
