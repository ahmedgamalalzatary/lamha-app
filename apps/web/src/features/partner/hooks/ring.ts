'use client';

import { useEffect } from 'react';
import { setLooping, unlockSound } from '@/features/alerts/ring';
import { ringTitle } from '../ring-logic';

/**
 * A3 (item 7): the store's new-order ring on /partner/orders, like the partner app: the app's
 * new-order sound repeats while `waiting` orders have not been seen (answered, or their popup or
 * details opened), and the tab's title blinks "(N) طلب جديد". The first click or key on the page
 * unlocks the sound, as for the admin bell.
 */
export function useNewOrderRing(waiting: number): void {
  useEffect(() => {
    document.addEventListener('pointerdown', unlockSound);
    document.addEventListener('keydown', unlockSound);
    return () => {
      document.removeEventListener('pointerdown', unlockSound);
      document.removeEventListener('keydown', unlockSound);
    };
  }, []);

  useEffect(() => {
    setLooping(waiting > 0);
    if (waiting === 0) return;
    const title = document.title;
    const alert = ringTitle(waiting);
    let shown = false;
    const timer = setInterval(() => {
      shown = !shown;
      document.title = shown ? alert : title;
    }, 1000);
    return () => {
      clearInterval(timer);
      document.title = title;
    };
  }, [waiting]);

  // Leaving the page stops it.
  useEffect(() => () => setLooping(false), []);
}
