import { type DriverSettlement, formatMoney, type OwnRecord, type SettlementBalance } from '@tawsela/shared';
import { Award, TriangleAlert } from 'lucide-react-native';
import { FlatList, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PullToRefresh } from '@/components/PullToRefresh';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Marked } from '@/components/Marked';
import { Perforation, Receipt, ReceiptRow } from '@/components/Receipt';
import { Skeleton } from '@/components/Skeleton';
import { TopBar } from '@/components/TopBar';
import { errorMessage } from '@/core/api/error-message';
import { useLocale, useT } from '@/core/i18n';
import { fontSizes, radius, sizes, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { useAgo } from '@/features/partner/components/parts';
import { useDriverMoney } from '../api/driver';

/**
 * فواتيري (the tile on حسابي, driver/driver-account-invoices-points-shifts-history.jpg) [Open: the
 * screen behind it is not captured]. D6: التصفير on top, what the app owes him against the app money
 * he holds since the last settlement and who pays whom; then المكافآت والمخالفات, each with its
 * regulation, amount, reason, date and order (§10, D5); then his past settlements.
 */
export function DriverMoneyScreen() {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const money = useDriverMoney();
  return (
    <SafeAreaView edges={['top']} style={styles.screen}>
      <TopBar title={t('driver.money')} />
      {money.isPending ? (
        <View style={styles.list}>
          <Skeleton style={styles.cardSkeleton} />
        </View>
      ) : money.isError ? (
        <View style={styles.list}>
          <AppText color={colors.dangerText}>{errorMessage(money.error)}</AppText>
          <Button label={t('common.retry')} variant="secondary" onPress={() => void money.refetch()} />
        </View>
      ) : (
        <FlatList
          data={money.data.records}
          keyExtractor={(f) => String(f.id)}
          contentContainerStyle={styles.list}
          refreshControl={<PullToRefresh refreshing={money.isRefetching} onRefresh={() => void money.refetch()} />}
          ListHeaderComponent={
            <View style={styles.top}>
              <AppText accessibilityRole="header" weight="semibold" size={fontSizes.listTitle}>
                {t('driver.settle')}
              </AppText>
              <Settlement balance={money.data.balance} />
              <View>
                <AppText accessibilityRole="header" weight="semibold" size={fontSizes.listTitle}>
                  {t('driver.fines')}
                </AppText>
                <AppText size={fontSizes.caption} color={colors.ink3}>
                  {t('driver.finesNote')}
                </AppText>
              </View>
            </View>
          }
          ListEmptyComponent={<AppText color={colors.ink2}>{t('driver.noFines')}</AppText>}
          ListFooterComponent={
            money.data.settlements.length ? (
              <View style={styles.past}>
                <AppText accessibilityRole="header" weight="semibold" size={fontSizes.listTitle}>
                  {t('driver.settlePast')}
                </AppText>
                {money.data.settlements.map((x) => (
                  <PastSettlement key={x.id} settlement={x} />
                ))}
              </View>
            ) : undefined
          }
          renderItem={({ item }) => <RecordRow record={item} />}
        />
      )}
    </SafeAreaView>
  );
}

/** "هتدفع للتطبيق 7.00 ج.م", "التطبيق هيدفعلك …" or "مفيش فرق". */
export function useBalanceText() {
  const t = useT();
  const locale = useLocale();
  return (b: Pick<SettlementBalance, 'difference' | 'payer'>) =>
    b.payer === 'app'
      ? t('driver.settleAppPays', { amount: formatMoney(b.difference, locale) })
      : b.payer === 'driver'
        ? t('driver.settleYouPay', { amount: formatMoney(b.difference, locale) })
        : t('driver.settleEven');
}

/** التصفير (D6) on lamha's receipt: what the app owes him, what he holds, and who pays whom. */
function Settlement({ balance: b }: { balance: SettlementBalance }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const text = useBalanceText();
  const result = text(b);
  return (
    <Receipt>
      <AppText weight="semibold">{t('driver.settleOwed')}</AppText>
      <ReceiptRow label={t('driver.settleUncollected')} amount={b.owedToHim.earnings} />
      <ReceiptRow label={t('driver.settlePoints', { count: b.owedToHim.points })} amount={b.owedToHim.pointsCash} />
      <ReceiptRow label={t('driver.settleRewards')} amount={b.owedToHim.rewards} tone="success" />
      <Perforation />
      <AppText weight="semibold">{t('driver.settleHolds')}</AppText>
      <ReceiptRow label={t('driver.settleAppCash')} amount={b.heHolds.appCash} />
      <ReceiptRow label={t('driver.settlePenalties')} amount={b.heHolds.penalties} tone="danger" />
      <Perforation />
      <View accessible accessibilityLabel={result} style={styles.net}>
        <Marked>
          <AppText weight="bold" size={fontSizes.listTitle} color={b.payer === 'driver' ? colors.dangerText : colors.successText}>
            {result}
          </AppText>
        </Marked>
      </View>
      <AppText size={fontSizes.caption} color={colors.ink3}>
        {t('driver.settleOrders', { count: b.orders })} · {t('driver.settleNote')}
      </AppText>
    </Receipt>
  );
}

/** A past تصفير: who paid whom, for how many orders, and when. */
function PastSettlement({ settlement: x }: { settlement: DriverSettlement }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const locale = useLocale();
  const ago = useAgo();
  const amount = formatMoney(x.difference, locale);
  const what = x.payer === 'app' ? t('driver.settlePaidYou', { amount }) : x.payer === 'driver' ? t('driver.settleYouPaid', { amount }) : t('driver.settleNone');
  const count = t('driver.settleCount', { count: x.orders });
  return (
    <View accessible accessibilityLabel={[what, count, ago(x.createdAt)].join(t('common.comma'))} style={styles.row}>
      <View style={styles.grow}>
        <AppText weight="semibold">{what}</AppText>
        <AppText size={fontSizes.caption} color={colors.ink2}>
          {count} · {ago(x.createdAt)}
        </AppText>
      </View>
    </View>
  );
}

/** A reward (green, added) or a penalty (red, taken off), read out with its kind, regulation and reason. */
function RecordRow({ record: r }: { record: OwnRecord }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const locale = useLocale();
  const ago = useAgo();
  const reward = r.kind === 'reward';
  const amount = `${reward ? '+' : '-'} ${formatMoney(r.amount, locale)}`;
  const kind = `${t(reward ? 'record.reward' : 'record.penalty')}: ${r.regulation}`;
  const when = r.order ? `${t('driver.historyOrder', { code: r.order.code })} · ${ago(r.createdAt)}` : ago(r.createdAt);
  const tone = reward ? colors.successText : colors.dangerText;
  const Icon = reward ? Award : TriangleAlert;
  return (
    <View accessible accessibilityLabel={[kind, r.reason, amount, when].join(t('common.comma'))} style={styles.row}>
      <View style={[styles.rowIcon, reward ? styles.rewardIcon : styles.penaltyIcon]}>
        <Icon size={20} color={tone} />
      </View>
      <View style={styles.grow}>
        <AppText weight="semibold">{r.reason}</AppText>
        <AppText size={fontSizes.caption} color={colors.ink2}>
          {kind} · {when}
        </AppText>
      </View>
      <AppText weight="bold" color={tone}>
        {amount}
      </AppText>
    </View>
  );
}

const useStyles = createStyles(({ colors, shadows }) => ({
  screen: { flex: 1, backgroundColor: colors.paper },
  grow: { flex: 1 },
  past: { gap: spacing.md, marginTop: spacing.lg },
  list: { padding: spacing.lg, gap: spacing.md },
  top: { gap: spacing.lg, marginBottom: spacing.xs },
  cardSkeleton: { height: 220, borderRadius: radius.card },
  net: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, borderRadius: radius.lg + 2, backgroundColor: colors.sheet, padding: spacing.lg, ...shadows.sheet },
  rowIcon: { width: sizes.icon, height: sizes.icon, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  rewardIcon: { backgroundColor: colors.success50 },
  penaltyIcon: { backgroundColor: colors.danger50 },
}));
