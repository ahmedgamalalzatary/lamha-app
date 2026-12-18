import { CART_NOTE_LIMIT, type CartResponse, type CustomerCart, formatMoney, freeDeliveryLeft, minimumOrderLeft, ORDERED_TOGETHER } from '@tawsela/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { Bike, Check, ChevronLeft, MessageSquare, Plus, ReceiptText } from 'lucide-react-native';
import { type ReactNode, useRef, useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PullToRefresh } from '@/components/PullToRefresh';
import { AppText } from '@/components/AppText';
import { BottomSheet } from '@/components/BottomSheet';
import { Button } from '@/components/Button';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { DirectionalIcon } from '@/components/DirectionalIcon';
import { EmptyState } from '@/components/EmptyState';
import { Marked } from '@/components/Marked';
import { PressableScale } from '@/components/PressableScale';
import { Leader, Perforation, Receipt } from '@/components/Receipt';
import { Segmented } from '@/components/Segmented';
import { Skeleton } from '@/components/Skeleton';
import { StoreLogo } from '@/components/StoreLogo';
import { TopBar } from '@/components/TopBar';
import { SideScroll } from '@/components/SideScroll';
import { errorMessage } from '@/core/api/error-message';
import { useSession } from '@/core/auth/session';
import { signInFor } from '@/features/auth/finish';
import { useSubmit } from '@/core/hooks/useSubmit';
import { useLocale, useT, useTextStart } from '@/core/i18n';
import { fonts, fontSizes, radius, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { useStorePage } from '@/features/store/api/store';
import { AddButton } from '@/features/store/components/AddButton';
import { ProductPicture } from '@/features/store/components/ProductItems';
import { ProductPrice } from '@/features/store/components/ProductPrice';
import { ProductSheet } from '@/features/store/components/ProductSheet';
import { useProductTaps } from '@/features/store/hooks/useProductTaps';
import { cartApi, useCart } from '../api/cart';
import { CartLineRow } from '../components/CartLineRow';

/**
 * One store's cart (contract §8.6) in the lamha look (L3): "الفاتورة" with the store under it; a receipt
 * of the items with "زوّد", the minimum-order and free-delivery bars (L3 #7); "تحب تزود؟"; the delivery
 * block (delivery or pickup, the note); the bill so far; then "كمّل للدفع".
 */
export function CartScreen() {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const storeId = Number(useLocalSearchParams<{ storeId: string }>().storeId);
  const { cart, query, run } = useCart(storeId);
  const browse = () => router.navigate('/customer');

  return (
    <SafeAreaView edges={['top']} style={styles.screen}>
      <TopBar title={t('cart.title')} subtitle={cart?.store.name} onBack={() => (router.canGoBack() ? router.back() : router.navigate('/customer/cart'))} />
      {cart ? (
        <CartContents key={cart.id} cart={cart} run={run} refresh={() => void query.refetch()} refreshing={query.isRefetching} />
      ) : query.isPending ? (
        <View style={styles.padded}>
          <Skeleton style={styles.lineSkeleton} />
          <Skeleton style={styles.noteSkeleton} />
          <Skeleton style={styles.noteSkeleton} />
        </View>
      ) : query.isError ? (
        <View style={styles.center}>
          <AppText color={colors.dangerText}>{errorMessage(query.error)}</AppText>
          <Button label={t('common.retry')} variant="soft" onPress={() => void query.refetch()} />
        </View>
      ) : (
        <EmptyState icon={ReceiptText} title={t('cart.empty')} message={t('cart.emptyMessage')} action={{ label: t('cart.browse'), onPress: browse }} />
      )}
    </SafeAreaView>
  );
}

function CartContents({ cart, run, refresh, refreshing }: {
  cart: CustomerCart;
  run: (operation: () => Promise<CartResponse>) => Promise<CartResponse>;
  refresh: () => void;
  refreshing: boolean;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const locale = useLocale();
  const textAlign = useTextStart();
  const [removing, setRemoving] = useState<number | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [noteError, setNoteError] = useState<string | null>(null);
  /** Moves on each time the note editor opens: a save only closes the editor it came from. */
  const noteEditor = useRef(0);
  const edit = useSubmit(async (operation: () => Promise<CartResponse>) => { await run(operation); });
  const saveNote = useSubmit(async (value: string) => {
    const editor = noteEditor.current;
    setNoteError(null);
    try {
      await run(() => cartApi.edit({ cartId: cart.id, note: value.trim() }));
      if (editor === noteEditor.current) setNote(null);
    } catch (e) {
      if (editor === noteEditor.current) setNoteError(errorMessage(e));
    }
  });
  const validate = useSubmit(async () => {
    await run(() => cartApi.validate(cart.store.id));
    // A guest signs in here and comes back to checkout with this cart (L8 #17).
    if (useSession.getState().status === 'signedOut') signInFor(`/checkout?storeId=${cart.store.id}`);
    else router.push(`/checkout?storeId=${cart.store.id}`);
  });
  const busy = edit.busy || saveNote.busy || validate.busy;
  const money = (n: number) => formatMoney(n, locale);
  const short = minimumOrderLeft(cart.total, cart.store.minimumOrder);
  const freeLeft = cart.mode === 'delivery' ? freeDeliveryLeft(cart.total, cart.store.freeDeliveryFrom) : null;
  const from = cart.store.freeDeliveryFrom ?? 0;

  return (
    <>
      <ScrollView style={styles.grow} contentContainerStyle={styles.body} refreshControl={<PullToRefresh refreshing={refreshing} onRefresh={refresh} />}>
        <View style={styles.padded}>
          <Receipt top>
            <View style={styles.storeRow}>
              <StoreLogo name={cart.store.name} logo={cart.store.logo} size={42} />
              <View style={styles.grow}>
                <AppText weight="semibold" size={16} numberOfLines={1}>{cart.store.name}</AppText>
                <AppText size={fontSizes.caption} color={colors.ink3}>{t('cart.draft', { count: cart.count })}</AppText>
              </View>
              <PressableScale accessibilityRole="button" accessibilityLabel={t('cart.addMore')} onPress={() => router.navigate(`/store/${cart.store.id}`)} scaleTo={0.95} style={styles.more}>
                <Plus size={16} color={colors.primaryIcon} />
                <AppText weight="medium" size={13.5} color={colors.primaryText}>{t('cart.addMore')}</AppText>
              </PressableScale>
            </View>
            <Perforation />
            <View style={styles.lines}>
              {cart.lines.map((line) => (
                <CartLineRow
                  key={line.id}
                  line={line}
                  busy={busy}
                  onAdjust={(delta) => void edit.run(() => cartApi.adjust(line.id, delta))}
                  onRemove={() => setRemoving(line.id)}
                />
              ))}
            </View>
            {short > 0 ? (
              <Progress label={t('cart.minimumLeft', { amount: money(short), minimum: money(cart.store.minimumOrder) })} value={cart.total / cart.store.minimumOrder} tone="danger" />
            ) : freeLeft !== null && freeLeft > 0 ? (
              <Progress label={t('cart.freeLeft', { amount: money(freeLeft) })} value={cart.total / from} tone="success" />
            ) : null}
            {freeLeft === 0 ? (
              <View style={styles.freeDone}>
                <Check size={16} color={colors.successText} />
                <AppText weight="medium" size={13} color={colors.successText}>
                  {from > 0 ? t('cart.freeReached', { amount: money(from) }) : t('store.freeAlways')}
                </AppText>
              </View>
            ) : null}
          </Receipt>
        </View>

        <CartSuggestions cart={cart} />

        <Block title={t('cart.deliveryBlock')}>
          {cart.store.pickupAllowed ? (
            <Segmented
              value={cart.mode}
              onChange={(mode) => {
                if (mode !== cart.mode && !busy) void edit.run(() => cartApi.edit({ cartId: cart.id, mode }));
              }}
              options={[
                { value: 'delivery', label: t('cart.delivery') },
                { value: 'pickup', label: t('cart.pickup') },
              ]}
            />
          ) : (
            <AppText size={fontSizes.caption} color={colors.ink3} style={styles.pickupOff}>{t('cart.pickupOff')}</AppText>
          )}
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={t('cart.note')}
            onPress={() => {
              noteEditor.current++;
              setNoteError(null);
              setNote(cart.note);
            }}
            style={styles.noteRow}
          >
            <View style={styles.tile}>
              <MessageSquare size={20} color={colors.primaryIcon} />
            </View>
            <View style={styles.grow}>
              <AppText weight="medium" size={15}>{t('cart.note')}</AppText>
              <AppText size={13} color={cart.note ? colors.ink2 : colors.ink3} numberOfLines={2}>{cart.note || t('cart.noteHint')}</AppText>
            </View>
            <DirectionalIcon icon={ChevronLeft} size={20} color={colors.ink3} />
          </PressableScale>
        </Block>

        <View style={styles.padded}>
          <Receipt top>
            <AppText accessibilityRole="header" weight="semibold" size={16}>{t('cart.summary')}</AppText>
            <View style={styles.billRow}>
              <AppText color={colors.ink2}>{t('cart.count')}</AppText>
              <Leader />
              <AppText>{cart.count}</AppText>
            </View>
            <View style={styles.billRow}>
              <AppText color={colors.ink2}>{t('cart.subtotal')}</AppText>
              <Leader />
              <AppText>{money(cart.total)}</AppText>
            </View>
            <Perforation />
            <View style={styles.billRow}>
              <Marked>
                <AppText weight="bold" size={19}>{t('cart.total')}</AppText>
              </Marked>
              <Leader />
              <AppText weight="bold" size={19}>{money(cart.total)}</AppText>
            </View>
            {cart.mode === 'delivery' ? (
              <View style={styles.hint}>
                <Bike size={16} color={colors.primaryIcon} />
                <AppText size={12.5} color={colors.ink2} style={styles.grow}>{t('cart.deliveryHint')}</AppText>
              </View>
            ) : null}
          </Receipt>
        </View>
      </ScrollView>
      <View style={styles.footer}>
        <Button label={t('cart.continue')} size="lg" onPress={() => void validate.run()} disabled={edit.busy} loading={validate.busy} />
      </View>
      <ConfirmDialog
        visible={removing !== null}
        title={t('cart.deleteTitle')}
        message={t('cart.deleteMessage')}
        confirmLabel={t('cart.delete')}
        onConfirm={() => {
          if (removing !== null) void edit.run(() => cartApi.remove(removing));
          setRemoving(null);
        }}
        onCancel={() => setRemoving(null)}
      />
      <BottomSheet visible={note !== null} title={t('cart.note')} onClose={() => setNote(null)}>
        <TextInput
          accessibilityLabel={t('cart.note')}
          placeholder={t('cart.notePlaceholder')}
          placeholderTextColor={colors.ink3}
          value={note ?? ''}
          onChangeText={setNote}
          maxLength={CART_NOTE_LIMIT}
          multiline
          autoFocus
          style={[styles.noteInput, { textAlign }]}
        />
        {noteError ? <AppText accessibilityRole="alert" color={colors.dangerText}>{noteError}</AppText> : null}
        <AppText size={12} color={colors.ink3} style={styles.counter}>{`${note?.length ?? 0}/${CART_NOTE_LIMIT}`}</AppText>
        <Button label={t('cart.done')} loading={saveNote.busy} onPress={() => void saveNote.run(note ?? '')} />
      </BottomSheet>
    </>
  );
}

/** A white card with a title, as lamha's checkout blocks. */
export function Block({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <View style={styles.block}>
      <View style={styles.blockHead}>
        <AppText accessibilityRole="header" weight="semibold" size={16}>{title}</AppText>
        {hint ? <AppText size={12.5} color={colors.ink3}>{hint}</AppText> : null}
      </View>
      {children}
    </View>
  );
}

function Progress({ label, value, tone }: { label: string; value: number; tone: 'success' | 'danger' }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const color = tone === 'success' ? colors.successText : colors.dangerText;
  return (
    <View style={styles.progress}>
      <View style={styles.progressLabel}>
        {tone === 'success' ? <Bike size={16} color={colors.successText} /> : null}
        <AppText weight="medium" size={13.5} style={styles.grow}>{label}</AppText>
      </View>
      <View style={styles.track}>
        <View style={[styles.fill, { backgroundColor: color, width: `${Math.max(0, Math.min(100, value * 100))}%` }]} />
      </View>
    </View>
  );
}

function CartSuggestions({ cart }: { cart: CustomerCart }) {
  const styles = useStyles();
  const t = useT();
  const page = useStorePage(cart.store.id);
  const { cart: actionsCart, actions, sheet, setSheet } = useProductTaps(cart.store.id);
  const menu = page.data?.categories.flatMap((category) => category.products).filter((product) => product.active) ?? [];
  // Tawsilty's rail also offers what is already in the cart, with its "+" (customer/cart/cart-suggestions-include-cart-item.png).
  const suggestions = menu.slice(0, ORDERED_TOGETHER);
  if (!suggestions.length && !sheet) return null;

  return (
    <View style={suggestions.length ? styles.upsell : null}>
      {suggestions.length ? (
        <>
          <AppText accessibilityRole="header" weight="semibold" size={16} style={styles.upsellTitle}>{t('cart.upsell')}</AppText>
          <SideScroll contentContainerStyle={styles.upsellRail} showsHorizontalScrollIndicator={false}>
            {suggestions.map((product) => (
              <View key={product.id} style={styles.suggestion}>
                <PressableScale accessibilityRole="button" accessibilityLabel={product.name} onPress={() => actions.open(product)} style={styles.suggestionMain}>
                  <ProductPicture product={product} size={48} />
                  <View style={styles.grow}>
                    <AppText size={13.5} weight="medium" numberOfLines={1}>{product.name}</AppText>
                    <ProductPrice product={product} />
                  </View>
                </PressableScale>
                <AddButton product={product} count={0} onPress={() => actions.add(product)} />
              </View>
            ))}
          </SideScroll>
        </>
      ) : null}
      <ProductSheet product={sheet} menu={menu} countOf={actions.countOf} onAdd={actionsCart.add} onOpen={setSheet} onClose={() => setSheet(null)} />
    </View>
  );
}

const useStyles = createStyles(({ colors, shadows }) => ({
  screen: { flex: 1, backgroundColor: colors.paper },
  grow: { flex: 1 },
  center: { flex: 1, padding: spacing.xl, justifyContent: 'center', gap: spacing.lg },
  body: { flexGrow: 1, paddingBottom: spacing.xl, gap: spacing.lg },
  padded: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, gap: spacing.md },
  lineSkeleton: { height: 132, borderRadius: radius.lg },
  noteSkeleton: { height: 66, borderRadius: radius.lg },
  storeRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  more: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, height: 36, paddingHorizontal: spacing.md, borderRadius: radius.md, backgroundColor: colors.primary50 },
  lines: { gap: spacing.lg },
  progress: { marginTop: spacing.lg, padding: spacing.md, borderRadius: radius.lg, backgroundColor: colors.paper, gap: spacing.sm },
  progressLabel: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  track: { height: 8, borderRadius: 4, backgroundColor: colors.line, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
  freeDone: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: spacing.md },
  upsell: { gap: spacing.md },
  upsellTitle: { paddingHorizontal: spacing.lg },
  upsellRail: { paddingHorizontal: spacing.lg, gap: spacing.md, paddingBottom: spacing.xs },
  suggestion: { width: 230, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.sm, borderRadius: radius.lg, backgroundColor: colors.sheet, ...shadows.sheet },
  suggestionMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  block: { marginHorizontal: spacing.lg, padding: spacing.lg, borderRadius: 18, backgroundColor: colors.sheet, gap: spacing.md, ...shadows.sheet },
  blockHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  pickupOff: { borderRadius: radius.md, backgroundColor: colors.paper, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  noteRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  tile: { width: 40, height: 40, borderRadius: radius.md, backgroundColor: colors.primary50, alignItems: 'center', justifyContent: 'center' },
  billRow: { flexDirection: 'row', alignItems: 'baseline', paddingVertical: 6 },
  hint: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.md, padding: spacing.sm + 2, borderRadius: radius.md, backgroundColor: colors.primary50 },
  noteInput: { minHeight: 110, borderColor: colors.line, borderWidth: 1, borderRadius: radius.lg, backgroundColor: colors.paper, padding: spacing.md,
    fontFamily: fonts.regular, fontSize: 15, color: colors.ink, textAlignVertical: 'top' },
  counter: { alignSelf: 'flex-end' },
  footer: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, backgroundColor: colors.sheet },
}));
