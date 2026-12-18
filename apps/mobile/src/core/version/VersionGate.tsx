import type { VersionPolicy } from '@tawsela/shared';
import { Download } from 'lucide-react-native';
import { useEffect } from 'react';
import { AppState, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText } from '@/components/AppText';
import { BottomSheet } from '@/components/BottomSheet';
import { Button } from '@/components/Button';
import { api } from '@/core/api/client';
import { useT } from '@/core/i18n';
import { radius, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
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

/**
 * "حدّث التطبيق" (L13): this build is below the lowest working one, so it is the whole app until it is
 * updated; nothing closes it. It sends nobody anywhere [Owner, 2026-11-29]: the user updates from the
 * store they installed from.
 */
export function ForceUpdateScreen() {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.tile}>
        <Download size={36} color={colors.primaryIcon} strokeWidth={1.8} />
      </View>
      <AppText accessibilityRole="header" weight="bold" size={22} style={styles.center}>
        {t('update.title')}
      </AppText>
      <AppText color={colors.ink2} style={[styles.center, styles.message]}>
        {t('update.body')}
      </AppText>
    </SafeAreaView>
  );
}

/** "في نسخة جديدة" (L13): a newer build exists; told once per build, "تمام" closes it. */
export function UpdatePrompt() {
  const styles = useStyles();
  const t = useT();
  const offered = useAppUpdate((s) => s.offered);
  return (
    <BottomSheet visible={offered} title={t('update.newTitle')} description={t('update.newBody')} onClose={() => void dismissUpdate()}>
      <View style={styles.sheet}>
        <Button label={t('update.ok')} size="lg" onPress={() => void dismissUpdate()} />
      </View>
    </BottomSheet>
  );
}

const useStyles = createStyles(({ colors }) => ({
  screen: { flex: 1, backgroundColor: colors.paper, padding: spacing.xl, alignItems: 'center', justifyContent: 'center', gap: spacing.md },
  tile: { width: 80, height: 80, borderRadius: radius.xl, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary50, marginBottom: spacing.sm },
  center: { textAlign: 'center' },
  message: { maxWidth: 300, lineHeight: 24 },
  sheet: { paddingBottom: spacing.md },
}));
