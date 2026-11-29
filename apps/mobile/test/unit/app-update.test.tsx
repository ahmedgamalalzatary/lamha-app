import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Linking, Platform } from 'react-native';
import { api } from '@/core/api/client';
import { appBuild, checkAppVersion, dismissUpdate, useAppUpdate } from '@/core/version/app-update';
import { ForceUpdateScreen, UpdatePrompt } from '@/core/version/VersionGate';

// This install's app config, as app.config.ts would build it; each test sets what it needs.
const mockConfig: { current: unknown } = { current: null };
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: {
    get expoConfig() {
      return mockConfig.current;
    },
  },
}));

const STORE = 'https://play.google.com/store/apps/details?id=com.wassal.app';
const policy = (minBuild: number, latestBuild: number) => async () => ({
  android: { minBuild, latestBuild, storeUrl: STORE },
  ios: { minBuild: 1, latestBuild: 1, storeUrl: '' },
});
const android = (build: number) => ({ build, platform: 'android' as const });

beforeEach(async () => {
  useAppUpdate.setState({ blocked: false, offered: false, storeUrl: '', latest: 0 });
  await AsyncStorage.clear();
});
afterEach(() => jest.restoreAllMocks());

describe('the app version check (L13)', () => {
  it("reads this install's build from the app config; the web build has none", () => {
    mockConfig.current = { name: 'Wassal', slug: 'wassal', android: { versionCode: 7 }, ios: { buildNumber: '9' } };
    jest.replaceProperty(Platform, 'OS', 'android');
    expect(appBuild()).toEqual({ build: 7, platform: 'android' });
    jest.replaceProperty(Platform, 'OS', 'ios');
    expect(appBuild()).toEqual({ build: 9, platform: 'ios' });
    jest.replaceProperty(Platform, 'OS', 'web');
    expect(appBuild()).toBeNull();
  });

  it('below the minimum locks the app; at it, asks once per newer build; at the latest, nothing', async () => {
    await checkAppVersion(policy(10, 14), android(9));
    expect(useAppUpdate.getState()).toMatchObject({ blocked: true, offered: false, storeUrl: STORE });

    await checkAppVersion(policy(10, 14), android(12));
    expect(useAppUpdate.getState()).toMatchObject({ blocked: false, offered: true });
    await dismissUpdate();
    await checkAppVersion(policy(10, 14), android(12));
    expect(useAppUpdate.getState().offered).toBe(false);
    // A newer build asks again.
    await checkAppVersion(policy(10, 15), android(12));
    expect(useAppUpdate.getState().offered).toBe(true);

    await checkAppVersion(policy(10, 15), android(15));
    expect(useAppUpdate.getState()).toMatchObject({ blocked: false, offered: false });
  });

  it('sends the build on every call, and a 426 answer locks the app', async () => {
    mockConfig.current = { name: 'Wassal', slug: 'wassal', android: { versionCode: 7 } };
    jest.replaceProperty(Platform, 'OS', 'android');
    const fetch = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(JSON.stringify({ statusCode: 426, code: 'UPGRADE_REQUIRED', message: 'update' }), { status: 426 }));
    await expect(api('/catalog/home')).rejects.toMatchObject({ status: 426, code: 'UPGRADE_REQUIRED' });
    expect(fetch.mock.calls[0]![1]!.headers).toMatchObject({ 'x-app-build': '7', 'x-app-platform': 'android' });
    expect(useAppUpdate.getState().blocked).toBe(true);
  });

  it('the update screen opens the link; nothing closes it', async () => {
    useAppUpdate.setState({ blocked: true, storeUrl: STORE });
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await render(<ForceUpdateScreen />);
    expect(screen.getByText('حدّث التطبيق')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'إغلاق' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'حدّث دلوقتي' }));
    expect(open).toHaveBeenCalledWith(STORE);
  });

  it('"بعدين" closes the prompt and remembers it for that build', async () => {
    useAppUpdate.setState({ offered: true, storeUrl: STORE, latest: 14 });
    await render(<UpdatePrompt />);
    expect(await screen.findByText('في نسخة جديدة')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'بعدين' }));
    expect(useAppUpdate.getState().offered).toBe(false);
    expect(await AsyncStorage.getItem('app-update-seen:14')).toBe('1');
  });
});
