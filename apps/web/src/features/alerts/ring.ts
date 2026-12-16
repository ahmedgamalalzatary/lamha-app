'use client';

import { useSyncExternalStore } from 'react';
import { loopPlays } from '@/features/partner/ring-logic';

/**
 * The dashboard's ring (A2; A3's partner ring uses it too): the app's own new-order sound.
 * Browsers play sound only after the user clicked or typed on the page, so the first click anywhere
 * unlocks it for this tab; until then the bell shows "تفعيل الصوت". Muting is kept in this browser.
 */
const FILE = '/sounds/new_order.wav';
const MUTED_KEY = 'tw.alerts.muted';

let audio: HTMLAudioElement | null = null;
/** A3: the partner's new-order ring, which repeats until the order is seen. */
let loopAudio: HTMLAudioElement | null = null;
let looping = false;
let unlocked = false;
let muted = typeof window !== 'undefined' && window.localStorage.getItem(MUTED_KEY) === '1';
let snapshot = { unlocked, muted };
const listeners = new Set<() => void>();

const notify = () => {
  snapshot = { unlocked, muted };
  listeners.forEach((l) => l());
  applyLoop();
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

/** A3: rings again and again while `on` (once unlocked and not muted), silent when off. */
export function setLooping(on: boolean): void {
  looping = on;
  applyLoop();
}

function applyLoop(): void {
  if (!canPlay()) return;
  if (loopPlays({ wanted: looping, unlocked, muted })) {
    const a = (loopAudio ??= new Audio(FILE));
    a.loop = true;
    if (a.paused) play(a).catch(() => undefined);
  } else if (loopAudio && !loopAudio.paused) {
    loopAudio.pause();
    loopAudio.currentTime = 0;
  }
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
