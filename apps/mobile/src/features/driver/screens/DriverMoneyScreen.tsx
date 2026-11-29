import { type DriverFine, formatMoney } from '@tawsela/shared';
import { TriangleAlert } from 'lucide-react-native';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Marked } from '@/components/Marked';
import { Perforation, Receipt, ReceiptRow } from '@/components/Receipt';
import { Skeleton } from '@/components/Skeleton';
import { TopBar } from '@/components/TopBar';
import { errorMessage } from '@/core/api/error-message';
import { useLocale, useT } from '@/core/i18n';
import { colors, fontSizes, radius, shadows, sizes, spacing } from '@/core/theme';
import { useAgo } from '@/features/partner/components/parts';
import { useDriverMoney } from '../api/driver';

/**
 * فواتيري (the tile on حسابي, driver/driver-account-invoices-points-shifts-history.jpg) [Open: the
 * screen behind it is not captured]. Owner's answer (2026-11-26): his net earnings, so the card adds
 * his delivery earnings and speed points cash and takes off the fines, and below it
 * الخصومات والغرامات lists every fine with its amount, reason, date and order (§10).
 */
export function DriverMoneyScreen() {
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
          <AppText color={colors.danger}>{errorMessage(money.error)}</AppText>
          <Button label={t('common.retry')} variant="secondary" onPress={() => void money.refetch()} />
        </View>
      ) : (
        <FlatList
          data={money.data.list}
          keyExtractor={(f) => String(f.id)}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={money.isRefetching} onRefresh={() => void money.refetch()} />}
          ListHeaderComponent={
            <View style={styles.top}>
              <Summary net={money.data.net} earnings={money.data.earnings} pointsCash={money.data.pointsCash} fines={money.data.fines} />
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
          renderItem={({ item }) => <FineRow fine={item} />}
        />
      )}
    </SafeAreaView>
  );
}

/** lamha's receipt: the delivery earnings and speed points, the fines taken off, and the net highlighted. */
function Summary({ net, earnings, pointsCash, fines }: { net: number; earnings: number; pointsCash: number; fines: number }) {
  const t = useT();
  const locale = useLocale();
  return (
    <Receipt>
      <ReceiptRow label={t('driver.earnings')} amount={earnings} />
      <ReceiptRow label={t('driver.pointsCash')} amount={pointsCash} />
      <ReceiptRow label={t('driver.finesTotal')} value={`- ${formatMoney(fines, locale)}`} tone="danger" />
      <Perforation />
      <View accessible accessibilityLabel={`${t('driver.net')} ${formatMoney(net, locale)}`} style={styles.net}>
        <Marked>
          <AppText weight="bold" size={fontSizes.listTitle}>
            {t('driver.net')}
          </AppText>
        </Marked>
        <AppText weight="bold" size={28} color={colors.success}>
          {formatMoney(net, locale)}
        </AppText>
      </View>
    </Receipt>
  );
}

function FineRow({ fine: f }: { fine: DriverFine }) {
  const t = useT();
  const locale = useLocale();
  const ago = useAgo();
  const amount = `- ${formatMoney(f.amount, locale)}`;
  const when = f.order ? `${t('driver.historyOrder', { code: f.order.code })} · ${ago(f.createdAt)}` : ago(f.createdAt);
  return (
    <View accessible accessibilityLabel={`${f.reason}${t('common.comma')}${amount}${t('common.comma')}${when}`} style={styles.row}>
      <View style={styles.rowIcon}>
        <TriangleAlert size={20} color={colors.danger} />
      </View>
      <View style={styles.grow}>
        <AppText weight="semibold">{f.reason}</AppText>
        <AppText size={fontSizes.caption} color={colors.ink2}>
          {when}
        </AppText>
      </View>
      <AppText weight="bold" color={colors.danger}>
        {amount}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  grow: { flex: 1 },
  list: { padding: spacing.lg, gap: spacing.md },
  top: { gap: spacing.lg, marginBottom: spacing.xs },
  cardSkeleton: { height: 220, borderRadius: radius.card },
  net: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, borderRadius: radius.lg + 2, backgroundColor: colors.sheet, padding: spacing.lg, ...shadows.sheet },
  rowIcon: { width: sizes.icon, height: sizes.icon, borderRadius: radius.md, backgroundColor: colors.danger50, alignItems: 'center', justifyContent: 'center' },
});
