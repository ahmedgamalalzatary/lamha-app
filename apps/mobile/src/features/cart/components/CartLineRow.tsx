import { CART_QUANTITY_LIMIT, type CustomerCart, formatMoney } from '@tawsela/shared';
import { Minus, Plus, Trash2 } from 'lucide-react-native';
import { View } from 'react-native';
import { AppText } from '@/components/AppText';
import { Photo } from '@/components/Photo';
import { PressableScale } from '@/components/PressableScale';
import { Leader } from '@/components/Receipt';
import { mediaUrl } from '@/core/api/client';
import { useLocale, useT } from '@/core/i18n';
import { fontSizes, radius, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';

type Line = CustomerCart['lines'][number];

/**
 * A line on the receipt (lamha's cart): photo, name, dotted leader and the line's money; the choices,
 * "بدون: …", the item's note and "غير متاح" under it; then a small + count − pill (a bin at one).
 */
export function CartLineRow({ line, busy, onAdjust, onRemove }: {
  line: Line;
  busy: boolean;
  onAdjust: (delta: -1 | 1) => void;
  onRemove: () => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const locale = useLocale();
  const { product, quantity } = line;
  const names = product.optionGroups.flatMap((group) => group.options)
    .filter((option) => line.optionIds.includes(option.id)).map((option) => option.name);
  const removed = product.ingredients.filter((ingredient) => line.removedIngredientIds.includes(ingredient.id)).map((ingredient) => ingredient.name);
  const separator = locale === 'ar' ? '، ' : ', ';
  const canAdd = line.available && quantity < CART_QUANTITY_LIMIT;

  return (
    <View style={styles.row}>
      <Photo uri={mediaUrl(product.image)} grey={!line.available} style={styles.photo} />
      <View style={styles.details}>
        <View style={styles.titleLine}>
          <AppText weight="medium" size={15} numberOfLines={2} style={styles.name}>{product.name}</AppText>
          <Leader />
          <AppText weight="semibold" size={15}>{formatMoney(line.unitPrice * quantity, locale)}</AppText>
        </View>
        {names.length ? <AppText size={fontSizes.caption} color={colors.ink3}>{names.join(separator)}</AppText> : null}
        {removed.length ? <AppText size={fontSizes.caption} color={colors.dangerText}>{t('cart.without', { ingredients: removed.join(separator) })}</AppText> : null}
        {line.note ? <AppText size={fontSizes.caption} color={colors.ink2}>{t('cart.lineNote', { note: line.note })}</AppText> : null}
        {line.available ? null : <AppText size={fontSizes.caption} color={colors.dangerText}>{t('errors.CART_ITEM_UNAVAILABLE')}</AppText>}
        <View style={styles.stepper}>
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={t('cart.increase', { name: product.name })}
            disabled={busy || !canAdd}
            onPress={() => onAdjust(1)}
            scaleTo={0.9}
            style={[styles.step, { opacity: canAdd ? 1 : 0.4 }]}
          >
            <Plus size={16} color={colors.primaryIcon} />
          </PressableScale>
          <AppText weight="semibold" style={styles.qty}>{quantity}</AppText>
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={t(quantity === 1 ? 'cart.removeItem' : 'cart.decrease', { name: product.name })}
            disabled={busy}
            onPress={quantity === 1 ? onRemove : () => onAdjust(-1)}
            scaleTo={0.9}
            style={styles.step}
          >
            {quantity === 1 ? <Trash2 size={15} color={colors.dangerText} /> : <Minus size={16} color={colors.primaryIcon} />}
          </PressableScale>
        </View>
      </View>
    </View>
  );
}

const useStyles = createStyles(({ colors }) => ({
  row: { flexDirection: 'row', gap: spacing.md },
  photo: { width: 56, height: 56, borderRadius: radius.md },
  details: { flex: 1, gap: 2, alignItems: 'flex-start' },
  titleLine: { flexDirection: 'row', alignItems: 'baseline', alignSelf: 'stretch' },
  name: { flexShrink: 1 },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: spacing.sm,
    height: 32,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.sheet,
  },
  step: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  qty: { minWidth: 22, textAlign: 'center' },
}));
