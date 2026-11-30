import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, renderHook } from '@testing-library/react-native';
import { useOnboarding, useOnboardingReady } from '@/core/onboarding';

describe('the stored onboarding (L8 #17)', () => {
  afterEach(async () => {
    await AsyncStorage.clear();
  });

  it('is ready once read', async () => {
    await AsyncStorage.setItem('tawsela.onboarding', JSON.stringify({ state: { introSeen: true, zone: null }, version: 0 }));
    await act(() => useOnboarding.persist.rehydrate());
    const { result } = await renderHook(() => useOnboardingReady());
    expect(result.current).toBe(true);
    expect(useOnboarding.getState().introSeen).toBe(true);
  });

  // Build 104 crashed on open ("Rendered fewer hooks than expected" in the first screen): the React
  // Compiler did not know the unreadable store was a hook, and skipped it on a later render.
  it('the first screen can draw again after it is read (the session loading) without a crash', async () => {
    await act(() => useOnboarding.persist.rehydrate());
    const { result, rerender } = await renderHook(({ tick }: { tick: number }) => [useOnboardingReady(), tick] as const, { initialProps: { tick: 0 } });
    await rerender({ tick: 1 });
    await rerender({ tick: 2 });
    expect(result.current).toEqual([true, 2]);
  });

  it('a stored value it cannot read still lets the app start, as a fresh phone', async () => {
    // setState writes to storage too, so the broken value goes in after it.
    useOnboarding.setState({ introSeen: false, zone: null });
    await AsyncStorage.setItem('tawsela.onboarding', '{not json');
    await act(() => useOnboarding.persist.rehydrate());
    const { result } = await renderHook(() => useOnboardingReady());
    expect(result.current).toBe(true);
    expect(useOnboarding.getState().introSeen).toBe(false);
  });
});
