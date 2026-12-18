import { Clock } from 'lucide-react-native';
import { FlatList, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PullToRefresh } from '@/components/PullToRefresh';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { Skeleton } from '@/components/Skeleton';
import { TopBar } from '@/components/TopBar';
import { useT } from '@/core/i18n';
import { radius, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { usePartnerOrders, usePartnerStore } from '../api/partner';
import { useLiveConnected } from '../hooks/live';
import { PartnerOrderCard } from '../components/parts';

/**
 * الرئيسية = "الطلبات الجديده" (contract §9, partner/partner-home-new-orders-accept-reject-popup.png) in
 * lamha's parts (L10): the top bar, a card per new order on paper, and the demo's empty state ("أول ما
 * يوصل طلب هتسمع جرس", or "المحل مقفول" while the store is closed). [Open] The connection dot is ours.
 */
export function PartnerHomeScreen() {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const orders = usePartnerOrders('pending_review');
  const store = usePartnerStore();
  const connected = useLiveConnected();
  const label = t(connected ? 'partner.connected' : 'partner.disconnected');
  const closed = store.data?.closedNow === true;

  return (
    <SafeAreaView edges={['top']} style={styles.screen}>
      <TopBar
        title={t('partner.newOrders')}
        back={false}
        actions={<View accessible accessibilityLabel={label} style={[styles.dot, { backgroundColor: connected ? colors.success : colors.ink3 }]} />}
      />
      {orders.isPending ? (
        <View style={styles.list}>
          {[0, 1].map((i) => (
            <Skeleton key={i} style={styles.skeleton} />
          ))}
        </View>
      ) : orders.isError ? (
        <View style={styles.center}>
          <AppText color={colors.dangerText}>{t('orders.loadFailed')}</AppText>
          <Button label={t('common.retry')} variant="secondary" onPress={() => void orders.refetch()} />
        </View>
      ) : orders.data.length === 0 ? (
        <View style={styles.center}>
          <EmptyState
            icon={Clock}
            title={t(closed ? 'partner.closedEmpty' : 'partner.noNewOrders')}
            message={t(closed ? 'partner.closedEmptyNote' : 'partner.newEmptyNote')}
          />
        </View>
      ) : (
        <FlatList
          data={orders.data}
          keyExtractor={(o) => String(o.id)}
          contentContainerStyle={styles.list}
          refreshControl={<PullToRefresh refreshing={orders.isRefetching} onRefresh={() => void orders.refetch()} />}
          renderItem={({ item }) => <PartnerOrderCard order={item} />}
        />
      )}
    </SafeAreaView>
  );
}

const useStyles = createStyles(({ colors }) => ({
  screen: { flex: 1, backgroundColor: colors.paper },
  dot: { width: 10, height: 10, borderRadius: 5, marginHorizontal: spacing.sm },
  center: { flex: 1, justifyContent: 'center', padding: spacing.xl, gap: spacing.lg },
  list: { padding: spacing.lg, gap: spacing.md },
  skeleton: { height: 130, borderRadius: radius.card },
}));
