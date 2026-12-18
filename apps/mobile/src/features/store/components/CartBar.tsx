import { type CatalogStore, formatAmount, formatMoney, minimumOrderLeft } from '@tawsela/shared';
import { router } from 'expo-router';
import { Lock, ShoppingBag } from 'lucide-react-native';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText } from '@/components/AppText';
import { PressableScale } from '@/components/PressableScale';
import { useLocale, useT } from '@/core/i18n';
import { fontSizes, radius, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';

type BarStore = Pick<CatalogStore, 'id' | 'name' | 'deliveryFee' | 'minimumOrder'>;

/**
 * The store page's bottom bar (contract §8.4, lamha's cart bar): with nothing in the cart, "تسوّق الآن وأضف
 * <minimum> أو أكثر إلى طلبك!" with a lock and a track; once something is in it, "شوف الفاتورة" with the
 * count on the bag, "من <store> • التوصيل <fee>" (or what is left to the minimum) and the total.
 * [Open] A store with no minimum shows no bar until the cart has items.
 */
export function CartBar({ store, count, total, minimumOrder = store.minimumOrder }: { store: BarStore; count: number; total: number; minimumOrder?: number }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const locale = useLocale();
  const t = useT();
  const insets = useSafeAreaInsets();
  const left = minimumOrderLeft(total, minimumOrder);
  if (!count && !left) return null;
  const fee = store.deliveryFee === 0 ? t('store.free') : formatAmount(store.deliveryFee, locale);
  return (
    <View testID="cart-bar" style={[styles.wrap, { paddingBottom: insets.bottom + spacing.md }]}>
      {count ? (
        <PressableScale accessibilityRole="button" onPress={() => router.navigate(`/cart/${store.id}`)} scaleTo={0.98} style={styles.cart}>
          <View style={styles.bag}>
            <ShoppingBag size={20} color={colors.onColor} />
            <View style={styles.count}>
              <AppText color={colors.onMarker} weight="bold" size={11}>
                {count}
              </AppText>
            </View>
          </View>
          <View style={styles.texts}>
            <AppText weight="semibold" size={15} color={colors.onColor}>
              {t('store.viewCart')}
            </AppText>
            <AppText size={12} color={colors.glassRing} numberOfLines={1}>
              {left ? t('store.cartBelowMinimum', { amount: formatMoney(left, locale) }) : t('store.cartFrom', { name: store.name, fee })}
            </AppText>
          </View>
          <AppText weight="bold" size={16} color={colors.onColor}>
            {formatMoney(total, locale)}
          </AppText>
        </PressableScale>
      ) : (
        <View style={styles.minimum}>
          <View style={styles.minimumRow}>
            <Lock size={16} color={colors.primaryIcon} />
            <AppText weight="semibold" size={fontSizes.body}>
              {t('store.minimumOrder', { amount: formatMoney(left, locale) })}
            </AppText>
          </View>
          <View style={styles.track}>
            <View style={[styles.progress, { width: `${Math.min(100, (total / minimumOrder) * 100)}%` }]} />
          </View>
        </View>
      )}
    </View>
  );
}

const useStyles = createStyles(({ colors, shadows }) => ({
  wrap: { position: 'absolute', start: 0, end: 0, bottom: 0, paddingHorizontal: spacing.md },
  cart: {
    height: 60,
    borderRadius: 18,
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    ...shadows.lift,
  },
  bag: { width: 36, height: 36, borderRadius: radius.md, backgroundColor: colors.glass, alignItems: 'center', justifyContent: 'center' },
  count: {
    position: 'absolute',
    top: -6,
    end: -6,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 4,
    backgroundColor: colors.marker,
    alignItems: 'center',
    justifyContent: 'center',
  },
  texts: { flex: 1, alignItems: 'flex-start' },
  minimum: { borderRadius: 18, backgroundColor: colors.primary50, borderWidth: 1, borderColor: colors.primary100, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, gap: spacing.sm, ...shadows.lift },
  minimumRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  track: { height: 6, borderRadius: 3, backgroundColor: colors.primary100, overflow: 'hidden' },
  progress: { height: 6, backgroundColor: colors.primary },
}));
