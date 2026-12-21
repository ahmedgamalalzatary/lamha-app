import { type AudioPlayer, createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import { useEffect, useState } from 'react';
import { AppState, Vibration } from 'react-native';
import { usePrinting } from '../print';
import { clearRingNotifications, setRingsHere } from '../ring';

/** A buzz and a rest, repeated for as long as the ring goes on. */
const BUZZ = [0, 800, 700];
let player: AudioPlayer | undefined;

function startTone(): void {
  // Heard on a silent phone too, and over other apps' sound: a missed order costs the store.
  void setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: 'mixWithOthers' }).catch(() => undefined);
  player ??= createAudioPlayer(require('../../../../assets/sounds/new_order.wav'));
  player.loop = true;
  void player.seekTo(0).catch(() => undefined);
  player.play();
}

/**
 * The ring of the open partner app (owner, 2026-12-21): the tone and the buzz go on without stopping
 * while any order waits for قبول or رفض. "صوت الإشعار" off leaves the buzz. In the background it stops,
 * and the pushes the API sends again ring instead; under Android's print window it goes on.
 */
export function useNewOrderRing(waiting: boolean, sound: boolean): void {
  const [left, setLeft] = useState(false);
  const away = !usePrinting() && left;
  useEffect(() => {
    const listener = AppState.addEventListener('change', (state) => setLeft(state === 'background'));
    return () => listener.remove();
  }, []);

  useEffect(() => {
    setRingsHere(!away);
    return () => setRingsHere(false);
  }, [away]);

  const ringing = waiting && !away;
  useEffect(() => {
    if (!ringing) return;
    Vibration.vibrate(BUZZ, true);
    if (sound) startTone();
    return () => {
      Vibration.cancel();
      player?.pause();
    };
  }, [ringing, sound]);

  useEffect(() => {
    // Back in the app: a push's long tone may still be playing.
    if (waiting && !left) void clearRingNotifications({ keepLocal: true });
  }, [waiting, left]);

  useEffect(() => {
    if (waiting) return () => void clearRingNotifications();
  }, [waiting]);
}
