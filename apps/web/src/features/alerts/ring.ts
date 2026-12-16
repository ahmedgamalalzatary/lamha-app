'use client';

import { useSyncExternalStore } from 'react';

/**
 * The dashboard's ring (A2; A3's partner ring uses it too): the app's own new-order sound.
 * Browsers play sound only after the user clicked or typed on the page, so the first click anywhere
 * unlocks it for this tab; until then the bell shows "تفعيل الصوت". Muting is kept in this browser.
 */
const FILE = '/sounds/new_order.wav';
const MUTED_KEY = 'tw.alerts.muted';

let audio: HTMLAudioElement | null = null;
let unlocked = false;
let muted = typeof window !== 'undefined' && window.localStorage.getItem(MUTED_KEY) === '1';
let snapshot = { unlocked, muted };
const listeners = new Set<() => void>();

const notify = () => {
  snapshot = { unlocked, muted };
  listeners.forEach((l) => l());
};
// jsdom (the dashboard's tests) has no media playback.
const canPlay = () => typeof window !== 'undefined' && typeof Audio !== 'undefined' && !/jsdom/i.test(navigator.userAgent);
const element = () => (audio ??= new Audio(FILE));

const play = (a: HTMLAudioElement): Promise<void> => {
  try {
    return Promise.resolve(a.play());
  } catch (err) {
    return Promise.reject(err);
  }
};

/** Called on a click or a key: plays nothing, but lets later rings play. */
export function unlockSound(): void {
  if (unlocked || !canPlay()) return;
  const a = element();
  a.muted = true;
  unlocked = true;
  notify();
  play(a)
    .then(() => {
      a.pause();
      a.currentTime = 0;
    })
    .catch(() => {
      unlocked = false;
      notify();
    })
    .finally(() => {
      a.muted = false;
    });
}

/** One ring, if the tab is unlocked and not muted. */
export function ringOnce(): void {
  if (!unlocked || muted || !canPlay()) return;
  const a = element();
  a.loop = false;
  a.currentTime = 0;
  play(a).catch(() => undefined);
}

export function setMuted(on: boolean): void {
  muted = on;
  window.localStorage.setItem(MUTED_KEY, on ? '1' : '0');
  notify();
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const SERVER = { unlocked: false, muted: false };

export const useSound = () => useSyncExternalStore(subscribe, () => snapshot, () => SERVER);
