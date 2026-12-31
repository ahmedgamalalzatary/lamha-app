import type { DriverOffer } from '@tawsela/shared';
import { useCallback, useEffect, useRef } from 'react';
import { AppState } from 'react-native';

/** An offer first shown this late into its countdown was not shown for the whole of it. */
const LATE_MS = 5_000;
/** Told just before the end: the next round starts on the same second. */
const EARLY_MS = 300;

/** Whether an offer that shows now, `intoMs` into a countdown of `seconds`, is still seen from its start. */
export const seenFromStart = (intoMs: number, seconds: number) => intoMs <= Math.min(LATE_MS, (seconds * 1000) / 3);

/**
 * Ignoring an order is a refusal (owner, 2026-12-31), only when its whole countdown ran on his screen: shown
 * from the start, the app open all along, nobody else took it and he did not answer. Closing the popup is not
 * an answer. `onIgnored` is then called; the server decides whether it counts. `dropped` is called with an
 * offer he answers, `closed` with one he closes.
 */
export function useIgnoredOffers({ offer, round, seconds, open, onIgnored }: { offer: DriverOffer | undefined; round: number; seconds: number; open: DriverOffer[]; onIgnored: (id: number) => void }) {
  const running = useRef(new Map<number, ReturnType<typeof setTimeout>>());
  const closedIds = useRef(new Set<number>());
  const tell = useRef(onIgnored);
  useEffect(() => {
    tell.current = onIgnored;
  });

  const dropped = useCallback((id: number) => {
    clearTimeout(running.current.get(id));
    running.current.delete(id);
  }, []);

  const id = offer?.id;
  const startsAt = offer ? Date.parse(offer.offeredAt) + round * seconds * 1000 : 0;
  useEffect(() => {
    if (id === undefined || running.current.has(id)) return;
    const closedByHim = closedIds.current;
    closedByHim.delete(id);
    const now = Date.now();
    if (AppState.currentState === 'background' || AppState.currentState === 'inactive') return;
    if (!seenFromStart(now - startsAt, seconds)) return;
    const timer = setTimeout(() => {
      running.current.delete(id);
      tell.current(id);
    }, Math.max(0, startsAt + seconds * 1000 - EARLY_MS - now));
    running.current.set(id, timer);
    // Another offer took its place on the screen: he no longer sees it. One he closed himself goes on.
    return () => {
      if (!closedByHim.has(id)) dropped(id);
    };
  }, [id, startsAt, seconds, dropped]);

  // Taken by someone, cancelled, or he is paused: it left the list.
  useEffect(() => {
    for (const key of [...running.current.keys()]) if (!open.some((o) => o.id === key)) dropped(key);
  }, [open, dropped]);

  useEffect(() => {
    const timers = running.current;
    const clear = () => {
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
    };
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') clear();
    });
    return () => {
      sub.remove();
      clear();
    };
  }, []);

  const closed = useCallback((key: number) => void closedIds.current.add(key), []);
  return { dropped, closed };
}
