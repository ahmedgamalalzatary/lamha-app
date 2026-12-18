import { formatMoney } from '@tawsela/shared';
import { type Href, router } from 'expo-router';
import { ShoppingBag } from 'lucide-react-native';
import { View } from 'react-native';
import { AppText } from '@/components/AppText';
import { PressableScale } from '@/components/PressableScale';
import { useLocale, useT } from '@/core/i18n';
import { radius, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { useCart, useCarts } from '@/features/cart/api/cart';

/**
 * H5 (lamha's floating "شوف الفاتورة"): over the bottom of home while the customer has a cart. One cart: the
 * count on the bag, "من <store>" and its total, opening that cart. Several carts (one per store, §8.6): the
 * count of all of them and "عندك N سلة", opening سلاتي.
 */
export function HomeCartBar() {
  const carts = useCarts();
  const list = carts.data?.carts ?? [];
  if (!list.length) return null;
  return <Bar storeId={list[0]!.store.id} storeName={list[0]!.store.name} carts={list.length} count={list.reduce((n, c) => n + c.items, 0)} />;
}

function Bar({ storeId, storeName, carts, count }: { storeId: number; storeName: string; carts: number; count: number }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const locale = useLocale();
  const one = carts === 1;
  const cart = useCart(one ? storeId : 0);
  const total = one ? cart.cart?.total : undefined;
  // One cart: its pieces, as the store page's bar counts them; several: the lines of all of them.
  const shown = one ? (cart.cart?.count ?? count) : count;
  return (
    <View testID="home-cart-bar" style={styles.wrap}>
      <PressableScale accessibilityRole="button" onPress={() => router.navigate((one ? `/cart/${storeId}` : '/customer/cart') as Href)} scaleTo={0.98} style={styles.bar}>
        <View style={styles.bag}>
          <ShoppingBag size={20} color={colors.onColor} />
          <View style={styles.count}>
            <AppText color={colors.onMarker} weight="bold" size={11}>
              {shown}
            </AppText>
          </View>
        </View>
        <View style={styles.texts}>
          <AppText weight="semibold" size={15} color={colors.onColor}>
            {t('store.viewCart')}
          </AppText>
          <AppText size={12} color={colors.glassRing} numberOfLines={1}>
            {one ? t('home.cartFrom', { name: storeName }) : t('home.carts', { count: carts })}
          </AppText>
        </View>
        {total !== undefined ? (
          <AppText weight="bold" size={16} color={colors.onColor}>
            {formatMoney(total, locale)}
          </AppText>
        ) : null}
      </PressableScale>
    </View>
  );
}

const useStyles = createStyles(({ colors, shadows }) => ({
  wrap: { position: 'absolute', start: 0, end: 0, bottom: spacing.md, paddingHorizontal: spacing.md },
  bar: { height: 60, borderRadius: 18, backgroundColor: colors.primary, flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, ...shadows.lift },
  bag: { width: 36, height: 36, borderRadius: radius.md, backgroundColor: colors.glass, alignItems: 'center', justifyContent: 'center' },
  count: { position: 'absolute', top: -6, end: -6, minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 4, backgroundColor: colors.marker, alignItems: 'center', justifyContent: 'center' },
  texts: { flex: 1, alignItems: 'flex-start' },
}));
