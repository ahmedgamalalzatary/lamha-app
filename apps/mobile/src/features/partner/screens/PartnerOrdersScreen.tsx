import { type OrderStatus, orderStatusLabel } from '@tawsela/shared';
import { ReceiptText } from 'lucide-react-native';
import { useState } from 'react';
import { FlatList, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PullToRefresh } from '@/components/PullToRefresh';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { PressableScale } from '@/components/PressableScale';
import { Skeleton } from '@/components/Skeleton';
import { TopBar } from '@/components/TopBar';
import { SideScroll } from '@/components/SideScroll';
import { useLocale, useT } from '@/core/i18n';
import { radius, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { usePartnerOrderCounts, usePartnerOrders } from '../api/partner';
import { PartnerOrderCard, STATUS_TABS } from '../components/parts';

/**
 * طلباتى (contract §9) in lamha's parts (L10): the top bar, the status tabs with their counts and an ink
 * underline (the demo's "قيد التجهيز (2)"), then the same cards on paper. [Open] Tawsilty's screen is not
 * captured; the tabs follow the admin orders page.
 */
export function PartnerOrdersScreen() {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const locale = useLocale();
  const [status, setStatus] = useState<OrderStatus>('pending_review');
  const orders = usePartnerOrders(status);
  const counts = usePartnerOrderCounts();

  return (
    <SafeAreaView edges={['top']} style={styles.screen}>
      <TopBar title={t('tabs.partnerOrders')} back={false} />
      <View style={styles.tabsBar}>
        <SideScroll showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
          {STATUS_TABS.map((s) => {
            const on = s === status;
            const label = orderStatusLabel(s, locale);
            const n = counts.data?.[s];
            return (
              <PressableScale
                key={s}
                accessibilityRole="button"
                accessibilityLabel={label}
                accessibilityState={{ selected: on }}
                onPress={() => setStatus(s)}
                scaleTo={0.97}
                style={styles.tab}
              >
                <AppText weight={on ? 'semibold' : 'regular'} size={15} color={on ? colors.ink : colors.ink2}>
                  {n === undefined ? label : t('partner.tab', { status: label, count: n })}
                </AppText>
                <View style={[styles.underline, on && styles.underlineOn]} />
              </PressableScale>
            );
          })}
        </SideScroll>
      </View>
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
          <EmptyState icon={ReceiptText} title={t('partner.ordersEmpty')} message={t('partner.ordersEmptyNote')} />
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
  tabsBar: { borderBottomWidth: 1, borderBottomColor: colors.line },
  tabs: { paddingHorizontal: spacing.sm },
  tab: { height: 46, justifyContent: 'center', paddingHorizontal: spacing.md },
  underline: { position: 'absolute', start: spacing.sm, end: spacing.sm, bottom: 0, height: 3, borderTopStartRadius: 3, borderTopEndRadius: 3 },
  underlineOn: { backgroundColor: colors.ink },
  center: { flex: 1, justifyContent: 'center', padding: spacing.xl, gap: spacing.lg },
  list: { padding: spacing.lg, gap: spacing.md },
  skeleton: { height: 130, borderRadius: radius.card },
}));
