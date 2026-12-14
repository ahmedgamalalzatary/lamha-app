// Live tracking (owner, 2026-12-14; contract §8.8 "Live tracking", §10): while an order is out for
// delivery, the delivery man's phone sends where he is and his customer sees him on a map.
import { distanceKm, type LatLng } from './address.js';
import type { CartMode } from './cart.js';
import type { OrderStatus } from './enums.js';

export const TRACKING = {
  /** The driver app sends his spot this often, or sooner after sendEveryM metres. */
  sendEveryMs: 10_000,
  sendEveryM: 50,
  /** The API keeps at most one spot this often per delivery man; the rest are answered and dropped. */
  keepEveryMs: 5_000,
  /** His last known spot is saved once his spots stop this long… */
  quietMs: 120_000,
  /** …or at most this often while he moves, so a crash loses at most this much. */
  saveEveryMs: 300_000,
  /** Older than this, the customer's map says "آخر تحديث من … دقيقة". */
  staleMs: 60_000,
  /** The free estimate's average speed: no Google Directions (paid per call). */
  speedKmh: 20,
} as const;

/** Where he was, and when (ISO). */
export interface DriverSpot extends LatLng {
  at: string;
}

/** The socket event to his customer: one of the orders he has on the way moved. */
export interface DriverSpotEvent extends DriverSpot {
  orderId: number;
}

/** On the customer's order while it is out for delivery: the three points of the map; null otherwise. */
export interface OrderTracking {
  store: LatLng | null;
  home: LatLng | null;
  /** His latest spot; null until his phone sends one. */
  spot: DriverSpot | null;
}

/** An order he carries, as the admins' map names it. */
export interface CarriedOrder {
  id: number;
  code: string;
}

/**
 * GET /v1/admin/drivers/map (contract §11 "Drivers' live map"): every delivery man, live while on a
 * delivery, else at his last known spot (where his last delivery's tracking stopped), else neither.
 */
export interface AdminDriverPin {
  id: number;
  name: string;
  phone: string;
  live: (DriverSpot & { orders: CarriedOrder[] }) | null;
  last: DriverSpot | null;
}

/** The admins' room hears each spot kept, to move his pin. */
export interface AdminDriverSpotEvent extends DriverSpot {
  driverId: number;
  orders: CarriedOrder[];
}

export const ADMIN_MAP_EVENTS = {
  spot: 'drivers.spot',
} as const;

/** POST /v1/driver/position. */
export interface DriverPositionInput {
  lat: number;
  lng: number;
}

/** false: he has no order on the way, so the app stops sending. */
export interface DriverPositionResult {
  tracking: boolean;
}

/** Only a delivery (not a pickup) that is out for delivery is on the map. */
export const isTracked = (status: OrderStatus, mode: CartMode): boolean => status === 'out_for_delivery' && mode === 'delivery';

/** How far he is from the home in a straight line, km to one decimal; null when either is unknown. */
export function awayKm(spot: LatLng | null, home: LatLng | null): number | null {
  if (!spot || !home) return null;
  return Math.round(distanceKm(spot, home) * 10) / 10;
}

/** "حوالي … دقيقة": the distance at the average speed, rounded up, at least 1. */
export const etaMinutes = (km: number): number => Math.max(1, Math.ceil((km / TRACKING.speedKmh) * 60));

const ageMs = (at: string, now: Date) => now.getTime() - Date.parse(at);

/** Older than a minute: the map greys him and says how old the spot is. */
export const spotStale = (at: string, now: Date): boolean => ageMs(at, now) > TRACKING.staleMs;

/** "آخر تحديث من <n> دقيقة": whole minutes, at least 1. */
export const staleMinutes = (at: string, now: Date): number => Math.max(1, Math.floor(ageMs(at, now) / 60_000));

/**
 * Whether the driver app sends this fix (`now` in ms; `last` is what it sent last, `at` in ms): the
 * first at once, then every 10 seconds, or sooner after 50 m, but never within the API's 5 seconds.
 */
export function sendDue(last: (LatLng & { at: number }) | undefined, now: number, spot: LatLng): boolean {
  if (!last) return true;
  const since = now - last.at;
  if (since >= TRACKING.sendEveryMs) return true;
  return since >= TRACKING.keepEveryMs && distanceKm(last, spot) * 1000 >= TRACKING.sendEveryM;
}

/** The API keeps a new spot when none was kept in the last 5 seconds (`lastKept` in ms, or none). */
export const keepSpot = (lastKept: number | undefined, now: number): boolean => lastKept === undefined || now - lastKept >= TRACKING.keepEveryMs;

/**
 * Whether his last known spot is due to be saved: something not saved yet (`dirty`), and either no
 * spot for 2 minutes or 5 minutes since the last save (or since his first spot, `lastSave`). Times in ms.
 */
/**
 * Of two copies of his spot, the newer by `at`: a read that left before a live spot arrived and lands
 * after it never moves him back.
 */
export function newerSpot<T extends { at: string }>(a: T | null | undefined, b: T | null | undefined): T | null {
  if (!a) return b ?? null;
  if (!b) return a;
  return Date.parse(b.at) >= Date.parse(a.at) ? b : a;
}

export const saveDue = (entry: { at: number; dirty: boolean; lastSave: number }, now: number): boolean =>
  entry.dirty && (now - entry.at >= TRACKING.quietMs || now - entry.lastSave >= TRACKING.saveEveryMs);
