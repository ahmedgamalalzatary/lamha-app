import { useQueryClient } from '@tanstack/react-query';
import { NEW_ORDER_RING, type PushChannel } from '@tawsela/shared';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { AndroidAudioContentType, AndroidAudioUsage, AndroidImportance, AndroidNotificationVisibility } from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { session, useSession } from '@/core/auth/session';
import { rememberPushToken, trackRegistration } from '@/core/push/device-token';
import { pushBehavior } from '@/features/partner/ring';
import { notificationsApi, notificationsKey } from '../api/notifications';

// A push that arrives while the app is open still shows on top; it rings unless the account turned
// "صوت الإشعار" off (L5 #20), or it is a store's new order, which the open partner area rings for.
Notifications.setNotificationHandler({
  handleNotification: async (n) => pushBehavior(n.request.content.data, useSession.getState().user?.notificationSound ?? true),
});

/**
 * A store's new order with the app closed: the 28-second tone, which the API sends again until the order
 * is answered, and a buzz as long, on the lock screen too. An alarm's sound, so a silent phone rings.
 */
const NEW_ORDER_VIBRATION = [0, ...Array.from({ length: 18 }, () => [800, 700]).flat()];

/** The channels this phone makes, which it tells the API: a store's also rings for new orders. */
async function makeChannels(store: boolean): Promise<PushChannel[]> {
  const channels: PushChannel[] = store ? ['default', 'silent', 'ringing'] : ['default', 'silent'];
  if (Platform.OS !== 'android') return channels;
  await Notifications.setNotificationChannelAsync('default', { name: 'default', importance: AndroidImportance.HIGH });
  // The API sends here when "صوت الإشعار" is off (L5 #20): Android takes the sound from the channel.
  await Notifications.setNotificationChannelAsync('silent', { name: 'silent', importance: AndroidImportance.HIGH, sound: null, enableVibrate: false });
  if (store) {
    // Builds before 2026-12-21 rang here, with the short tone. A channel's sound cannot be changed.
    await Notifications.deleteNotificationChannelAsync('orders').catch(() => undefined);
    await Notifications.setNotificationChannelAsync('ringing', {
      name: 'طلبات جديدة',
      importance: AndroidImportance.MAX,
      sound: NEW_ORDER_RING,
      audioAttributes: { usage: AndroidAudioUsage.ALARM, contentType: AndroidAudioContentType.SONIFICATION },
      enableVibrate: true,
      vibrationPattern: NEW_ORDER_VIBRATION,
      lockscreenVisibility: AndroidNotificationVisibility.PUBLIC,
    });
  }
  return channels;
}

/** The channels first: Android 13 asks for the permission only once the app has one. */
async function phoneToken(store: boolean): Promise<{ token: string; channels: PushChannel[] } | null> {
  const channels = await makeChannels(store);
  let permission = await Notifications.getPermissionsAsync();
  if (!permission.granted && permission.canAskAgain) permission = await Notifications.requestPermissionsAsync();
  if (!permission.granted) return null;
  const projectId: string | undefined = Constants.expoConfig?.extra?.eas?.projectId;
  const { data } = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
  return { token: data, channels };
}

function open(path: unknown) {
  if (typeof path === 'string' && path.startsWith('/')) router.push(path as never);
}

/**
 * Push for every signed-in account (contract §8.14, §9, §10): asks once for permission, sends the
 * phone's Expo token to the API, and opens what a tapped push points at. A push also refreshes
 * الإشعارات. Without a token (permission refused, no Expo project yet [Open]) the app works as before.
 */
export function PushSetup() {
  const queries = useQueryClient();
  const userId = useSession((s) => s.user?.id);
  const role = useSession((s) => s.user?.role);

  useEffect(() => {
    if (userId === undefined) return;
    const generation = session.generation();
    // Tracked, so signing out waits for it; the token is kept on the phone for that sign-out.
    void trackRegistration(
      phoneToken(role === 'partner').then(async (phone) => {
        if (!phone || session.generation() !== generation) return;
        // The channels it made, so the API sends "silent" or "ringing" only to a phone that has it.
        await notificationsApi.register(phone.token, phone.channels);
        await rememberPushToken(phone.token);
      }),
    ).catch(() => undefined);
  }, [userId, role]);

  useEffect(() => {
    const tapped = Notifications.addNotificationResponseReceivedListener((r) => {
      void queries.invalidateQueries({ queryKey: notificationsKey });
      open(r.notification.request.content.data?.path);
    });
    // The push that opened the app from closed.
    void Notifications.getLastNotificationResponseAsync()
      .then((r) => r && open(r.notification.request.content.data?.path))
      .catch(() => undefined);
    return () => tapped.remove();
  }, [queries]);

  return null;
}
