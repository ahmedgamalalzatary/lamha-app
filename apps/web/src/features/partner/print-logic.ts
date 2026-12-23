import type { OrderStatus } from '@tawsela/shared';

/** The rules of the store's order printing (owner, 2026-12-23: as on the partner app), kept apart from the page. */

const PRINTABLE: readonly OrderStatus[] = ['preparing', 'ready', 'out_for_delivery', 'delivered'];

/** طباعة shows on an accepted order only. */
export const printable = (status: OrderStatus): boolean => PRINTABLE.includes(status);

/** Orders remembered as printed; far more than ever wait at once. */
export const KEEP_PRINTED = 200;

/** The next new order to print by itself: the oldest not printed yet (the list comes newest first). */
export const nextToPrint = (waiting: readonly { id: number }[] | undefined, printed: readonly number[]): number | undefined =>
  waiting?.findLast((o) => !printed.includes(o.id))?.id;

/** The printed orders with `id` added, the latest `KEEP_PRINTED` only. */
export const rememberPrinted = (printed: readonly number[], id: number): number[] =>
  printed.includes(id) ? [...printed] : [...printed, id].slice(-KEEP_PRINTED);
