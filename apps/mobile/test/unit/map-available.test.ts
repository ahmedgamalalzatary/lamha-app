import { Platform } from 'react-native';
import { themes } from '@/core/theme';
import { mapAvailable, mapLook, mapProvider } from '@/features/addresses/map-available';

/** What app.config.ts put in the build's `extra`. */
const config: { extra: { googleMaps?: boolean; googleMapsIos?: boolean } } = { extra: {} };
jest.mock('expo-constants', () => ({ __esModule: true, default: { get expoConfig() { return config; } } }));

function built(extra: { googleMaps?: boolean; googleMapsIos?: boolean }) {
  config.extra = extra;
}

describe('the map picker on each phone (owner, 2026-12-05: Google Maps on iPhone too)', () => {
  it('Android draws Google with its key, and a stand-in without one', () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    built({ googleMaps: true });
    expect(mapAvailable()).toBe(true);
    expect(mapProvider()).toBe('google'); // react-native-maps' PROVIDER_GOOGLE
    built({ googleMaps: false });
    expect(mapAvailable()).toBe(false);
  });

  it("iPhone draws Google when the build has the iOS key, otherwise Apple's map (CodeRabbit: never Google without it)", () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    built({ googleMapsIos: true });
    expect(mapAvailable()).toBe(true);
    expect(mapProvider()).toBe('google');
    built({ googleMapsIos: false });
    expect(mapAvailable()).toBe(true);
    expect(mapProvider()).toBeUndefined();
  });
});

it('the map follows the mode: Google takes a dark style, Apple its own dark map; light is left as it was', () => {
  expect(mapLook(themes.light)).toEqual({ customMapStyle: [], userInterfaceStyle: 'light' });
  const dark = mapLook(themes.dark);
  expect(dark.userInterfaceStyle).toBe('dark');
  expect(dark.customMapStyle.length).toBeGreaterThan(5);
});
