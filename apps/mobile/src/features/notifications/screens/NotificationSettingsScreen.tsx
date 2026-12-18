import { type ReactNode, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText } from '@/components/AppText';
import { Switch } from '@/components/Switch';
import { toast } from '@/components/Toast';
import { TopBar } from '@/components/TopBar';
import { errorMessage } from '@/core/api/error-message';
import { session, useSession } from '@/core/auth/session';
import { useT } from '@/core/i18n';
import { spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { meApi } from '@/features/account/api/me';

/**
 * إعدادات الإشعارات (contract §8.14) in lamha's look (L5, c16's الإشعارات card): a white card with
 * "تفعيل الإشعار" (off: no push reaches the phone; الإشعارات still fills) and [Demo, L5 #20] "صوت
 * الإشعار" (off: pushes arrive silent). The SMS switch is left out: Tawsela sends no SMS.
 */
export function NotificationSettingsScreen() {
  const styles = useStyles();
  const t = useT();
  const enabled = useSession((s) => s.user?.notificationsEnabled ?? true);
  const sound = useSession((s) => s.user?.notificationSound ?? true);
  const offers = useSession((s) => s.user?.offersEnabled ?? false);
  // Only customers get marketing pushes (S8 c).
  const customer = useSession((s) => s.user?.role === 'customer');
  const [busy, setBusy] = useState(false);

  async function change(patch: { notificationsEnabled?: boolean; notificationSound?: boolean; offersEnabled?: boolean }) {
    const generation = session.generation();
    setBusy(true);
    try {
      const updated = await meApi.update(patch);
      if (generation === session.generation()) session.setUser(updated);
    } catch (e) {
      toast.show(errorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView edges={['top']} style={styles.screen}>
      <TopBar title={t('notifications.settingsTitle')} />
      <View style={styles.card}>
        <AppText weight="semibold" size={16}>
          {t('notifications.title')}
        </AppText>
        <Row label={t('notifications.enable')} hint={t('notifications.enableHint')}>
          <Switch label={t('notifications.enable')} value={enabled} disabled={busy} onChange={(on) => void change({ notificationsEnabled: on })} />
        </Row>
        <Row label={t('notifications.sound')} hint={t('notifications.soundHint')} last={!customer}>
          <Switch label={t('notifications.sound')} value={sound} disabled={busy || !enabled} onChange={(on) => void change({ notificationSound: on })} />
        </Row>
        {/* S8 c (Apple 4.5.4): marketing pushes only with the customer's own yes, off until then. */}
        {customer ? (
          <Row label={t('notifications.offers')} hint={t('notifications.offersHint')} last>
            <Switch label={t('notifications.offers')} value={offers} disabled={busy} onChange={(on) => void change({ offersEnabled: on })} />
          </Row>
        ) : null}
      </View>
    </SafeAreaView>
  );
}

function Row({ label, hint, last, children }: { label: string; hint: string; last?: boolean; children: ReactNode }) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <View style={[styles.row, !last && styles.rule]}>
      <View style={styles.grow}>
        <AppText size={15}>{label}</AppText>
        <AppText size={12.5} color={colors.ink3}>
          {hint}
        </AppText>
      </View>
      {children}
    </View>
  );
}

const useStyles = createStyles(({ colors, shadows }) => ({
  screen: { flex: 1, backgroundColor: colors.paper },
  card: { marginHorizontal: spacing.lg, padding: spacing.lg, paddingBottom: spacing.sm, borderRadius: 18, backgroundColor: colors.sheet, ...shadows.sheet },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md },
  rule: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  grow: { flex: 1, gap: 2 },
}));
