import type { VersionPolicy } from '@tawsela/shared';
import { Download } from 'lucide-react-native';
import { useEffect } from 'react';
import { AppState, Linking, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText } from '@/components/AppText';
import { BottomSheet } from '@/components/BottomSheet';
import { Button } from '@/components/Button';
import { api } from '@/core/api/client';
import { useT } from '@/core/i18n';
import { colors, radius, spacing } from '@/core/theme';
import { checkAppVersion, dismissUpdate, useAppUpdate } from './app-update';

const readPolicy = () => api<VersionPolicy>('/app/version-policy', { auth: false });

/** Checks now and whenever the app comes back to the front; a check that cannot reach the API changes nothing. */
export function useVersionCheck(): void {
  useEffect(() => {
    const check = () => void checkAppVersion(readPolicy).catch(() => undefined);
    check();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') check();
    });
    return () => sub.remove();
  }, []);
}

const openStore = (url: string) => {
  if (url) void Linking.openURL(url).catch(() => undefined);
};

/**
 * "حدّث التطبيق" (L13): this build is below the admin's minimum, so it is the whole app until it is
 * updated; nothing closes it. A 426 locks the app before the link is known: the policy is read then.
 */
export function ForceUpdateScreen() {
  const t = useT();
  const storeUrl = useAppUpdate((s) => s.storeUrl);
  useEffect(() => {
    if (!storeUrl) void checkAppVersion(readPolicy).catch(() => undefined);
  }, [storeUrl]);
  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.body}>
        <View style={styles.tile}>
          <Download size={36} color={colors.primary} strokeWidth={1.8} />
        </View>
        <AppText accessibilityRole="header" weight="bold" size={22} style={styles.center}>
          {t('update.title')}
        </AppText>
        <AppText color={colors.ink2} style={[styles.center, styles.message]}>
          {t('update.body')}
        </AppText>
      </View>
      <Button label={t('update.now')} size="lg" disabled={!storeUrl} onPress={() => openStore(storeUrl)} />
    </SafeAreaView>
  );
}

/** "في نسخة جديدة" (L13): a newer build exists; asked once per build, "بعدين" closes it. */
export function UpdatePrompt() {
  const t = useT();
  const { offered, storeUrl } = useAppUpdate();
  return (
    <BottomSheet visible={offered && !!storeUrl} title={t('update.newTitle')} description={t('update.newBody')} onClose={() => void dismissUpdate()}>
      <View style={styles.sheet}>
        <Button label={t('update.now')} size="lg" onPress={() => openStore(storeUrl)} />
        <Button label={t('update.later')} variant="ghost" onPress={() => void dismissUpdate()} />
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper, padding: spacing.xl, justifyContent: 'space-between' },
  body: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md },
  tile: { width: 80, height: 80, borderRadius: radius.xl, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary50, marginBottom: spacing.sm },
  center: { textAlign: 'center' },
  message: { maxWidth: 300, lineHeight: 24 },
  sheet: { gap: spacing.sm, paddingBottom: spacing.md },
});
