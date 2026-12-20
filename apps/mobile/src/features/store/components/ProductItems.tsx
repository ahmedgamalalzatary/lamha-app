import { formatMoney, isCustomizable, type Product, productSaving, type RailProduct } from '@tawsela/shared';
import { Image } from 'expo-image';
import { UtensilsCrossed } from 'lucide-react-native';
import { type ReactElement, useMemo } from 'react';
import { FlatList, type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';
import { AppText } from '@/components/AppText';
import { PressableScale } from '@/components/PressableScale';
import { mediaUrl } from '@/core/api/client';
import { useLocale, useT } from '@/core/i18n';
import { fontSizes, radius, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { AddButton } from './AddButton';
import { ProductPrice } from './ProductPrice';
import { SectionTitle } from './SectionTitle';

/** What a tap does; a rail's short card (RailProduct) loads the whole product first. */
export interface ProductActions<P extends Product | RailProduct = Product> {
  /** Opens the product sheet. */
  open: (product: P) => void;
  /** "+": adds a simple item at once; an item with choices opens the sheet. */
  add: (product: P) => void;
  countOf: (productId: number) => number;
}

/**
 * A product's picture, or a soft placeholder when it has none. A switched-off product is grey with a
 * white "غير متوفر" pill on it, as in Tawsilty; a discounted one has the lime "وفر 5.00 ج.م" tag (§8.4).
 */
export function ProductPicture({ product, size, pill = true }: { product: Product | RailProduct; size?: number; pill?: boolean }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const locale = useLocale();
  const uri = mediaUrl(product.image);
  const saving = productSaving(product);
  return (
    <View style={[styles.picture, size ? { width: size, height: size } : styles.square]}>
      {uri ? (
        <Image source={{ uri }} contentFit="cover" style={[StyleSheet.absoluteFill, !product.active && styles.grey]} transition={150} />
      ) : (
        <UtensilsCrossed size={28} color={colors.line} />
      )}
      {product.active && saving > 0 ? (
        <View style={styles.saveTag}>
          <AppText color={colors.onMarker} weight="bold" size={fontSizes.caption}>
            {t('offers.save', { amount: formatMoney(saving, locale) })}
          </AppText>
        </View>
      ) : null}
      {product.active || !pill ? null : (
        <View style={styles.offPill}>
          <AppText weight="semibold" size={fontSizes.body}>
            {t('store.unavailable')}
          </AppText>
        </View>
      )}
    </View>
  );
}

const ROW_IMAGE = 104;

// The add button sits on the picture but is not inside the item's pressable: a screen reader then
// reaches both the item (opens the sheet) and the button.

/**
 * A product in the restaurant layout (contract §8.4 list): name and price on one side, the picture with
 * its button on the other, "قابل للتخصيص" under items with choices.
 */
export function ProductRow({ product, actions }: { product: Product; actions: ProductActions }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  return (
    <View style={styles.rowWrap}>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={product.name}
        disabled={!product.active}
        accessibilityState={{ disabled: !product.active }}
        onPress={() => actions.open(product)}
        scaleTo={0.99}
        style={styles.row}
      >
        <View style={styles.rowText}>
          <AppText weight="semibold" size={15.5} color={product.active ? colors.ink : colors.ink3}>
            {product.name}
          </AppText>
          {product.description ? (
            <AppText color={colors.ink2} size={13.5} numberOfLines={2}>
              {product.description}
            </AppText>
          ) : null}
          <View style={styles.priceRow}>
            {product.active ? <ProductPrice product={product} /> : <AppText weight="medium" color={colors.dangerText}>{t('store.unavailable')}</AppText>}
            {product.active && isCustomizable(product) ? (
              <AppText color={colors.ink3} size={12}>
                {t('store.customizable')}
              </AppText>
            ) : null}
          </View>
        </View>
        <ProductPicture product={product} size={ROW_IMAGE} pill={false} />
      </PressableScale>
      {product.active ? (
        <View pointerEvents="box-none" style={styles.rowPictureBox}>
          <AddButton product={product} count={actions.countOf(product.id)} onPress={() => actions.add(product)} />
        </View>
      ) : null}
    </View>
  );
}

/** A product in a grid (contract §8.4 market and category pages): picture with "+", name, price. */
export function ProductCard<P extends Product | RailProduct>({ product, actions, width }: { product: P; actions: ProductActions<P>; width?: number }) {
  const styles = useStyles();
  return (
    <View style={width ? { width } : styles.cell}>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={product.name}
        disabled={!product.active}
        accessibilityState={{ disabled: !product.active }}
        onPress={() => actions.open(product)}
        scaleTo={0.98}
        style={styles.card}
      >
        <ProductPicture product={product} />
        <AppText weight="medium" size={fontSizes.body} numberOfLines={2}>
          {product.name}
        </AppText>
        <ProductPrice product={product} />
      </PressableScale>
      {product.active ? (
        <View pointerEvents="box-none" style={styles.cardPictureBox}>
          <AddButton product={product} count={actions.countOf(product.id)} onPress={() => actions.add(product)} />
        </View>
      ) : null}
    </View>
  );
}

/** Products three to a row (two on the store's "البحث" page). */
export function ProductGrid({ products, actions, columns = 3 }: { products: Product[]; actions: ProductActions; columns?: number }) {
  const styles = useStyles();
  const rows: Product[][] = [];
  for (let i = 0; i < products.length; i += columns) rows.push(products.slice(i, i + columns));
  return (
    <View style={styles.grid}>
      {rows.map((row) => (
        <View key={row[0]!.id} style={styles.gridRow}>
          {row.map((p) => (
            <ProductCard key={p.id} product={p} actions={actions} />
          ))}
          {Array.from({ length: columns - row.length }, (_, i) => (
            <View key={`gap${i}`} style={styles.cell} />
          ))}
        </View>
      ))}
    </View>
  );
}

/** A titled group of products in a ProductGridList (a category page's sub-category). */
export interface ProductGridSection {
  key: string | number;
  title?: string;
  products: Product[];
}

type GridItem = { kind: 'title'; key: string; title: string } | { kind: 'row'; key: string; products: Product[] };

/**
 * ProductGrid for long lists: rows are drawn only as they scroll into view, so a market's category
 * of 8,000 products opens at once instead of freezing the phone (owner, 2026-12-20). It scrolls by
 * itself: the page's top (search, circles) goes in `header`.
 */
export function ProductGridList({
  sections,
  actions,
  columns = 3,
  header,
  empty,
  contentContainerStyle,
}: {
  sections: ProductGridSection[];
  actions: ProductActions;
  columns?: number;
  header?: ReactElement;
  empty?: ReactElement;
  contentContainerStyle?: StyleProp<ViewStyle>;
}) {
  const styles = useStyles();
  const items = useMemo(() => {
    const out: GridItem[] = [];
    for (const s of sections) {
      if (!s.products.length) continue;
      if (s.title) out.push({ kind: 'title', key: `t${s.key}`, title: s.title });
      for (let i = 0; i < s.products.length; i += columns) out.push({ kind: 'row', key: `r${s.key}-${s.products[i]!.id}`, products: s.products.slice(i, i + columns) });
    }
    return out;
  }, [sections, columns]);
  return (
    <FlatList
      data={items}
      keyExtractor={(item) => item.key}
      extraData={actions}
      keyboardShouldPersistTaps="handled"
      ListHeaderComponent={header}
      ListEmptyComponent={empty}
      contentContainerStyle={contentContainerStyle}
      initialNumToRender={6}
      maxToRenderPerBatch={6}
      windowSize={7}
      removeClippedSubviews
      renderItem={({ item }) =>
        item.kind === 'title' ? (
          <View style={styles.listTitle}>
            <SectionTitle title={item.title} bar={false} />
          </View>
        ) : (
          <View style={[styles.gridRow, styles.listRow]}>
            {item.products.map((p) => (
              <ProductCard key={p.id} product={p} actions={actions} />
            ))}
            {Array.from({ length: columns - item.products.length }, (_, i) => (
              <View key={`gap${i}`} style={styles.cell} />
            ))}
          </View>
        )
      }
    />
  );
}

const useStyles = createStyles(({ colors, shadows }) => ({
  picture: {
    borderRadius: radius.card,
    backgroundColor: colors.primary50,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  square: { width: '100%', aspectRatio: 1 },
  grey: { filter: [{ grayscale: 1 }], opacity: 0.6 },
  saveTag: {
    position: 'absolute',
    top: spacing.sm,
    end: spacing.sm,
    backgroundColor: colors.lime,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
  },
  offPill: {
    backgroundColor: colors.sheet,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  rowWrap: { marginHorizontal: spacing.lg, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  row: { flexDirection: 'row', gap: spacing.md, paddingVertical: spacing.lg },
  rowText: { flex: 1, gap: spacing.xs, alignItems: 'flex-start' },
  priceRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.xs, flexWrap: 'wrap' },
  // Under the row's picture, centred and half over its bottom edge (lamha).
  rowPictureBox: {
    position: 'absolute',
    top: spacing.lg,
    end: 0,
    width: ROW_IMAGE,
    height: ROW_IMAGE + 8,
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  cell: { flex: 1 },
  card: { gap: spacing.xs, alignItems: 'flex-start', padding: spacing.sm, borderRadius: radius.lg, backgroundColor: colors.sheet, ...shadows.sheet },
  // Over the card's square picture.
  cardPictureBox: {
    position: 'absolute',
    top: spacing.sm,
    start: spacing.sm,
    end: spacing.sm,
    aspectRatio: 1,
    justifyContent: 'flex-end',
    alignItems: 'flex-end',
    padding: spacing.sm,
  },
  grid: { gap: spacing.xl, paddingHorizontal: spacing.lg },
  gridRow: { flexDirection: 'row', gap: spacing.md },
  listRow: { paddingHorizontal: spacing.lg, marginBottom: spacing.xl },
  listTitle: { marginTop: spacing.md, marginBottom: spacing.sm },
}));
