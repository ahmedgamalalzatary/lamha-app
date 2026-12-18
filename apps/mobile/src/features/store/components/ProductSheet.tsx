import {
  CART_QUANTITY_LIMIT,
  choicesComplete,
  formatMoney,
  type Ingredient,
  isCustomizable,
  LINE_NOTE_LIMIT,
  type OptionGroup,
  orderedTogether,
  type Product,
  toggleChoice,
  unitPrice,
} from '@tawsela/shared';
import { Check, X } from 'lucide-react-native';
import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { PressableScale } from '@/components/PressableScale';
import { Stepper } from '@/components/Stepper';
import { SideScroll } from '@/components/SideScroll';
import { errorMessage } from '@/core/api/error-message';
import { useSubmit } from '@/core/hooks/useSubmit';
import { useReduceMotion } from '@/core/hooks/useReduceMotion';
import { useLocale, useT, useTextStart } from '@/core/i18n';
import { fonts, fontSizes, radius, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { AddButton } from './AddButton';
import { PhotoPager } from './PhotoPager';
import { ProductPicture } from './ProductItems';
import { ProductPrice } from './ProductPrice';

type Item = { product: Product; optionIds: number[]; removedIngredientIds: number[]; quantity: number; note?: string };

interface Props {
  product: Product | null;
  /** The store's products in menu order, for "تُطلب معًا". */
  menu: Product[];
  countOf: (productId: number) => number;
  /** closeOnSuccess: false for a "تُطلب معًا" add, which leaves the sheet open. */
  onAdd: (item: Item, closeOnSuccess?: boolean) => Promise<boolean>;
  /** Another product from "تُطلب معًا" that has choices: the sheet shows it instead. */
  onOpen: (product: Product) => void;
  onClose: () => void;
}

/**
 * The item sheet (contract §8.5, lamha's item sheet): the photos (swiped, D18), name, description, calories
 * (D18) and price; each option group with "مطلوب" / "تمام" / "اختياري"; the base ingredients; "تُطلب معًا";
 * "ملاحظة للمحل" (L2 #6); then the stepper and "ضيف للفاتورة • <total>". Adding with a required group still empty marks it "لازم تختار هنا الأول".
 */
export function ProductSheet({ product, ...rest }: Props) {
  const styles = useStyles();
  const reduceMotion = useReduceMotion();
  return (
    <Modal visible={product !== null} transparent animationType={reduceMotion ? 'none' : 'slide'} onRequestClose={rest.onClose}>
      <KeyboardAvoidingView behavior="padding" style={styles.fill}>
        {product ? <SheetBody key={product.id} product={product} {...rest} /> : null}
      </KeyboardAvoidingView>
    </Modal>
  );
}

function SheetBody({ product, menu, countOf, onAdd, onOpen, onClose }: Omit<Props, 'product'> & { product: Product }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const locale = useLocale();
  const t = useT();
  const insets = useSafeAreaInsets();
  const textAlign = useTextStart();
  const [chosen, setChosen] = useState<number[]>([]);
  const [removed, setRemoved] = useState<number[]>([]);
  const [quantity, setQuantity] = useState(1);
  const [note, setNote] = useState('');
  const [tried, setTried] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const complete = choicesComplete(product, chosen);
  const total = unitPrice(product, chosen) * quantity;
  // "غير متوفر" items are never offered with this one.
  const together = orderedTogether(menu.filter((p) => p.active || p.id === product.id), product.id);
  // D18: every photo, the first the main one; a product saved before D18 has its one.
  const photos = product.images?.length ? product.images : product.image ? [product.image] : [];
  const submit = useSubmit(async (item: Item, closeOnSuccess: boolean) => {
    setAddError(null);
    try {
      if ((await onAdd(item, closeOnSuccess)) && closeOnSuccess) onClose();
    } catch (e) {
      setAddError(errorMessage(e));
    }
  });

  const add = () => {
    if (!complete) {
      setTried(true);
      return;
    }
    void submit.run({ product, optionIds: chosen, removedIngredientIds: removed, quantity, note }, true);
  };
  const toggleIngredient = (i: Ingredient) => setRemoved((r) => (r.includes(i.id) ? r.filter((id) => id !== i.id) : [...r, i.id]));

  return (
    <View style={styles.fill} testID="product-sheet">
      <Pressable accessibilityRole="button" accessibilityLabel={t('common.close')} style={styles.backdrop} onPress={onClose} />
      <View style={[styles.sheet, { marginTop: insets.top + 40 }]}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.grabber} />
          <PhotoPager photos={photos} />
          <View style={styles.head}>
            <AppText accessibilityRole="header" weight="bold" size={22}>
              {product.name}
            </AppText>
            {product.description ? <AppText color={colors.ink2}>{product.description}</AppText> : null}
            {product.calories !== null && product.calories !== undefined ? (
              <AppText size={fontSizes.caption} color={colors.ink3}>
                {t('product.calories', { n: product.calories })}
              </AppText>
            ) : null}
            <ProductPrice product={product} />
          </View>

          {product.optionGroups.map((g) => (
            <Group key={g.id} group={g} chosen={chosen} tried={tried} onPick={(optionId) => setChosen((c) => toggleChoice(product, c, g.id, optionId))} />
          ))}

          {product.ingredients.length ? (
            <View style={styles.section}>
              <AppText weight="semibold" size={fontSizes.listTitle}>
                {t('product.ingredients')}
              </AppText>
              <View style={styles.chips}>
                {product.ingredients.map((i) => {
                  const kept = !removed.includes(i.id);
                  return (
                    <PressableScale
                      key={i.id}
                      accessibilityRole="checkbox"
                      accessibilityLabel={i.name}
                      accessibilityState={{ checked: kept }}
                      onPress={() => toggleIngredient(i)}
                      style={[styles.chip, kept ? styles.chipKept : styles.chipRemoved]}
                    >
                      {kept ? <Check size={16} color={colors.primaryIcon} /> : <X size={16} color={colors.ink3} />}
                      <AppText weight="medium" color={kept ? colors.ink : colors.ink3} style={kept ? null : styles.struck}>
                        {i.name}
                      </AppText>
                    </PressableScale>
                  );
                })}
              </View>
            </View>
          ) : null}

          {together.length ? (
            <View testID="ordered-together" style={styles.section}>
              <AppText weight="semibold" size={fontSizes.listTitle}>
                {t('product.together')}
              </AppText>
              <AppText size={fontSizes.caption} color={colors.ink3}>
                {t('product.togetherText')}
              </AppText>
              <SideScroll showsHorizontalScrollIndicator={false} contentContainerStyle={styles.rail}>
                {together.map((p) => (
                  <View key={p.id} style={styles.railItem}>
                    <View>
                      <ProductPicture product={p} size={RAIL} />
                      <View style={styles.railAdd}>
                        <AddButton
                          product={p}
                          count={countOf(p.id)}
                          onPress={() => (isCustomizable(p) ? onOpen(p) : void submit.run({ product: p, optionIds: [], removedIngredientIds: [], quantity: 1 }, false))}
                        />
                      </View>
                    </View>
                    <AppText size={fontSizes.body} numberOfLines={1}>
                      {p.name}
                    </AppText>
                    <ProductPrice product={p} />
                  </View>
                ))}
              </SideScroll>
            </View>
          ) : null}

          <View style={styles.section}>
            <AppText weight="semibold" size={fontSizes.listTitle}>
              {t('product.note')}
            </AppText>
            <TextInput
              accessibilityLabel={t('product.note')}
              value={note}
              onChangeText={setNote}
              maxLength={LINE_NOTE_LIMIT}
              multiline
              placeholder={t('product.notePlaceholder')}
              placeholderTextColor={colors.ink3}
              style={[styles.note, { textAlign }]}
            />
            <AppText size={12} color={colors.ink3}>
              {t('product.noteCount', { n: note.length, max: LINE_NOTE_LIMIT })}
            </AppText>
          </View>
        </ScrollView>

        <PressableScale accessibilityRole="button" accessibilityLabel={t('common.close')} onPress={onClose} scaleTo={0.9} style={styles.close}>
          <X size={20} color={colors.ink} />
        </PressableScale>

        <View style={[styles.footer, { paddingBottom: insets.bottom + spacing.md }]}>
          {addError ? (
            <AppText accessibilityRole="alert" color={colors.dangerText}>
              {addError}
            </AppText>
          ) : null}
          <View style={styles.footerRow}>
            <Stepper qty={quantity} onChange={(n) => setQuantity(Math.max(1, Math.min(n, CART_QUANTITY_LIMIT)))} min={1} max={CART_QUANTITY_LIMIT} label={product.name} />
            <Button label={t('product.addWith', { total: formatMoney(total, locale) })} size="lg" loading={submit.busy} onPress={add} style={styles.add} />
          </View>
        </View>
      </View>
    </View>
  );
}

/** An option group: its title, "اختار 1", the مطلوب / تمام / اختياري tag, and its rows with the price change. */
function Group({ group, chosen, tried, onPick }: { group: OptionGroup; chosen: number[]; tried: boolean; onPick: (optionId: number) => void }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const locale = useLocale();
  const t = useT();
  const single = group.maxChoices === 1;
  const picked = group.options.some((o) => chosen.includes(o.id));
  const missing = group.required && !picked;
  const flagged = tried && missing;
  return (
    <View style={styles.section}>
      <View style={styles.groupHead}>
        <View style={styles.groupTitles}>
          <AppText weight="semibold" size={fontSizes.listTitle}>
            {group.title}
          </AppText>
          <AppText size={fontSizes.caption} weight={flagged ? 'medium' : 'regular'} color={flagged ? colors.dangerText : colors.ink3}>
            {flagged ? t('product.incomplete') : single ? t('product.chooseOne') : t('product.chooseUpTo', { n: group.maxChoices })}
          </AppText>
        </View>
        <View style={[styles.tag, group.required ? (missing ? (flagged ? styles.tagVoid : styles.tagInk) : styles.tagDone) : styles.tagOptional]}>
          <AppText weight="medium" size={11.5} color={group.required ? (missing ? colors.onColor : colors.successText) : colors.ink3}>
            {group.required ? (missing ? t('product.required') : t('product.done')) : t('product.optional')}
          </AppText>
        </View>
      </View>
      <View>
        {group.options.map((o, i) => {
          const on = chosen.includes(o.id);
          const label = o.priceDelta ? `${o.name} (+${formatMoney(o.priceDelta, locale)})` : o.name;
          return (
            <PressableScale
              key={o.id}
              accessibilityRole={single ? 'radio' : 'checkbox'}
              accessibilityLabel={label}
              accessibilityState={single ? { selected: on } : { checked: on }}
              onPress={() => onPick(o.id)}
              scaleTo={0.99}
              style={[styles.option, i === group.options.length - 1 ? styles.optionLast : null]}
            >
              <View style={[single ? styles.radio : styles.box, on ? styles.markOn : null]}>
                {on ? single ? <View style={styles.dot} /> : <Check size={15} color={colors.onColor} strokeWidth={3} /> : null}
              </View>
              <AppText size={15} style={styles.optionName}>
                {o.name}
              </AppText>
              {o.priceDelta ? <AppText color={colors.ink2}>{`+${formatMoney(o.priceDelta, locale)}`}</AppText> : null}
            </PressableScale>
          );
        })}
      </View>
    </View>
  );
}

const RAIL = 132;

const useStyles = createStyles(({ colors, shadows }) => ({
  fill: { flex: 1 },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: colors.backdrop },
  sheet: { flex: 1, backgroundColor: colors.sheet, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, overflow: 'hidden' },
  content: { paddingBottom: spacing.xl },
  grabber: { alignSelf: 'center', width: 40, height: 6, borderRadius: 3, backgroundColor: colors.line, marginTop: 10, marginBottom: spacing.sm },
  close: {
    position: 'absolute',
    top: spacing.xl,
    start: spacing.xl,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.sheet,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.sheet,
  },
  head: { paddingHorizontal: spacing.xl - 4, paddingTop: spacing.lg, gap: spacing.xs + 2, alignItems: 'flex-start' },
  section: { marginTop: spacing.xl - 4, paddingHorizontal: spacing.xl - 4, paddingTop: spacing.lg, gap: spacing.sm, borderTopWidth: 6, borderTopColor: colors.paper },
  groupHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  groupTitles: { flex: 1, alignItems: 'flex-start' },
  tag: { borderRadius: 6, paddingHorizontal: spacing.sm, paddingVertical: 2 },
  tagInk: { backgroundColor: colors.inkFill },
  tagVoid: { backgroundColor: colors.danger },
  tagDone: { backgroundColor: colors.success50 },
  tagOptional: { backgroundColor: colors.paper },
  option: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  optionLast: { borderBottomWidth: 0 },
  optionName: { flex: 1 },
  radio: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: colors.leader, alignItems: 'center', justifyContent: 'center' },
  box: { width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: colors.leader, alignItems: 'center', justifyContent: 'center' },
  markOn: { backgroundColor: colors.primary, borderColor: colors.primaryIcon },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.onColor },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radius.md, borderWidth: 1.5 },
  chipKept: { borderColor: colors.primary100, backgroundColor: colors.primary50 },
  chipRemoved: { borderColor: colors.line, backgroundColor: colors.paper },
  struck: { textDecorationLine: 'line-through' },
  rail: { gap: spacing.md, paddingTop: spacing.xs },
  railItem: { width: RAIL, gap: spacing.xs, alignItems: 'flex-start' },
  railAdd: { position: 'absolute', bottom: spacing.sm, end: spacing.sm },
  note: {
    minHeight: 72,
    borderRadius: radius.lg,
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.line,
    padding: spacing.md,
    fontFamily: fonts.regular,
    fontSize: 15,
    color: colors.ink,
    textAlignVertical: 'top',
  },
  footer: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, gap: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, backgroundColor: colors.sheet },
  footerRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  add: { flex: 1 },
}));
