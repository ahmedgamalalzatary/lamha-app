import { type DriverPointsEntry, formatMoney } from '@tawsela/shared';
import { Banknote, Gauge, Star } from 'lucide-react-native';
import { FlatList, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PullToRefresh } from '@/components/PullToRefresh';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Skeleton } from '@/components/Skeleton';
import { TopBar } from '@/components/TopBar';
import { errorMessage } from '@/core/api/error-message';
import { useLocale, useT } from '@/core/i18n';
import { fontSizes, radius, sizes, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { useAgo } from '@/features/partner/components/parts';
import { useDriverPoints } from '../api/driver';

/**
 * The delivery man's نقاطي (the tile on حسابي) [Open: the screen behind it is not captured]: speed
 * points (§10) not yet paid out and their value, the admin's levels, and his points and payouts.
 * Owner's answer (2026-11-26): the admin pays the balance in cash, which starts it again.
 */
export function DriverPointsScreen() {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const locale = useLocale();
  const points = useDriverPoints();
  return (
    <SafeAreaView edges={['top']} style={styles.screen}>
      <TopBar title={t('points.title')} />
      {points.isPending ? (
        <View style={styles.list}>
          <Skeleton style={styles.cardSkeleton} />
        </View>
      ) : points.isError ? (
        <View style={styles.list}>
          <AppText color={colors.dangerText}>{errorMessage(points.error)}</AppText>
          <Button label={t('common.retry')} variant="secondary" onPress={() => void points.refetch()} />
        </View>
      ) : (
        <FlatList
          data={points.data.entries}
          keyExtractor={(e, i) => `${e.kind}-${e.order?.id ?? i}-${e.createdAt}`}
          contentContainerStyle={styles.list}
          refreshControl={<PullToRefresh refreshing={points.isRefetching} onRefresh={() => void points.refetch()} />}
          ListHeaderComponent={
            <View style={styles.top}>
              <View style={styles.card}>
                <View style={styles.cardTop}>
                  <View style={styles.starCircle}>
                    <Star size={20} color={colors.onColor} fill={colors.onColor} />
                  </View>
                  <AppText weight="semibold" size={fontSizes.listTitle + 1} color={colors.onColor}>
                    {t('driver.speedBalance')}
                  </AppText>
                </View>
                <AppText accessibilityLabel={t('points.count', { count: points.data.balance })} weight="bold" size={44} color={colors.onColor}>
                  {points.data.balance}
                </AppText>
                <AppText color={colors.onColor}>{t('driver.speedWorth', { amount: formatMoney(points.data.value, locale) })}</AppText>
                <AppText size={fontSizes.caption} color={colors.onColor}>
                  {t('driver.speedPaidInCash')}
                </AppText>
              </View>
              {points.data.levels.length ? (
                <View style={styles.levels}>
                  <AppText accessibilityRole="header" weight="bold">
                    {t('driver.speedLevels')}
                  </AppText>
                  {[...points.data.levels]
                    .sort((a, b) => a.maxMinutesPerKm - b.maxMinutesPerKm)
                    .map((l) => (
                      <View key={l.maxMinutesPerKm} accessible style={styles.level}>
                        <Gauge size={18} color={colors.primaryIcon} />
                        <AppText style={styles.grow}>{t('driver.speedLevel', { minutes: String(l.maxMinutesPerKm) })}</AppText>
                        <AppText weight="semibold">{t('points.count', { count: l.points })}</AppText>
                      </View>
                    ))}
                </View>
              ) : null}
            </View>
          }
          ListEmptyComponent={<AppText color={colors.ink2}>{t('driver.noSpeedPoints')}</AppText>}
          renderItem={({ item }) => <Row entry={item} />}
        />
      )}
    </SafeAreaView>
  );
}

function Row({ entry: e }: { entry: DriverPointsEntry }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const locale = useLocale();
  const ago = useAgo();
  const earned = e.kind === 'order';
  const title = earned && e.order ? t('driver.speedOrder', { code: e.order.code }) : t('driver.speedPayout', { amount: formatMoney(e.value ?? 0, locale) });
  const amount = `${earned ? '+' : '-'}${t('points.count', { count: e.points })}`;
  return (
    <View accessible accessibilityLabel={`${title}${t('common.comma')}${amount}`} style={styles.row}>
      <View style={[styles.rowIcon, { backgroundColor: earned ? colors.success50 : colors.primary50 }]}>
        {earned ? <Gauge size={20} color={colors.successText} /> : <Banknote size={20} color={colors.primaryIcon} />}
      </View>
      <View style={styles.grow}>
        <AppText weight="semibold">{title}</AppText>
        <AppText size={fontSizes.caption} color={colors.ink2}>
          {e.minutesPerKm !== null ? `${t('driver.speedOf', { minutes: String(e.minutesPerKm) })} · ${ago(e.createdAt)}` : ago(e.createdAt)}
        </AppText>
      </View>
      <AppText weight="bold" color={earned ? colors.successText : colors.primaryText}>
        {amount}
      </AppText>
    </View>
  );
}

const useStyles = createStyles(({ colors, shadows }) => ({
  screen: { flex: 1, backgroundColor: colors.paper },
  grow: { flex: 1 },
  list: { padding: spacing.lg, gap: spacing.md },
  top: { gap: spacing.lg, marginBottom: spacing.xs },
  cardSkeleton: { height: 220, borderRadius: radius.xl },
  card: { borderRadius: radius.xl, backgroundColor: colors.primary, padding: spacing.xl, gap: spacing.sm },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  starCircle: { width: sizes.iconLg, height: sizes.iconLg, borderRadius: sizes.iconLg / 2, backgroundColor: colors.glass, alignItems: 'center', justifyContent: 'center' },
  levels: { backgroundColor: colors.sheet, borderRadius: radius.lg + 2, padding: spacing.lg, gap: spacing.md, ...shadows.sheet },
  level: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, borderRadius: radius.lg + 2, backgroundColor: colors.sheet, padding: spacing.md, ...shadows.sheet },
  rowIcon: { width: sizes.icon, height: sizes.icon, borderRadius: sizes.icon / 2, alignItems: 'center', justifyContent: 'center' },
}));
