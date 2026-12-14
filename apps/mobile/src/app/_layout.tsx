import {
  NotoSansArabic_400Regular,
  NotoSansArabic_500Medium,
  NotoSansArabic_600SemiBold,
  NotoSansArabic_700Bold,
  useFonts,
} from '@expo-google-fonts/noto-sans-arabic';
import { QueryClientProvider } from '@tanstack/react-query';
import { LocaleProvider, Stack, usePathname } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Platform, StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { OfflineScreen } from '@/components/OfflineScreen';
import { toast, ToastHost } from '@/components/Toast';
import { PushSetup } from '@/features/notifications/components/PushSetup';
import { AppOpens } from '@/features/activity/AppOpens';
import { session, useSession } from '@/core/auth/session';
import { CrashBoundary } from '@/core/crash/CrashBoundary';
import { flushCrashReports, installCrashHandler, setCrashScreen } from '@/core/crash/crash-report';
import { isRTL, translate, useLocale } from '@/core/i18n';
import { localePreference, useLocalePersisted } from '@/core/i18n/locale';
import { queryClient } from '@/core/query';
import { colors } from '@/core/theme';
import { useAppUpdate } from '@/core/version/app-update';
import { ForceUpdateScreen, UpdatePrompt, useVersionCheck } from '@/core/version/VersionGate';
// Defines live tracking's background task as the app loads (§10), so a phone that wakes the app in the background finds it.
import '@/features/driver/tracking';

// Keep the orange splash until the font is ready and the stored session has been read.
void SplashScreen.preventAutoHideAsync();
// A fatal error outside drawing shows the reset screen instead of closing the app.
installCrashHandler();

async function restoreSessionAndLocale() {
  await session.restore();
  const generation = session.generation();
  await localePreference.restore(useSession.getState().user?.locale, () => generation === session.generation());
}

/** Outermost, so a failure anywhere in the app, before the first screen too, lands on the reset screen. */
export default function RootLayout() {
  const rtl = isRTL(useLocale());
  return (
    <GestureHandlerRootView style={[StyleSheet.absoluteFill, { direction: rtl ? 'rtl' : 'ltr' }]}>
      <SafeAreaProvider>
        <CrashBoundary>
          <App />
        </CrashBoundary>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function App() {
  const [fontsLoaded, fontError] = useFonts({
    NotoSansArabic_400Regular,
    NotoSansArabic_500Medium,
    NotoSansArabic_600SemiBold,
    NotoSansArabic_700Bold,
  });
  const status = useSession((s) => s.status);
  // L13: below the admin's minimum the update screen replaces everything, the offline screen too.
  const blocked = useAppUpdate((s) => s.blocked);
  useVersionCheck();
  const locale = useLocale();
  const persisted = useLocalePersisted();
  const rtl = isRTL(locale);
  const [restored, setRestored] = useState(false);
  const ready = (fontsLoaded || fontError !== null) && restored;

  const pathname = usePathname();

  useEffect(() => {
    void restoreSessionAndLocale().then(() => {
      setRestored(true);
      // Reports a crash saved but not sent (offline, or the app closed first), now with the sign-in.
      void flushCrashReports();
    });
  }, []);

  useEffect(() => {
    setCrashScreen(pathname);
  }, [pathname]);

  useEffect(() => {
    if (!restored) return;
    if (!persisted) toast.show(translate('account.languageStorageFailed', locale), 'error');
    // The phone stays left-to-right natively (app.config.ts); the root's `direction` below lays the
    // app out, so a language switch applies at once with no restart.
    if (Platform.OS === 'web') {
      document.documentElement.dir = rtl ? 'rtl' : 'ltr';
      document.documentElement.lang = locale;
    }
  }, [locale, persisted, restored, rtl]);

  useEffect(() => {
    if (ready) void SplashScreen.hideAsync();
  }, [ready]);

  if (!ready) return null;

  return (
    <QueryClientProvider client={queryClient}>
      <StatusBar style="dark" />
      <LocaleProvider direction={rtl ? 'rtl' : 'ltr'}>
        {blocked ? (
          <ForceUpdateScreen />
        ) : status === 'offline' ? (
          <OfflineScreen onRetry={restoreSessionAndLocale} />
        ) : (
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }} />
        )}
        {blocked ? null : <UpdatePrompt />}
      </LocaleProvider>
      <ToastHost />
      <PushSetup />
      <AppOpens />
    </QueryClientProvider>
  );
}
