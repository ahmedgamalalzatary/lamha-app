import AsyncStorage from '@react-native-async-storage/async-storage';
import { type AppPlatform, type VersionPolicy, versionStatus } from '@tawsela/shared';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { create } from 'zustand';

/**
 * This install's store build (Android's versionCode, iOS's buildNumber, from app.config.ts) and
 * platform, sent on every call (L13). The web build (screenshots only) has none and is never checked.
 */
export function appBuild(): { build: number; platform: AppPlatform } | null {
  const config = Constants.expoConfig;
  if (Platform.OS === 'android') {
    const build = config?.android?.versionCode;
    return typeof build === 'number' ? { build, platform: 'android' } : null;
  }
  if (Platform.OS === 'ios') {
    const build = Number(config?.ios?.buildNumber);
    return Number.isInteger(build) && build > 0 ? { build, platform: 'ios' } : null;
  }
  return null;
}

interface UpdateState {
  /** Below the minimum: the whole app is the update screen. */
  blocked: boolean;
  /** A newer build exists and this one has not been asked about it yet. */
  offered: boolean;
  storeUrl: string;
  /** The latest build the prompt is about, to remember "بعدين" for it. */
  latest: number;
}

export const useAppUpdate = create<UpdateState>(() => ({ blocked: false, offered: false, storeUrl: '', latest: 0 }));

/** "بعدين" is remembered per latest build: the prompt comes back only for a newer one. */
const seenKey = (latest: number) => `app-update-seen:${latest}`;

/** Any call answered 426 UPGRADE_REQUIRED: the API refuses this build, so the app locks at once. */
export function blockApp(): void {
  useAppUpdate.setState({ blocked: true, offered: false });
}

/** Reads the policy and sets the screen: blocked, the one-time prompt, or nothing. */
export async function checkAppVersion(read: () => Promise<VersionPolicy>, me = appBuild()): Promise<void> {
  if (!me) return;
  const p = (await read())[me.platform];
  const status = versionStatus(me.build, p);
  if (status === 'blocked') {
    useAppUpdate.setState({ blocked: true, offered: false, storeUrl: p.storeUrl, latest: p.latestBuild });
    return;
  }
  const seen = status === 'update' ? await AsyncStorage.getItem(seenKey(p.latestBuild)).catch(() => null) : null;
  useAppUpdate.setState({ blocked: false, offered: status === 'update' && !seen, storeUrl: p.storeUrl, latest: p.latestBuild });
}

/** "بعدين" on the prompt. */
export async function dismissUpdate(): Promise<void> {
  const { latest } = useAppUpdate.getState();
  useAppUpdate.setState({ offered: false });
  await AsyncStorage.setItem(seenKey(latest), '1').catch(() => undefined);
}
