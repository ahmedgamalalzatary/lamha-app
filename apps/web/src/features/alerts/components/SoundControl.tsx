'use client';

import { Volume2, VolumeX } from 'lucide-react';
import { setMuted, unlockSound, useSound } from '../ring';

/** "تفعيل الصوت" until the page may play sound, then a speaker that mutes it in this browser. */
export function SoundControl() {
  const sound = useSound();
  if (!sound.unlocked && !sound.muted) {
    return (
      <button type="button" onClick={unlockSound} className="rounded-full bg-tw-50 px-3 py-1 text-xs font-semibold text-tw-700">
        تفعيل الصوت
      </button>
    );
  }
  return (
    <button
      type="button"
      aria-label={sound.muted ? 'تشغيل الصوت' : 'كتم الصوت'}
      onClick={() => setMuted(!sound.muted)}
      className="grid size-9 place-items-center rounded-lg text-tw-ink-2 hover:bg-tw-input hover:text-tw-ink"
    >
      {sound.muted ? <VolumeX className="size-5" aria-hidden /> : <Volume2 className="size-5" aria-hidden />}
    </button>
  );
}
