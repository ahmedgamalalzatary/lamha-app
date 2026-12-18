import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { ChevronDown, Heart, MapPin } from 'lucide-react-native';
import { useMemo } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText } from '@/components/AppText';
import { PressableScale } from '@/components/PressableScale';
import { useSession } from '@/core/auth/session';
import { useDeliverTo } from '@/features/addresses/hooks/useDeliverTo';
import { useT } from '@/core/i18n';
import { sizes, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { RotatingSearch } from './RotatingSearch';

/**
 * The home header (contract §8.2, lamha's): pen fading lighter downwards; "التوصيل إلى <address>", which
 * opens the saved addresses (§8.9), the heart for المفضلة, "صباح الفل يا <first name> 👋" (owner, 2026-12-04;
 * no name for a guest) over "نفسك في إيه النهارده؟", and the search box.
 */
export function HomeHeader() {
  const { colors, tones } = useTheme();
  const styles = useStyles();
  const t = useT();
  const deliverTo = useDeliverTo();
  const insets = useSafeAreaInsets();
  const firstName = useSession((s) => s.user?.firstName.trim() ?? '');
  const words = useMemo(() => t('home.searchWords').split('|'), [t]);
  return (
    <LinearGradient
      colors={tones.homeHeader}
      start={{ x: 0, y: 0 }}
      end={{ x: 0, y: 1 }}
      style={[styles.wrap, { paddingTop: insets.top + spacing.md }]}
    >
      <View style={styles.top}>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={`${t('home.deliverTo')} ${deliverTo.label}`}
          onPress={deliverTo.press}
          scaleTo={0.98}
          style={styles.addressRow}
        >
          <View style={styles.pin}>
            <MapPin size={20} color={colors.onColor} />
          </View>
          <AppText color={colors.onColor} size={14.5}>
            {t('home.deliverTo')}
          </AppText>
          <AppText weight="bold" color={colors.onColor} size={14.5} numberOfLines={1} style={styles.address}>
            {deliverTo.label}
          </AppText>
          <ChevronDown size={16} color={colors.onColor} />
        </PressableScale>
        <PressableScale accessibilityRole="button" accessibilityLabel={t('favorites.title')} onPress={() => router.push('/favorites')} scaleTo={0.9} hitSlop={6} style={styles.heart}>
          <Heart size={22} color={colors.onColor} />
        </PressableScale>
      </View>
      <View style={styles.hello}>
        <AppText weight="bold" color={colors.onColor} size={26} numberOfLines={1}>
          {firstName ? t('home.helloName', { name: firstName }) : t('home.hello')}
        </AppText>
        <AppText color={colors.onColor} size={15} style={styles.helloText}>
          {t('home.helloText')}
        </AppText>
      </View>
      <RotatingSearch words={words} onPress={() => router.push('/search')} />
      {deliverTo.sheet}
    </LinearGradient>
  );
}

const useStyles = createStyles(({ colors }) => ({
  wrap: { paddingHorizontal: spacing.lg, paddingBottom: spacing.lg, gap: spacing.md },
  top: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  addressRow: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  heart: { width: sizes.icon, height: sizes.icon, borderRadius: sizes.icon / 2, alignItems: 'center', justifyContent: 'center' },
  pin: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.glass,
    alignItems: 'center',
    justifyContent: 'center',
  },
  address: { flexShrink: 1 },
  hello: { gap: 2 },
  helloText: { opacity: 0.85 },
}));
