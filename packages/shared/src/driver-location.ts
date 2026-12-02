import { distanceKm, type LatLng } from './address.js';

/**
 * The driver's spot (owner, 2026-12-02; store review R6): while الشغل is open the app sends where the
 * phone is with each offers request, so every offer shows how far its pickup is and the nearest come
 * first. It goes in a header, not the URL, so no access log keeps it, and the API never stores it.
 */
export const DRIVER_LOCATION_HEADER = 'x-driver-location';

const NUMBER = /^-?\d{1,3}(\.\d+)?$/;

/** "lat,lng" from the header; null for anything missing or out of range. */
export function parseDriverSpot(raw: string | undefined): LatLng | null {
  const parts = raw?.trim().split(',');
  if (parts?.length !== 2 || !parts.every((p) => NUMBER.test(p))) return null;
  const [lat, lng] = parts.map(Number) as [number, number];
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}

/** The header's value: four decimals (about 11 m) are plenty for a distance. */
export const driverSpotHeader = (spot: LatLng): string => `${spot.lat.toFixed(4)},${spot.lng.toFixed(4)}`;

/** How far the pickup is from him, in km to one decimal; null when either spot is unknown. */
export function pickupKm(from: LatLng | null, pickup: LatLng | null): number | null {
  if (!from || !pickup) return null;
  return Math.round(distanceKm(from, pickup) * 10) / 10;
}

/** Nearest pickup first; offers with no distance last. Equal ones keep their order (oldest first). */
export function nearestFirst<T extends { pickupKm: number | null }>(offers: readonly T[]): T[] {
  return [...offers].sort((a, b) => {
    if (a.pickupKm === null || b.pickupKm === null) return a.pickupKm === b.pickupKm ? 0 : a.pickupKm === null ? 1 : -1;
    return a.pickupKm - b.pickupKm;
  });
}
