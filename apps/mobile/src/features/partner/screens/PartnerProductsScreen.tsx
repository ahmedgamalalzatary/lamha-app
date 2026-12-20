import { type Category, formatMoney, parseCalories, parseRequestPrice, type Product } from '@tawsela/shared';
import { Package, Pencil, Search } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { SectionList, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText } from '@/components/AppText';
import { BottomSheet } from '@/components/BottomSheet';
import { Button } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { Photo } from '@/components/Photo';
import { PressableScale } from '@/components/PressableScale';
import { Skeleton } from '@/components/Skeleton';
import { Switch } from '@/components/Switch';
import { TextField } from '@/components/TextField';
import { toast } from '@/components/Toast';
import { TopBar } from '@/components/TopBar';
import { SideScroll } from '@/components/SideScroll';
import { mediaUrl } from '@/core/api/client';
import { errorMessage } from '@/core/api/error-message';
import { useLocale, useT, useTextStart } from '@/core/i18n';
import { fonts, radius, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { usePartnerMenu, useProductAvailability, useProductPrice } from '../api/partner';

const ALL = 0;

/** A main category with the products under it and under its sub-categories. */
const mainOf = (categories: Category[], categoryId: number) => {
  const own = categories.find((c) => c.id === categoryId);
  return own?.parentId ?? categoryId;
};

/**
 * منتجات in lamha's look (L10, p03): the top bar with "9 صنف • 1 خلصان", "دوّر على صنف", the note that a
 * switched-off item disappears for customers at once, the category chips, then a white card per category:
 * photo, name, the price with a pencil (L10 #24: a sheet, live at once, logged for the admin), "متاح" or
 * "خلصان النهارده" and the switch. Adding and editing products stays on /partner (§11.1).
 */
export function PartnerProductsScreen() {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const { categories, products } = usePartnerMenu();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState(ALL);
  const [editing, setEditing] = useState<Product | null>(null);
  const all = useMemo(() => products.data ?? [], [products.data]);
  const cats = useMemo(() => categories.data ?? [], [categories.data]);
  const mains = cats.filter((c) => c.parentId === null);
  const off = all.filter((p) => !p.active).length;
  const q = query.trim();
  // Grouped once per change, not on every redraw: a market has thousands of products (owner, 2026-12-20).
  const sections = useMemo(() => {
    const byMain = new Map<number, Product[]>();
    for (const p of all) {
      if (q && !p.name.includes(q)) continue;
      const main = mainOf(cats, p.categoryId);
      const list = byMain.get(main);
      if (list) list.push(p);
      else byMain.set(main, [p]);
    }
    return cats
      .filter((c) => c.parentId === null && (category === ALL || c.id === category))
      .map((c) => ({ category: c, data: byMain.get(c.id) ?? [] }))
      .filter((s) => s.data.length > 0);
  }, [all, cats, category, q]);

  return (
    <SafeAreaView edges={['top']} style={styles.screen}>
      <TopBar
        title={t('tabs.products')}
        subtitle={products.data ? t('partner.menuCount', { count: all.length, off: off ? t('partner.soldOutCount', { count: off }) : t('partner.allAvailable') }) : undefined}
        back={false}
      />
      <View style={styles.head}>
        <TextField icon={Search} value={query} onChangeText={setQuery} placeholder={t('partner.searchProducts')} accessibilityLabel={t('partner.searchProducts')} clearable />
        <View style={styles.note}>
          <AppText size={13} color={colors.ink2}>
            {t('partner.menuNote')}
          </AppText>
        </View>
      </View>
      <View>
        <SideScroll showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {[{ id: ALL, name: t('partner.all') }, ...mains].map((c) => {
            const on = c.id === category;
            return (
              <PressableScale
                key={c.id}
                accessibilityRole="button"
                accessibilityLabel={c.name}
                accessibilityState={{ selected: on }}
                onPress={() => setCategory(c.id)}
                style={[styles.chip, on && styles.chipOn]}
              >
                <AppText size={14} weight={on ? 'semibold' : 'regular'} color={on ? colors.onColor : colors.ink}>
                  {c.name}
                </AppText>
              </PressableScale>
            );
          })}
        </SideScroll>
      </View>
      {products.isPending || categories.isPending ? (
        <View style={styles.list}>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} style={styles.skeleton} />
          ))}
        </View>
      ) : products.isError || categories.isError ? (
        <View style={styles.center}>
          <AppText color={colors.dangerText}>{errorMessage(products.error ?? categories.error)}</AppText>
          <Button
            label={t('common.retry')}
            variant="secondary"
            onPress={() => {
              void products.refetch();
              void categories.refetch();
            }}
          />
        </View>
      ) : sections.length === 0 ? (
        <View style={styles.center}>
          <EmptyState icon={Package} title={t('partner.noProducts')} />
        </View>
      ) : (
        // Rows are drawn only as they scroll into view (a market's thousands of products).
        <SectionList
          sections={sections}
          keyExtractor={(p) => String(p.id)}
          contentContainerStyle={styles.list}
          keyboardShouldPersistTaps="handled"
          stickySectionHeadersEnabled={false}
          initialNumToRender={12}
          maxToRenderPerBatch={12}
          windowSize={7}
          removeClippedSubviews
          renderSectionHeader={({ section }) => (
            <AppText weight="semibold" size={15} color={colors.ink2} style={styles.sectionTitle}>
              {section.category.name}
            </AppText>
          )}
          renderItem={({ item, index, section }) => (
            <View style={[styles.cardPart, index === 0 && styles.cardTop, index === section.data.length - 1 && styles.cardBottom]}>
              <ProductRow product={item} first={index === 0} onPrice={() => setEditing(item)} />
            </View>
          )}
        />
      )}
      <PriceSheet product={editing} onClose={() => setEditing(null)} />
    </SafeAreaView>
  );
}

function ProductRow({ product: p, first, onPrice }: { product: Product; first: boolean; onPrice: () => void }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const locale = useLocale();
  const availability = useProductAvailability();
  return (
    <View style={[styles.row, !first && styles.rowLine]}>
      <Photo uri={mediaUrl(p.image)} grey={!p.active} style={styles.photo} />
      <View style={styles.grow}>
        <AppText weight="medium" size={15} numberOfLines={1} color={p.active ? colors.ink : colors.ink3}>
          {p.name}
        </AppText>
        <PressableScale accessibilityRole="button" accessibilityLabel={t('partner.editPrice', { name: p.name })} onPress={onPrice} scaleTo={0.95} style={styles.price}>
          <AppText weight="semibold" size={14} color={colors.primaryText}>
            {formatMoney(p.price, locale)}
          </AppText>
          <Pencil size={14} color={colors.primaryIcon} />
        </PressableScale>
        <AppText weight={p.active ? 'regular' : 'medium'} size={12} color={p.active ? colors.successText : colors.dangerText}>
          {p.active ? t('partner.inStock') : t('partner.soldOut')}
        </AppText>
      </View>
      <Switch
        value={p.active}
        label={t('partner.available', { name: p.name })}
        onChange={(active) =>
          availability.mutate(
            { productId: p.id, active },
            {
              onSuccess: () => toast.show(t(active ? 'partner.backOn' : 'partner.turnedOff', { name: p.name })),
              onError: (e) => toast.show(errorMessage(e), 'error'),
            },
          )
        }
      />
    </View>
  );
}

/** "سعر <item>" (p03's sheet): the new price, live for customers at once (L10 #24), and its calories (D18). */
function PriceSheet({ product, onClose }: { product: Product | null; onClose: () => void }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const textAlign = useTextStart();
  const save = useProductPrice();
  const [typed, setTyped] = useState<{ id: number; text: string } | null>(null);
  const [typedCalories, setTypedCalories] = useState<{ id: number; text: string } | null>(null);
  const text = product && typed?.id === product.id ? typed.text : product ? String(product.price) : '';
  const caloriesText = product && typedCalories?.id === product.id ? typedCalories.text : product?.calories != null ? String(product.calories) : '';
  const price = parseRequestPrice(text);
  const calories = parseCalories(caloriesText);
  const close = () => {
    setTyped(null);
    setTypedCalories(null);
    save.reset();
    onClose();
  };
  return (
    <BottomSheet visible={product !== null} title={product ? t('partner.priceTitle', { name: product.name }) : ''} description={t('partner.priceNote')} onClose={close}>
      {product ? (
        <View style={styles.sheet}>
          <View style={styles.priceBox}>
            <TextInput
              accessibilityLabel={t('partner.priceLabel')}
              value={text}
              onChangeText={(v) => setTyped({ id: product.id, text: v })}
              keyboardType="decimal-pad"
              autoFocus
              style={[styles.priceInput, { textAlign }]}
            />
            <AppText size={16} color={colors.ink2}>
              {t('partner.currency')}
            </AppText>
          </View>
          <TextField
            label={t('partner.caloriesLabel')}
            value={caloriesText}
            onChangeText={(v) => setTypedCalories({ id: product.id, text: v })}
            keyboardType="number-pad"
          />
          {save.error ? (
            <AppText accessibilityRole="alert" color={colors.dangerText}>
              {errorMessage(save.error)}
            </AppText>
          ) : null}
          <Button
            label={t('partner.savePrice')}
            size="lg"
            disabled={price === null || calories === undefined}
            loading={save.isPending}
            onPress={() =>
              price !== null &&
              calories !== undefined &&
              save.mutate(
                { productId: product.id, price, calories },
                {
                  onSuccess: () => {
                    toast.show(t('partner.priceSaved'), 'success');
                    close();
                  },
                },
              )
            }
          />
        </View>
      ) : null}
    </BottomSheet>
  );
}

const useStyles = createStyles(({ colors, shadows }) => ({
  screen: { flex: 1, backgroundColor: colors.paper },
  grow: { flex: 1, gap: 2 },
  head: { paddingHorizontal: spacing.lg, gap: spacing.md },
  note: { backgroundColor: colors.primary50, borderRadius: radius.lg, padding: spacing.md },
  chips: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md, gap: spacing.sm },
  chip: { height: 36, justifyContent: 'center', paddingHorizontal: spacing.lg, borderRadius: radius.pill, backgroundColor: colors.sheet, borderWidth: 1, borderColor: colors.line },
  chipOn: { backgroundColor: colors.inkFill, borderColor: colors.inkFill },
  center: { flex: 1, justifyContent: 'center', padding: spacing.xl, gap: spacing.lg },
  list: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxl },
  skeleton: { height: 80, borderRadius: radius.card },
  sectionTitle: { marginTop: spacing.xl, marginBottom: spacing.sm },
  // A category's white card, one row at a time: the first row rounds its top, the last its bottom.
  cardPart: { backgroundColor: colors.sheet, overflow: 'hidden' },
  cardTop: { borderTopLeftRadius: radius.lg + 4, borderTopRightRadius: radius.lg + 4 },
  cardBottom: { borderBottomLeftRadius: radius.lg + 4, borderBottomRightRadius: radius.lg + 4, ...shadows.sheet },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md },
  rowLine: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  photo: { width: 56, height: 56, borderRadius: radius.lg },
  price: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start' },
  sheet: { gap: spacing.lg, paddingBottom: spacing.md },
  priceBox: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, height: 64, paddingHorizontal: spacing.lg, borderRadius: radius.lg + 4, backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.line },
  priceInput: { flex: 1, height: '100%', fontFamily: fonts.bold, fontSize: 26, color: colors.ink },
}));
