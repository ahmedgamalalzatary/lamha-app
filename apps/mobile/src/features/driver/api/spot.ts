import { DRIVER_LOCATION_HEADER, driverSpotHeader } from '@tawsela/shared';
import * as Location from 'expo-location';

/** A fix younger than this is good enough for "على بعد … كم منك". */
const FRESH_MS = 60_000;

/**
 * Where his phone is now, as the header for GET /driver/offers (owner, 2026-12-02; store review R6):
 * the API answers each offer's distance and puts the nearest first, and keeps nothing. While the app
 * is open only, never in the background. No permission or no fix: no header, and the offers come
 * oldest first as before.
 */
export async function spotHeaders(): Promise<Record<string, string> | undefined> {
  try {
    if (!(await Location.getForegroundPermissionsAsync()).granted) return undefined;
    const fix =
      (await Location.getLastKnownPositionAsync({ maxAge: FRESH_MS })) ?? (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
    return { [DRIVER_LOCATION_HEADER]: driverSpotHeader({ lat: fix.coords.latitude, lng: fix.coords.longitude }) };
  } catch {
    return undefined;
  }
}
