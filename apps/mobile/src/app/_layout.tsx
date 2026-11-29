import {
  NotoSansArabic_400Regular,
  NotoSansArabic_500Medium,
  NotoSansArabic_600SemiBold,
  NotoSansArabic_700Bold,
  useFonts,
} from '@expo-google-fonts/noto-sans-arabic';
import { QueryClientProvider } from '@tanstack/react-query';
import { LocaleProvider, Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Platform, StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { OfflineScreen } from '@/components/OfflineScreen';
import { toast, ToastHost } from '@/components/Toast';
import { PushSetup } from '@/features/notifications/components/PushSetup';
import { session, useSession } from '@/core/auth/session';
import { isRTL, translate, useLocale } from '@/core/i18n';
import { localePreference, useLocalePersisted } from '@/core/i18n/locale';
import { queryClient } from '@/core/query';
import { colors } from '@/core/theme';
import { useAppUpdate } from '@/core/version/app-update';
import { ForceUpdateScreen, UpdatePrompt, useVersionCheck } from '@/core/version/VersionGate';

// Keep the orange splash until the font is ready and the stored session has been read.
void SplashScreen.preventAutoHideAsync();

async function restoreSessionAndLocale() {
  await session.restore();
  const generation = session.generation();
  await localePreference.restore(useSession.getState().user?.locale, () => generation === session.generation());
}

export default function RootLayout() {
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

  useEffect(() => {
    void restoreSessionAndLocale().then(() => setRestored(true));
  }, []);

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
    <GestureHandlerRootView style={[StyleSheet.absoluteFill, { direction: rtl ? 'rtl' : 'ltr' }]}>
      <SafeAreaProvider>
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
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
