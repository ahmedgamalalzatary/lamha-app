import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Platform } from 'react-native';
import { api } from '@/core/api/client';
import { appBuild, blockApp, checkAppVersion, dismissUpdate, useAppUpdate } from '@/core/version/app-update';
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

const policy = (minBuild: number, latestBuild: number) => async () => ({ android: { minBuild, latestBuild }, ios: { minBuild: 1, latestBuild: 1 } });
const android = (build: number) => ({ build, platform: 'android' as const });

beforeEach(async () => {
  useAppUpdate.setState({ blocked: false, offered: false, latest: 0 });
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

  it('below the lowest locks the app; at it, tells once per newer build; at the latest, nothing', async () => {
    await checkAppVersion(policy(10, 14), android(9));
    expect(useAppUpdate.getState()).toMatchObject({ blocked: true, offered: false });

    await checkAppVersion(policy(10, 14), android(12));
    expect(useAppUpdate.getState()).toMatchObject({ blocked: false, offered: true });
    await dismissUpdate();
    await checkAppVersion(policy(10, 14), android(12));
    expect(useAppUpdate.getState().offered).toBe(false);
    // A newer build tells again.
    await checkAppVersion(policy(10, 15), android(12));
    expect(useAppUpdate.getState().offered).toBe(true);

    await checkAppVersion(policy(10, 15), android(15));
    expect(useAppUpdate.getState()).toMatchObject({ blocked: false, offered: false });
  });

  it('a check still reading what the user has seen neither reopens a dismissed prompt nor clears a newer lock', async () => {
    useAppUpdate.setState({ offered: true, latest: 14 });
    let release!: () => void;
    const slow = () => new Promise<null>((resolve) => (release = () => resolve(null)));
    jest.spyOn(AsyncStorage, 'getItem').mockImplementationOnce(slow);
    const pending = checkAppVersion(policy(10, 14), android(12));
    await Promise.resolve();
    await dismissUpdate();
    release();
    await pending;
    expect(useAppUpdate.getState().offered).toBe(false);

    jest.spyOn(AsyncStorage, 'getItem').mockImplementationOnce(slow);
    const older = checkAppVersion(policy(10, 15), android(12));
    await Promise.resolve();
    blockApp();
    release();
    await older;
    expect(useAppUpdate.getState().blocked).toBe(true);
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

  it('the update screen tells the user to update from their store; no button, nothing closes it', async () => {
    await render(<ForceUpdateScreen />);
    expect(screen.getByText('حدّث التطبيق')).toBeTruthy();
    expect(screen.getByText('النسخة دي مبقتش شغالة. حدّث وصّل من المتجر اللي نزّلته منه عشان تكمل.')).toBeTruthy();
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  it('"تمام" closes the prompt and remembers it for that build', async () => {
    useAppUpdate.setState({ offered: true, latest: 14 });
    await render(<UpdatePrompt />);
    expect(await screen.findByText('في نسخة جديدة')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'تمام' }));
    expect(useAppUpdate.getState().offered).toBe(false);
    expect(await AsyncStorage.getItem('app-update-seen:14')).toBe('1');
  });
});
