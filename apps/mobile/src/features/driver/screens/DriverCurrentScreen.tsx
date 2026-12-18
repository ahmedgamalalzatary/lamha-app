import { type DriverOrder, formatMoney, orderStatusLabel } from '@tawsela/shared';
import { router } from 'expo-router';
import { FlatList, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PullToRefresh } from '@/components/PullToRefresh';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { PressableScale } from '@/components/PressableScale';
import { Skeleton } from '@/components/Skeleton';
import { StoreLogo } from '@/components/StoreLogo';
import { TopBar } from '@/components/TopBar';
import { errorMessage } from '@/core/api/error-message';
import { useLocale, useT } from '@/core/i18n';
import { fontSizes, radius, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { useDriverOrders } from '../api/driver';
import { NoOrdersNow } from '../components/NoOrdersNow';

/**
 * الطلبات الحالية (contract §10): the orders he took and has not delivered, oldest first; with none
 * "مفيش طلبات دلوقتي" and "حدّث". L9: lamha's top bar and white cards (the code and status, the store
 * ← the area, the cash to collect on the soft yellow); lamha has no twin, it holds one trip at a time.
 */
export function DriverCurrentScreen() {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const orders = useDriverOrders();
  return (
    <SafeAreaView edges={['top']} style={styles.screen}>
      <TopBar back={false} title={t('tabs.currentOrders')} />
      {orders.isPending ? (
        <View style={styles.list}>
          {[0, 1].map((i) => (
            <Skeleton key={i} style={styles.skeleton} />
          ))}
        </View>
      ) : orders.isError ? (
        <View style={styles.center}>
          <AppText color={colors.dangerText}>{errorMessage(orders.error)}</AppText>
          <Button label={t('common.retry')} variant="soft" onPress={() => void orders.refetch()} />
        </View>
      ) : (
        <FlatList
          data={orders.data}
          keyExtractor={(o) => String(o.id)}
          contentContainerStyle={[styles.list, orders.data.length === 0 && styles.grow]}
          refreshControl={<PullToRefresh refreshing={orders.isRefetching} onRefresh={() => void orders.refetch()} />}
          ListEmptyComponent={<NoOrdersNow busy={orders.isRefetching} onReload={() => void orders.refetch()} />}
          renderItem={({ item }) => <CurrentCard order={item} />}
        />
      )}
    </SafeAreaView>
  );
}

function CurrentCard({ order }: { order: DriverOrder }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const locale = useLocale();
  const delivering = order.status === 'out_for_delivery';
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={t('driver.orderTitle', { code: order.code })}
      onPress={() => router.push(`/driver-order/${order.id}`)}
      scaleTo={0.98}
      style={styles.card}
    >
      <View style={styles.row}>
        <AppText weight="bold" size={fontSizes.listTitle + 1} style={styles.flex}>
          #{order.code}
        </AppText>
        <View style={[styles.pill, delivering && styles.pillOn]}>
          <AppText weight="semibold" size={12.5} color={delivering ? colors.successText : colors.primaryText}>
            {orderStatusLabel(order.status, locale)}
          </AppText>
        </View>
      </View>
      <View style={styles.row}>
        <StoreLogo name={order.store.name} size={34} />
        <AppText weight="medium" style={styles.flex}>
          {order.area ? `${order.store.name} ← ${order.area}` : order.store.name}
        </AppText>
      </View>
      <View style={[styles.box, order.total > 0 ? styles.collect : styles.paid]}>
        <AppText size={13.5} color={order.total > 0 ? colors.ink : colors.successText}>
          {order.total > 0 ? t('driver.collect', { amount: formatMoney(order.total, locale) }) : t('driver.paidNoCollect')}
        </AppText>
      </View>
    </PressableScale>
  );
}

const useStyles = createStyles(({ colors, shadows }) => ({
  screen: { flex: 1, backgroundColor: colors.paper },
  list: { padding: spacing.lg, gap: spacing.md },
  grow: { flexGrow: 1 },
  skeleton: { height: 110, borderRadius: radius.card },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md, padding: spacing.lg },
  card: { backgroundColor: colors.sheet, borderRadius: radius.lg + 2, padding: spacing.lg, gap: spacing.md, ...shadows.sheet },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  pill: { borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 2, backgroundColor: colors.primary50 },
  pillOn: { backgroundColor: colors.success50 },
  box: { borderRadius: radius.md, padding: 10 },
  collect: { backgroundColor: colors.markerSoft },
  paid: { backgroundColor: colors.success50 },
  flex: { flex: 1 },
}));
