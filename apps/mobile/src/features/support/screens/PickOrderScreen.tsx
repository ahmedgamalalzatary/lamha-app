import { customerStatusLabel, formatMoney } from '@tawsela/shared';
import { router } from 'expo-router';
import { ChevronLeft, ReceiptText } from 'lucide-react-native';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { DirectionalIcon } from '@/components/DirectionalIcon';
import { EmptyState } from '@/components/EmptyState';
import { PressableScale } from '@/components/PressableScale';
import { Skeleton } from '@/components/Skeleton';
import { StoreLogo } from '@/components/StoreLogo';
import { TopBar } from '@/components/TopBar';
import { mediaUrl } from '@/core/api/client';
import { useLocale, useT } from '@/core/i18n';
import { radius, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { useMyOrders } from '@/features/checkout/api/checkout';
import { orderDate } from '@/features/partner/components/parts';

/**
 * تقديم شكوى › طلب سابق (contract §8.14) in lamha's look (L6): the top bar "اختر الطلب", then the
 * orders on one white card like طلباتي's "اللي فات" (logo, store, number, status and date, money);
 * a row opens the complaint form about it.
 */
export function PickOrderScreen() {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const locale = useLocale();
  const orders = useMyOrders();

  return (
    <SafeAreaView edges={['top', 'bottom']} style={styles.screen}>
      <TopBar title={t('support.pickOrder')} />
      {orders.isPending ? (
        <View style={styles.content}>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} style={styles.skeleton} />
          ))}
        </View>
      ) : orders.isError ? (
        <View style={styles.content}>
          <AppText color={colors.dangerText}>{t('orders.loadFailed')}</AppText>
          <Button label={t('common.retry')} variant="secondary" onPress={() => void orders.refetch()} />
        </View>
      ) : orders.data.length === 0 ? (
        <View style={styles.center}>
          <EmptyState icon={ReceiptText} title={t('orders.empty')} message={t('orders.emptyMessage')} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.list}>
            {orders.data.map((o, i) => (
              <PressableScale
                key={o.id}
                accessibilityRole="button"
                accessibilityLabel={t('orders.code', { code: o.code })}
                onPress={() => router.replace({ pathname: '/support/[type]', params: { type: 'complaint', orderId: String(o.id), code: o.code } })}
                scaleTo={0.99}
                style={[styles.row, i > 0 && styles.rule]}
              >
                <StoreLogo name={o.store.name} logo={mediaUrl(o.store.logo)} size={42} />
                <View style={styles.grow}>
                  <AppText weight="semibold" size={15} numberOfLines={1}>
                    {o.store.name}
                  </AppText>
                  <AppText size={12.5} color={colors.ink3} numberOfLines={1}>
                    {`#${o.code} • ${customerStatusLabel(o.status, o.mode, locale)} • ${orderDate(o.createdAt)}`}
                  </AppText>
                  <AppText size={13.5} weight="medium">
                    {formatMoney(o.total, locale)}
                  </AppText>
                </View>
                <DirectionalIcon icon={ChevronLeft} size={20} color={colors.ink3} />
              </PressableScale>
            ))}
          </View>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const useStyles = createStyles(({ colors, shadows }) => ({
  screen: { flex: 1, backgroundColor: colors.paper },
  content: { padding: spacing.lg, gap: spacing.md },
  center: { flex: 1, justifyContent: 'center', padding: spacing.xl },
  skeleton: { height: 72, borderRadius: radius.lg },
  list: { borderRadius: 18, overflow: 'hidden', backgroundColor: colors.sheet, ...shadows.sheet },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: 14 },
  rule: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  grow: { flex: 1, minWidth: 0 },
}));
