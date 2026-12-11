import { type Locale, NEW_ORDER_SOUND, notice } from '@tawsela/shared';
import * as Notifications from 'expo-notifications';
import { Platform, Vibration } from 'react-native';

/** The phone's buzz for a new order while the app is open. */
const RING = [0, 600, 300, 600, 300, 600];
/** Orders already rung for; old ones drop off so the set stays small. */
const KEEP = 50;
const rung = new Set<string>();

/** True the first time an order is seen, by the live connection or by its push. */
function firstRing(path: string): boolean {
  if (rung.has(path)) return false;
  rung.add(path);
  if (rung.size > KEEP) rung.delete(rung.values().next().value!);
  return true;
}

/** For tests: nothing rung yet. */
export function forgetRings(): void {
  rung.clear();
}

/**
 * A store's new order heard on the live connection (app open): the phone buzzes, and a notification
 * with the new-order tone shows, as the push would with the app closed. The push that follows for the
 * same order then stays quiet (pushBehavior), and so does this when the push came first.
 */
export async function ringNewOrder(order: { id: number; code: string }, locale: Locale, sound: boolean): Promise<void> {
  const path = `/partner-order/${order.id}`;
  if (!firstRing(path)) return;
  Vibration.vibrate(RING);
  const { title, body } = notice('new_order', locale, { code: order.code });
  await Notifications.scheduleNotificationAsync({
    content: { title, body, sound: sound ? NEW_ORDER_SOUND : undefined, data: { path, ring: true, local: true } },
    // Android takes the tone and the long vibration from the channel (PushSetup).
    trigger: Platform.OS === 'android' ? { channelId: sound ? 'orders' : 'silent' } : null,
  }).catch(() => {
    // Not shown (no permission, say): the push for this order rings instead.
    rung.delete(path);
  });
}

/**
 * How a notification shows while the app is open: on top, ringing unless the account turned "صوت
 * الإشعار" off (L5 #20). A new order's push that was already rung for stays in the list only.
 */
export function pushBehavior(data: Record<string, unknown> | undefined, sound: boolean): Notifications.NotificationBehavior {
  const repeat = data?.ring === true && data.local !== true && typeof data.path === 'string' && !firstRing(data.path);
  return { shouldShowBanner: !repeat, shouldShowList: true, shouldPlaySound: sound && !repeat, shouldSetBadge: false };
}
