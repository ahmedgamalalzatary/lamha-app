import AsyncStorage from '@react-native-async-storage/async-storage';
import { reloadAppAsync } from 'expo';
import { session } from '../auth/session';
import { CRASH_QUEUE_KEY } from './crash-report';

/** How long "reset the app" waits for the server to forget this phone before going on without it. */
const SIGN_OUT_WAIT_MS = 3_000;

/**
 * "reset the app" (owner 2026-11-30): what clearing the app's data in Android's settings does, from
 * inside the app. Signs out (the server forgets this phone's sign-in and push token, if it answers in
 * time), deletes everything the app saved except the crash reports still to send, and starts the app
 * again. Throws when the app could not be started again; the caller says so.
 */
export async function resetApp(): Promise<void> {
  await Promise.race([session.signOut().catch(() => undefined), new Promise((r) => setTimeout(r, SIGN_OUT_WAIT_MS))]);
  await session.signOutLocally();
  // A failure here stops the reset (the screen says so), rather than starting again with the old data.
  const keys = await AsyncStorage.getAllKeys();
  await AsyncStorage.multiRemove(keys.filter((k) => k !== CRASH_QUEUE_KEY));
  await reloadAppAsync('Reset after a crash');
}
