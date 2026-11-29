import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ZoneOption } from '@tawsela/shared';
import { useSyncExternalStore } from 'react';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

/**
 * What this phone remembers before any account (L8 #17): that the intro slides were seen, and the
 * zone picked in "نوصلك فين؟". The zone limits the store lists until a saved address takes over.
 */
export const useOnboarding = create<{
  introSeen: boolean;
  zone: ZoneOption | null;
  seeIntro: () => void;
  pickZone: (zone: ZoneOption) => void;
}>()(
  persist(
    (set) => ({
      introSeen: false,
      zone: null,
      seeIntro: () => set({ introSeen: true }),
      pickZone: (zone) => set({ zone, introSeen: true }),
    }),
    { name: 'tawsela.onboarding', storage: createJSONStorage(() => AsyncStorage), partialize: (s) => ({ introSeen: s.introSeen, zone: s.zone }) },
  ),
);

/** True once the stored onboarding was read (the first screen waits for it). */
export function useOnboardingReady(): boolean {
  return useSyncExternalStore(
    (changed) => useOnboarding.persist.onFinishHydration(changed),
    () => useOnboarding.persist.hasHydrated(),
  );
}

/** Tests start from a fresh phone. */
export async function resetOnboarding(): Promise<void> {
  useOnboarding.setState({ introSeen: false, zone: null });
  await useOnboarding.persist.rehydrate();
}
