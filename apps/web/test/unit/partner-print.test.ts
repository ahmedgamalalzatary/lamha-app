import { describe, expect, it } from 'vitest';
import { KEEP_PRINTED, nextToPrint, printable, rememberPrinted } from '@/features/partner/print-logic';

describe('the store’s order printing (owner, 2026-12-23: as on the partner app)', () => {
  it('offers طباعة only on an accepted order', () => {
    for (const s of ['preparing', 'ready', 'out_for_delivery', 'delivered'] as const) expect(printable(s)).toBe(true);
    for (const s of ['pending_review', 'awaiting_approval', 'rejected', 'cancelled'] as const) expect(printable(s)).toBe(false);
  });

  it('prints the new orders one at a time, the oldest first, each once', () => {
    // The list comes newest first.
    const waiting = [{ id: 7 }, { id: 5 }, { id: 3 }];
    expect(nextToPrint(waiting, [])).toBe(3);
    expect(nextToPrint(waiting, [3])).toBe(5);
    expect(nextToPrint(waiting, [3, 5, 7])).toBeUndefined();
    expect(nextToPrint([], [])).toBeUndefined();
    expect(nextToPrint(undefined, [])).toBeUndefined();
  });

  it('remembers the printed orders, only the latest ones', () => {
    expect(rememberPrinted([1, 2], 3)).toEqual([1, 2, 3]);
    expect(rememberPrinted([1, 2], 2)).toEqual([1, 2]);
    const full = Array.from({ length: KEEP_PRINTED }, (_, i) => i);
    const next = rememberPrinted(full, 999);
    expect(next).toHaveLength(KEEP_PRINTED);
    expect(next.at(-1)).toBe(999);
    expect(next[0]).toBe(1);
  });
});
