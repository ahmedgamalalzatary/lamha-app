import { type DriverPositionResult, type Locale, type OrderStatus, sendDue, TRACKING } from '@tawsela/shared';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { api } from '@/core/api/client';
import { session } from '@/core/auth/session';
import { translate } from '@/core/i18n';
import { currentLocale } from '@/core/i18n/locale';
import { currentTheme } from '@/core/theme-mode';
import { useDriverOrders } from './api/driver';

/** The background task that carries his spot while he has an order on the way (live tracking, §10). */
export const TRACK_TASK = 'wassal-delivery-tracking';

/** What was sent last, so a fix is sent every 10 s, or sooner after 50 m (shared `sendDue`). */
let last: { lat: number; lng: number; at: number } | undefined;
/**
 * Counts each start: a "nothing on the way" answer to a fix sent before a later start (the last
 * delivery's, arriving after the next one went out) belongs to an older trip and stops nothing.
 */
let trip = 0;

/**
 * A batch of fixes from the phone: the newest is sent when due. The API answers tracking: false once
 * nothing of his is on the way any more, and the task stops itself. A failed send is dropped; the
 * next fix tries again.
 */
export async function onTrackedLocations(locations: readonly Location.LocationObject[]): Promise<void> {
  const fix = locations.at(-1);
  if (!fix) return;
  const spot = { lat: fix.coords.latitude, lng: fix.coords.longitude };
  const now = Date.now();
  if (!sendDue(last, now, spot)) return;
  // Woken in the background with the app closed, nothing has signed in yet: the stored session is used.
  if (!session.accessToken()) {
    await session.restore().catch(() => undefined);
    if (!session.accessToken()) {
      await stopTracking().catch(() => undefined);
      return;
    }
  }
  const sentIn = trip;
  try {
    const answer = await api<DriverPositionResult>('/driver/position', { method: 'POST', body: spot });
    last = { ...spot, at: now };
    if (!answer.tracking) await stopTracking(sentIn);
  } catch {
    // Offline or the server away: the next fix tries again.
  }
}

// Defined when the app's code loads (the app's entry, index.ts, imports this file first), so a phone
// that wakes the app in the background, with no screen drawn, finds the task.
TaskManager.defineTask<{ locations?: Location.LocationObject[] }>(TRACK_TASK, async ({ data, error }) => {
  if (error) return;
  await onTrackedLocations(data?.locations ?? []);
});

/**
 * Starts sending his spot, also with the screen locked: Android's fixed notification, iPhone's blue
 * pill. Only the while-in-use permission: it must start while the app is open. False without it.
 */
export function startTracking(locale: Locale): Promise<boolean> {
  trip += 1;
  return inTurn(() => start(locale));
}

async function start(locale: Locale): Promise<boolean> {
  if (!(await Location.getForegroundPermissionsAsync()).granted) return false;
  if (await Location.hasStartedLocationUpdatesAsync(TRACK_TASK)) return true;
  last = undefined;
  await Location.startLocationUpdatesAsync(TRACK_TASK, {
    accuracy: Location.Accuracy.High,
    timeInterval: TRACKING.sendEveryMs,
    distanceInterval: 0,
    activityType: Location.ActivityType.OtherNavigation,
    pausesUpdatesAutomatically: false,
    showsBackgroundLocationIndicator: true,
    foregroundService: {
      notificationTitle: translate('driver.trackingTitle', locale),
      notificationBody: translate('driver.trackingBody', locale),
      notificationColor: currentTheme().colors.primary,
      killServiceOnDestroy: false,
    },
  });
  return true;
}

/** Stops it, when it runs; `ofTrip`: only if no start came since that trip's fix was sent. */
export function stopTracking(ofTrip?: number): Promise<void> {
  return inTurn(async () => {
    if (ofTrip !== undefined && ofTrip !== trip) return;
    if (await Location.hasStartedLocationUpdatesAsync(TRACK_TASK)) await Location.stopLocationUpdatesAsync(TRACK_TASK);
  });
}

/** Starts and stops run one after another, so a stop asked while a start waits for the permission comes after it and wins. */
let turn: Promise<unknown> = Promise.resolve();
function inTurn<T>(step: () => Promise<T>): Promise<T> {
  const run = turn.then(step);
  turn = run.catch(() => undefined);
  return run;
}

/** Tracked while one of his orders is out for delivery. */
export const onTheWay = (orders: readonly { status: OrderStatus }[]): boolean => orders.some((o) => o.status === 'out_for_delivery');

/**
 * Mounted in the driver area: starts tracking when an order of his is out for delivery ("خارج
 * للتوصيل", or opening the app with one on the way) and stops when none is left or he signs out.
 */
export function useDeliveryTracking(): void {
  const orders = useDriverOrders();
  const known = orders.data !== undefined;
  const tracked = onTheWay(orders.data ?? []);
  useEffect(() => {
    if (!known) return;
    const change = tracked ? startTracking(currentLocale()) : stopTracking();
    void change.catch(() => undefined);
  }, [known, tracked]);
  // Without the permission it could not start: back in the app (from the permission prompt or the
  // phone's settings) with an order still on the way, it tries again.
  useEffect(() => {
    if (!known || !tracked) return;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void startTracking(currentLocale()).catch(() => undefined);
    });
    return () => sub.remove();
  }, [known, tracked]);
  // Leaving the driver area (signing out) stops it.
  useEffect(() => () => void stopTracking().catch(() => undefined), []);
}
