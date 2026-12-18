import { formatAmount } from '@tawsela/shared';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { ChevronLeft, Copy, Gift, Share2 } from 'lucide-react-native';
import { View } from 'react-native';
import { AppText } from '@/components/AppText';
import { DirectionalIcon } from '@/components/DirectionalIcon';
import { PressableScale } from '@/components/PressableScale';
import { useLocale, useT } from '@/core/i18n';
import { fontSizes, radius, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { inviteActions, useInvite } from '../api/invite';

/**
 * حسابي's invite card (customer/account/account-top-wallet-points-invite-50.jpg) in lamha's look (L6):
 * a pen gradient with two soft circles, "اربح <n> عن كل صديق", the friend's reward, رمزك with copy, and
 * a white مشاركة; the top opens ادعُ أصدقاءك.
 */
export function AccountInviteCard() {
  const { colors, tones } = useTheme();
  const styles = useStyles();
  const t = useT();
  const locale = useLocale();
  const invite = useInvite();
  if (!invite.data) return null;
  const { code, settings } = invite.data;
  return (
    <LinearGradient colors={tones.inviteCard} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} style={styles.card}>
      <View style={[styles.circle, styles.circleTop]} />
      <View style={[styles.circle, styles.circleBottom]} />
      <PressableScale accessibilityRole="button" accessibilityLabel={t('invite.title')} onPress={() => router.push('/invite')} scaleTo={0.98} style={styles.top}>
        <View style={styles.gift}>
          <Gift size={24} color={colors.onColor} />
        </View>
        <View style={styles.grow}>
          <AppText weight="bold" size={fontSizes.listTitle + 2} color={colors.onColor}>
            {t('home.inviteTitle', { amount: formatAmount(settings.reward, locale) })}
          </AppText>
          <AppText size={13} color={colors.onColor}>
            {t('home.inviteText', { amount: formatAmount(settings.friendReward, locale) })}
          </AppText>
        </View>
        <DirectionalIcon icon={ChevronLeft} size={22} color={colors.onColor} />
      </PressableScale>
      <View style={styles.bottom}>
        <PressableScale accessibilityRole="button" accessibilityLabel={t('invite.copy')} onPress={() => void inviteActions.copy(t, code)} style={styles.codeBox}>
          <AppText size={13} color={colors.onColor}>
            {t('invite.yourCode')}
          </AppText>
          <AppText weight="bold" size={fontSizes.listTitle + 2} color={colors.onColor} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={styles.code}>
            {code}
          </AppText>
          <Copy size={18} color={colors.onColor} />
        </PressableScale>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={t('invite.share')}
          onPress={() => void inviteActions.share(t, code, settings.friendReward, locale)}
          style={styles.share}
        >
          <Share2 size={18} color={colors.primaryIcon} />
          <AppText weight="bold" color={colors.primaryText}>
            {t('invite.share')}
          </AppText>
        </PressableScale>
      </View>
    </LinearGradient>
  );
}

const useStyles = createStyles(({ colors, shadows }) => ({
  grow: { flex: 1 },
  card: { borderRadius: 22, padding: spacing.lg, gap: spacing.lg, marginTop: spacing.md, overflow: 'hidden', ...shadows.lift },
  circle: { position: 'absolute', borderRadius: 999, backgroundColor: colors.glass, opacity: 0.4 },
  circleTop: { width: 144, height: 144, top: -40, start: -40 },
  circleBottom: { width: 128, height: 128, bottom: -48, end: 64 },
  top: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  gift: { width: 52, height: 52, borderRadius: radius.lg, backgroundColor: colors.glass, alignItems: 'center', justifyContent: 'center' },
  bottom: { flexDirection: 'row', gap: spacing.md },
  codeBox: { flex: 1.4, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.glass, backgroundColor: colors.glass, paddingHorizontal: spacing.md, minHeight: 52 },
  code: { flex: 1, textAlign: 'center', letterSpacing: 2 },
  share: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, borderRadius: radius.lg, backgroundColor: colors.sheet, minHeight: 52 },
}));
