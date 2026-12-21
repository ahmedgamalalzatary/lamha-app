import { type Locale, notice } from '@tawsela/shared';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

/** Orders already shown; old ones drop off so the set stays small. */
const KEEP = 50;
const seen = new Set<string>();
/** The partner area is open, so the ring is its loop (useNewOrderRing), not a notification's tone. */
let ringsHere = false;

export function setRingsHere(on: boolean): void {
  ringsHere = on;
}

/** True the first time an order is seen, by the live connection or by its push. */
function firstTime(path: string): boolean {
  if (seen.has(path)) return false;
  seen.add(path);
  if (seen.size > KEEP) seen.delete(seen.values().next().value!);
  return true;
}

/** For tests: nothing shown yet, and no partner area open. */
export function forgetRings(): void {
  seen.clear();
  ringsHere = false;
}

/**
 * A store's new order heard on the live connection (app open): a notification shows, as the push would
 * with the app closed, without a tone, since the open app rings by itself (useNewOrderRing). The push
 * that follows for the same order then stays quiet (pushBehavior), and so does this when the push came first.
 */
export async function ringNewOrder(order: { id: number; code: string }, locale: Locale): Promise<void> {
  const path = `/partner-order/${order.id}`;
  if (!firstTime(path)) return;
  const { title, body } = notice('new_order', locale, { code: order.code });
  await Notifications.scheduleNotificationAsync({
    content: { title, body, sound: undefined, data: { path, ring: true, local: true } },
    trigger: Platform.OS === 'android' ? { channelId: 'silent' } : null,
  }).catch(() => {
    // Not shown (no permission, say): the push for this order shows instead.
    seen.delete(path);
  });
}

/**
 * How a notification shows while the app is open: on top, ringing unless the account turned "صوت
 * الإشعار" off (L5 #20). With the partner area open, a new order's push has no tone and shows once,
 * however often it is sent again; without it, each one rings.
 */
export function pushBehavior(data: Record<string, unknown> | undefined, sound: boolean): Notifications.NotificationBehavior {
  const ring = data?.ring === true && ringsHere;
  const repeat = ring && data.local !== true && typeof data.path === 'string' && !firstTime(data.path);
  return { shouldShowBanner: !repeat, shouldShowList: true, shouldPlaySound: sound && !ring, shouldSetBadge: false };
}

/** Takes the new-order notifications off the phone, which also stops a tone still playing. */
export async function clearRingNotifications({ keepLocal = false } = {}): Promise<void> {
  try {
    for (const { request } of await Notifications.getPresentedNotificationsAsync()) {
      const data = request.content.data;
      if (data?.ring === true && !(keepLocal && data.local === true)) await Notifications.dismissNotificationAsync(request.identifier);
    }
  } catch {
    // They go when tapped.
  }
}
