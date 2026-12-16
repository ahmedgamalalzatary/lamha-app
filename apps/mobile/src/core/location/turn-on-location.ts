import * as Location from 'expo-location';
import { Linking, Platform } from 'react-native';

/**
 * What stands between the app and the phone's location: 'permission' while the app may not read it
 * (asked first, even with the phone's location on), 'service' while the phone's location is off.
 */
export type LocationMissing = 'permission' | 'service' | null;

export async function locationMissing(): Promise<LocationMissing> {
  if (!(await Location.getForegroundPermissionsAsync()).granted) return 'permission';
  return (await Location.hasServicesEnabledAsync()) ? null : 'service';
}

/**
 * "تفعيل الموقع": asks for the app's location permission, then for the phone's location itself. On
 * Android that is the phone's own "turn on location" dialog, not the app's settings; an iPhone app
 * cannot open the Location Services switch, so it gets the app's settings. The app's settings also
 * when the permission can no longer be asked for.
 */
export async function turnOnLocation(): Promise<void> {
  let permission = await Location.getForegroundPermissionsAsync();
  if (!permission.granted) {
    permission = await Location.requestForegroundPermissionsAsync();
    if (!permission.granted) {
      if (!permission.canAskAgain) await Linking.openSettings();
      return;
    }
  }
  if (await Location.hasServicesEnabledAsync()) return;
  try {
    await Location.enableNetworkProviderAsync();
  } catch {
    // Refused, or not on this phone.
  }
  if (Platform.OS !== 'android' && !(await Location.hasServicesEnabledAsync())) await Linking.openSettings();
}
