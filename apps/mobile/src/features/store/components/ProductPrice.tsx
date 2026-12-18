import { cardPriceByChoice, formatMoney, type Product, productSaving, type RailProduct } from '@tawsela/shared';
import { StyleSheet, View } from 'react-native';
import { AppText } from '@/components/AppText';
import { useLocale, useT } from '@/core/i18n';
import { fontSizes, spacing } from '@/core/theme';
import { useTheme } from '@/core/theme-mode';

/**
 * The price on a product, or "السعر حسب الاختيار" when a required choice sets it (§6.3). A discounted
 * product shows its price in red with the old price struck through (§8.4 "العروض").
 */
export function ProductPrice({ product }: { product: Product | RailProduct }) {
  const { colors } = useTheme();
  const locale = useLocale();
  const t = useT();
  if (cardPriceByChoice(product)) {
    return (
      <AppText color={colors.ink2} size={fontSizes.body}>
        {t('store.priceByChoice')}
      </AppText>
    );
  }
  if (productSaving(product) > 0) {
    return (
      // One line (phone check, 2026-11-29): the old price is smaller and drops its currency; it shrinks
      // before it wraps.
      <View style={styles.row}>
        <AppText weight="bold" size={fontSizes.listTitle} color={colors.dangerText} numberOfLines={1}>
          {formatMoney(product.price, locale)}
        </AppText>
        <AppText
          accessibilityLabel={t('store.oldPrice', { price: formatMoney(product.oldPrice!, locale) })}
          color={colors.ink3}
          size={fontSizes.caption - 1}
          numberOfLines={1}
          adjustsFontSizeToFit
          style={styles.struck}
        >
          {product.oldPrice!.toFixed(2)}
        </AppText>
      </View>
    );
  }
  return (
    <AppText weight="bold" size={fontSizes.listTitle}>
      {formatMoney(product.price, locale)}
    </AppText>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.xs },
  struck: { flexShrink: 1, textDecorationLine: 'line-through' },
});
