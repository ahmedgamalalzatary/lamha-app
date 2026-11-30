import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ZoneOption } from '@tawsela/shared';
import { useSyncExternalStore } from 'react';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

/**
 * The stored onboarding could not be read this time (made first: the store reads it as it is made).
 * Its name starts with `use` so the React Compiler knows it is a hook: as `unreadable` the compiler
 * skipped it on later renders and the first screen crashed ("Rendered fewer hooks", build 104).
 */
const useUnreadable = create<boolean>(() => false);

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
    {
      name: 'tawsela.onboarding',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({ introSeen: s.introSeen, zone: s.zone }),
      // A read that fails (a broken stored value) never finishes hydration in zustand, and the first
      // screen would wait for ever: it counts as read, with a fresh phone's defaults.
      onRehydrateStorage: () => {
        useUnreadable.setState(false);
        return (_state, error) => {
          if (error) useUnreadable.setState(true);
        };
      },
    },
  ),
);

/** True once the stored onboarding was read, or could not be (the first screen waits for it). */
export function useOnboardingReady(): boolean {
  const unreadable = useUnreadable();
  const hydrated = useSyncExternalStore(
    (changed) => useOnboarding.persist.onFinishHydration(changed),
    () => useOnboarding.persist.hasHydrated(),
  );
  return unreadable || hydrated;
}

/** Tests start from a fresh phone. */
export async function resetOnboarding(): Promise<void> {
  useOnboarding.setState({ introSeen: false, zone: null });
  await useOnboarding.persist.rehydrate();
}
