import { DRIVER_LOCATION_HEADER, driverSpotHeader, type LatLng } from '@tawsela/shared';
import * as Location from 'expo-location';

/** A fix younger than this is good enough for "على بعد … كم منك". */
const FRESH_MS = 60_000;
/** Indoors a new fix may never come: the offers go without the distance after this long. */
const FIX_WAIT_MS = 3_000;

const giveUp = () => new Promise<never>((_, reject) => setTimeout(() => reject(new Error('no fix in time')), FIX_WAIT_MS));

/** Where his phone is now: a recent fix, else a new one; null without the permission or a fix in time. */
export async function phoneSpot(): Promise<LatLng | null> {
  try {
    if (!(await Location.getForegroundPermissionsAsync()).granted) return null;
    const fix =
      (await Location.getLastKnownPositionAsync({ maxAge: FRESH_MS })) ??
      (await Promise.race([Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }), giveUp()]));
    return { lat: fix.coords.latitude, lng: fix.coords.longitude };
  } catch {
    return null;
  }
}

/**
 * Where his phone is now, as the header for GET /driver/offers (owner, 2026-12-02; store review R6):
 * the API answers each offer's distance and puts the nearest first, and keeps nothing. While the app
 * is open only, never in the background. No permission, or no fix within FIX_WAIT_MS: no header,
 * and the offers come oldest first as before.
 */
export async function spotHeaders(): Promise<Record<string, string> | undefined> {
  const spot = await phoneSpot();
  return spot ? { [DRIVER_LOCATION_HEADER]: driverSpotHeader(spot) } : undefined;
}
