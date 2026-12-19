import { formatAmount, formatMoney, type MyPoints, type PointsEntry, pointsToGo, type WalletKind } from '@tawsela/shared';
import { ArrowDownLeft, ArrowUpRight, ShoppingBag, Sparkles } from 'lucide-react-native';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PullToRefresh } from '@/components/PullToRefresh';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { Receipt, ReceiptRow } from '@/components/Receipt';
import { Segmented } from '@/components/Segmented';
import { Skeleton } from '@/components/Skeleton';
import { TopBar } from '@/components/TopBar';
import { errorMessage } from '@/core/api/error-message';
import { useLocale, useT } from '@/core/i18n';
import { radius, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { orderDate } from '@/features/partner/components/parts';
import { usePoints } from '../api/points';

/**
 * نقاطي (contract §8.16) in lamha's look (L6, c15): the ink card with رصيد النقاط, the balance, the
 * marker bar to the minimum and "باقي <n> نقطة للاستبدال", قيمة نقاطك and الحد الأدنى للاستبدال; then
 * "إزاي تجمع نقط" on a receipt (from the admin's settings); then Tawsilty's tabs المكتسبة / المنفقة with
 * the rows on one white card. No tiers: Tawsela has none.
 */
export function PointsScreen() {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const points = usePoints();
  const [tab, setTab] = useState<WalletKind>('add');
  const entries = points.data?.entries.filter((e) => e.kind === tab) ?? [];

  return (
    <SafeAreaView edges={['top']} style={styles.screen}>
      <TopBar title={t('points.title')} />
      <ScrollView contentContainerStyle={styles.content} refreshControl={<PullToRefresh refreshing={points.isRefetching} onRefresh={() => void points.refetch()} />}>
        {points.data ? <Card data={points.data} /> : <Skeleton style={styles.cardSkeleton} />}
        {points.data ? <HowToEarn data={points.data} /> : null}

        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: 'add', label: t('points.earned') },
            { value: 'deduct', label: t('points.spent') },
          ]}
        />

        {points.isPending ? (
          [0, 1, 2].map((i) => <Skeleton key={i} style={styles.skeleton} />)
        ) : points.isError ? (
          <>
            <AppText color={colors.dangerText}>{errorMessage(points.error)}</AppText>
            <Button label={t('common.retry')} variant="secondary" onPress={() => void points.refetch()} />
          </>
        ) : entries.length === 0 ? (
          <EmptyState
            icon={ShoppingBag}
            title={t(tab === 'add' ? 'points.noEarned' : 'points.noSpent')}
            message={t(tab === 'add' ? 'points.noEarnedBody' : 'points.noSpentBody')}
          />
        ) : (
          <View style={styles.list}>
            {entries.map((e, i) => (
              <Row key={e.id} entry={e} first={i === 0} />
            ))}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function Card({ data }: { data: MyPoints }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const locale = useLocale();
  const toGo = pointsToGo(data.balance, data.minimum);
  const filled = data.minimum > 0 ? Math.min(1, data.balance / data.minimum) : 1;
  return (
    <View style={styles.card}>
      <View style={styles.cardTop}>
        <Sparkles size={20} color={colors.marker} />
        <AppText weight="medium" size={14} color={colors.onColor}>
          {t('points.balance')}
        </AppText>
      </View>
      <View accessible accessibilityLabel={t('points.count', { count: data.balance })} style={styles.balance}>
        <AppText weight="bold" size={40} color={colors.onColor}>
          {data.balance}
        </AppText>
        <AppText size={15} color={colors.onColor}>
          {t('points.unit')}
        </AppText>
      </View>
      <View accessible accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: data.minimum, now: Math.min(data.balance, data.minimum) }} style={styles.track}>
        <View style={[styles.fill, { width: `${filled * 100}%` }]} />
      </View>
      <AppText size={13} color={colors.onColor}>
        {toGo > 0 ? t('points.toGo', { count: toGo }) : t('points.ready')}
      </AppText>
      <View style={styles.inner}>
        <View style={styles.half}>
          <AppText size={12.5} color={colors.onInkSoft}>
            {t('points.worth')}
          </AppText>
          <AppText weight="bold" size={17} color={colors.onColor}>
            {formatMoney(data.worth, locale)}
          </AppText>
        </View>
        <View style={styles.divider} />
        <View style={styles.half}>
          <AppText size={12.5} color={colors.onInkSoft}>
            {t('points.minimum')}
          </AppText>
          <AppText weight="bold" size={17} color={colors.onColor}>
            {t('points.count', { count: data.minimum })}
          </AppText>
        </View>
      </View>
    </View>
  );
}

/** lamha's "إزاي تجمع نقط", from the admin's settings: one point per earnEvery ج.م, and what a point pays. */
function HowToEarn({ data }: { data: MyPoints }) {
  const t = useT();
  const locale = useLocale();
  return (
    <Receipt>
      <AppText weight="semibold" size={16}>
        {t('points.howTitle')}
      </AppText>
      <ReceiptRow label={t('points.howOrder', { amount: formatAmount(data.earnEvery, locale) })} value={t('points.howOne')} tone="success" bold />
      <ReceiptRow label={t('points.howValue')} value={formatMoney(data.pointValue, locale)} />
    </Receipt>
  );
}

/** The reason, the day, and the points: green "+" earned, "−" spent. */
function Row({ entry: e, first }: { entry: PointsEntry; first: boolean }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const add = e.kind === 'add';
  const code = e.orderCode;
  const title =
    e.reason === 'order' && code
      ? t(add ? 'points.earnedOrder' : 'points.spentOrder', { code })
      : e.reason === 'refund' && code
        ? t('points.refund', { code })
        : e.reason === 'game'
          ? t('game.walletLine')
          : e.note;
  const amount = `${add ? '+' : '-'}${t('points.count', { count: e.points })}`;
  const Icon = add ? ArrowDownLeft : ArrowUpRight;
  return (
    <View accessible accessibilityLabel={`${title}${t('common.comma')}${amount}`} style={[styles.row, !first && styles.rule]}>
      <View style={[styles.rowIcon, { backgroundColor: add ? colors.success50 : colors.paper }]}>
        <Icon size={18} color={add ? colors.successText : colors.ink2} />
      </View>
      <View style={styles.grow}>
        <AppText size={15}>{title}</AppText>
        <AppText size={12.5} color={colors.ink3}>
          {orderDate(e.createdAt)}
        </AppText>
      </View>
      <AppText weight="bold" size={15} color={add ? colors.successText : colors.ink}>
        {amount}
      </AppText>
    </View>
  );
}

const useStyles = createStyles(({ colors, shadows }) => ({
  screen: { flex: 1, backgroundColor: colors.paper },
  content: { padding: spacing.lg, gap: spacing.lg, paddingBottom: spacing.xxl },
  grow: { flex: 1 },
  cardSkeleton: { height: 260, borderRadius: 22 },
  card: { borderRadius: 22, backgroundColor: colors.inkFill, padding: spacing.xl, gap: spacing.md, ...shadows.lift },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  balance: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm },
  track: { height: 8, borderRadius: 4, backgroundColor: colors.onInkLine, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4, backgroundColor: colors.marker },
  inner: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.ink2, paddingTop: spacing.md },
  half: { flex: 1, alignItems: 'center', gap: 2 },
  divider: { width: StyleSheet.hairlineWidth, backgroundColor: colors.onInkLine },
  skeleton: { height: 64, borderRadius: radius.lg },
  list: { borderRadius: 18, overflow: 'hidden', backgroundColor: colors.sheet, ...shadows.sheet },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: 14 },
  rule: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  rowIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
}));
