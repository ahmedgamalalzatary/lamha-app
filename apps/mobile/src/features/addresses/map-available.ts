import Constants from 'expo-constants';
import { Platform } from 'react-native';
import type { Theme } from '@/core/theme';

/**
 * Whether the app can draw the map. Android's Google map needs GOOGLE_MAPS_API_KEY at build time
 * (app.config.ts) and crashes without it, so Android shows a stand-in and takes the phone's location as
 * the spot. iOS always has a map: Google's with GOOGLE_MAPS_IOS_API_KEY, Apple's without.
 */
export function mapAvailable(): boolean {
  return Platform.OS === 'ios' || Constants.expoConfig?.extra?.googleMaps === true;
}

/**
 * The map's provider: Google on Android (react-native-maps' PROVIDER_GOOGLE), and on iOS when the build
 * set Google Maps up there (owner, 2026-12-05: Google's map has far more of Egypt than Apple's). Asking
 * for Google on an iOS build without it throws, so that build leaves it unset and Apple's map draws.
 */
export function mapProvider(): 'google' | undefined {
  if (Platform.OS === 'android') return 'google';
  return Constants.expoConfig?.extra?.googleMapsIos === true ? 'google' : undefined;
}

/** The map in the app's mode: Google takes its dark style from the theme, Apple's map has its own. */
export const mapLook = ({ dark, mapStyle }: Theme) => ({ customMapStyle: mapStyle, userInterfaceStyle: dark ? ('dark' as const) : ('light' as const) });
