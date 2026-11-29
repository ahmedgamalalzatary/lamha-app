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
