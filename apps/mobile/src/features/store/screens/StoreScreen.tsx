import { type Category, type Product, productSaving, type StorePage } from '@tawsela/shared';
import { Image } from 'expo-image';
import { type Href, router, useLocalSearchParams } from 'expo-router';
import { LayoutGrid } from 'lucide-react-native';
import { type ComponentRef, type ReactNode, useCallback, useMemo, useRef, useState } from 'react';
import { type NativeScrollEvent, type NativeSyntheticEvent, ScrollView, SectionList, Share, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { PressableScale } from '@/components/PressableScale';
import { Skeleton } from '@/components/Skeleton';
import { toast } from '@/components/Toast';
import { SideScroll } from '@/components/SideScroll';
import { errorMessage } from '@/core/api/error-message';
import { mediaUrl } from '@/core/api/client';
import { useT } from '@/core/i18n';
import { radius, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { useFavorites, useStorePage, useToggleFavorite } from '../api/store';
import { CartBar } from '../components/CartBar';
import { CategoriesSheet } from '../components/CategoriesSheet';
import { InfoSheet } from '../components/InfoSheet';
import { ReviewsSheet } from '../components/ReviewsSheet';
import { storeLink } from '../store-info';
import { CategoryTabs, TABS_HEIGHT } from '../components/CategoryTabs';
import { NoProducts } from '../components/NoProducts';
import { OfferCards } from '../components/OfferCards';
import { ProductCard, type ProductActions, ProductRow } from '../components/ProductItems';
import { VouchersSheet } from '@/features/offers/components/VouchersSheet';
import { ProductSheet } from '../components/ProductSheet';
import { SectionTitle } from '../components/SectionTitle';
import { COVER_HEIGHT, StoreHeader } from '../components/StoreHeader';
import { BAR_HEIGHT, StoreTopBar } from '../components/StoreTopBar';
import { useProductTaps } from '../hooks/useProductTaps';

/** Room under the content for the bottom bar. */
const BOTTOM_ROOM = 140;

/**
 * A store page (contract §8.4). The admin's layout decides the body: the restaurant layout lists the
 * products under sticky category tabs; the market layout shows the "الأقسام" grid, each opening its
 * category page. The bottom bar shows the minimum order, then the cart. The offer cards sit under the
 * info row (Phase 20); the market layout lists its discounted products in "العروض" over its categories.
 * [Open] The market's themed rails (banner + products) are not built.
 */
export function StoreScreen() {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ id: string; product?: string }>();
  const storeId = Number(params.id);
  const linkedId = params.product ? Number(params.product) : undefined;
  const [linkOpen, setLinkOpen] = useState(true);
  const page = useStorePage(storeId);
  const favorites = useFavorites();
  const toggle = useToggleFavorite();
  const { cart, actions, sheet, setSheet } = useProductTaps(storeId);
  const [solid, setSolid] = useState(false);
  const [vouchersOpen, setVouchersOpen] = useState(false);
  const [reviewsOpen, setReviewsOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);

  const isFavorite = favorites.data?.some((s) => s.id === storeId) ?? false;
  const store = page.data;
  const menu = store?.categories.flatMap((c) => c.products) ?? [];

  /** The bar turns white with the name once the cover has scrolled under it. */
  const trackCover = (y: number) => {
    const next = y > COVER_HEIGHT - BAR_HEIGHT - insets.top;
    if (next !== solid) setSolid(next);
  };
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => trackCover(e.nativeEvent.contentOffset.y);

  if (!store) {
    return (
      <View style={styles.screen}>
        {page.isError ? (
          <View style={[styles.errorBox, { paddingTop: insets.top + BAR_HEIGHT + spacing.lg }]}>
            <AppText color={colors.dangerText}>{errorMessage(page.error)}</AppText>
            <Button label={t('common.retry')} variant="soft" onPress={() => void page.refetch()} />
          </View>
        ) : (
          <View>
            <Skeleton style={{ height: COVER_HEIGHT, borderRadius: 0 }} />
            <View style={styles.skeletonRows}>
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} style={{ height: 96, borderRadius: radius.md }} />
              ))}
            </View>
          </View>
        )}
        <StoreTopBar title="" solid={false} />
      </View>
    );
  }

  const favorite = {
    on: isFavorite,
    busy: toggle.isPending || favorites.isPending,
    // A failed heart says so instead of looking like an ignored tap (review F44).
    onPress: () => toggle.mutate({ storeId, on: !isFavorite }, { onError: (e) => toast.show(errorMessage(e), 'error') }),
  };
  // A search result opens the store on its product (review F81) until that sheet is closed.
  const linked = linkOpen && linkedId ? menu.find((p) => p.id === linkedId) : undefined;
  const shown = sheet ?? linked ?? null;
  const closeSheet = () => {
    setLinkOpen(false);
    setSheet(null);
  };
  const header = <StoreHeader store={store} onReviews={() => setReviewsOpen(true)} onInfo={() => setInfoOpen(true)} />;
  const share = () => void Share.share({ message: t('store.shareMessage', { name: store.name, link: storeLink(store.id) }) });

  return (
    <View style={styles.screen}>
      {store.layout === 'list' ? (
        <MenuList
          store={store}
          header={header}
          actions={actions}
          solid={solid}
          onScrollY={trackCover}
          onVouchers={() => setVouchersOpen(true)}
          renderTopBar={(tabs) => (
            <StoreTopBar title={store.name} solid={solid} favorite={favorite} onSearch={() => router.push(`/store/${storeId}/search` as Href)} onShare={share}>
              {tabs}
            </StoreTopBar>
          )}
        />
      ) : (
        <>
          <ScrollView onScroll={onScroll} scrollEventThrottle={16} contentContainerStyle={{ paddingBottom: BOTTOM_ROOM }}>
            {header}
            <OfferCards store={store} onVouchers={() => setVouchersOpen(true)} />
            <Deals store={store} actions={actions} />
            <CategoryGrid store={store} />
          </ScrollView>
          <StoreTopBar title={store.name} solid={solid} favorite={favorite} onSearch={() => router.push(`/store/${storeId}/search` as Href)} onShare={share} />
        </>
      )}
      <CartBar store={store} count={cart.count} total={cart.total} />
      <ProductSheet product={shown} menu={menu} countOf={cart.countOf} onAdd={cart.add} onOpen={setSheet} onClose={closeSheet} />
      <VouchersSheet visible={vouchersOpen} vouchers={store.vouchers} onClose={() => setVouchersOpen(false)} />
      <ReviewsSheet store={store} visible={reviewsOpen} onClose={() => setReviewsOpen(false)} />
      <InfoSheet store={store} visible={infoOpen} onClose={() => setInfoOpen(false)} />
    </View>
  );
}

/** A restaurant category as the menu list takes it: its products are the section's rows. */
type MenuSection = StorePage['categories'][number] & { data: Product[] };

/**
 * The restaurant layout: header, category tabs (pinned under the bar once scrolled to), then each
 * category's products as a list. A tab or a ☰ row scrolls to its category.
 */
function MenuList({
  store,
  header,
  actions,
  solid,
  onScrollY,
  onVouchers,
  renderTopBar,
}: {
  store: StorePage;
  /** The cover and info card on top. */
  header: ReactNode;
  actions: ProductActions;
  solid: boolean;
  /** Hands each scroll offset to the screen (the bar over the cover). */
  onScrollY: (y: number) => void;
  onVouchers: () => void;
  renderTopBar: (tabs: ReactNode) => ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const list = useRef<SectionList<Product, MenuSection>>(null);
  const sections = useMemo(() => store.categories.filter((c) => c.products.length > 0).map((c) => ({ ...c, data: c.products })), [store]);
  const [active, setActive] = useState(sections[0]?.id);
  const [pinned, setPinned] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const tabsY = useRef(0);
  // A tab's jump scrolls past other categories: don't let them take the tab back on the way.
  const jumping = useRef(false);
  const target = useRef(0);
  const topOffset = insets.top + BAR_HEIGHT + TABS_HEIGHT;

  // Where each drawn category title sits in the list (owner 2026-12-22): the bar and tabs cover the list's
  // top, so the category in view is the last whose title has gone under the tabs, not the first row
  // the list counts as on screen (that row is often hidden behind the bar).
  const titleYs = useRef(new Map<number, number>());
  const titles = useRef(new Map<number, ComponentRef<typeof View>>());
  const measureTitle = useCallback((id: number) => {
    const title = titles.current.get(id);
    const content = (list.current?.getScrollResponder() as { getInnerViewRef?: () => unknown } | undefined)?.getInnerViewRef?.();
    if (!title || !content) return;
    title.measureLayout(
      content as Parameters<ComponentRef<typeof View>['measureLayout']>[0],
      (_x: number, y: number) => titleYs.current.set(id, y),
      () => undefined,
    );
  }, []);

  const follow = (y: number) => {
    if (jumping.current || !titleYs.current.size) return;
    const line = y + topOffset + 1;
    let next = sections[0]?.id;
    let top = -Infinity;
    for (const s of sections) {
      const at = titleYs.current.get(s.id);
      if (at !== undefined && at <= line && at > top) [next, top] = [s.id, at];
    }
    setActive(next);
  };

  // Pin the tabs once they reach the bar.
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const y = e.nativeEvent.contentOffset.y;
    onScrollY(y);
    const nextPinned = y >= tabsY.current - insets.top - BAR_HEIGHT;
    if (nextPinned !== pinned) setPinned(nextPinned);
    follow(y);
  };

  // Rows are drawn only as they scroll in (a menu can have thousands of products, owner 2026-12-20), so
  // the titles drawn now are measured again as rows come and go. Before any title is measured, the
  // first category on screen is followed as before. The list must keep the same function for its whole
  // life, hence no dependencies.
  const onViewable = useCallback(
    ({ viewableItems }: { viewableItems: { section?: unknown }[] }) => {
      for (const id of titles.current.keys()) measureTitle(id);
      if (jumping.current || titleYs.current.size) return;
      const first = viewableItems.find((v) => v.section);
      if (first) setActive((first.section as MenuSection).id);
    },
    [measureTitle],
  );

  const goTo = (id: number) => {
    const sectionIndex = sections.findIndex((s) => s.id === id);
    if (sectionIndex < 0) return;
    setActive(id);
    jumping.current = true;
    target.current = sectionIndex;
    list.current?.scrollToLocation({ sectionIndex, itemIndex: 0, viewOffset: topOffset, animated: true });
    setTimeout(() => (jumping.current = false), 600);
  };

  const tabs = <CategoryTabs categories={sections} active={active} onSelect={goTo} onAll={() => setSheetOpen(true)} />;

  return (
    <>
      <SectionList
        ref={list}
        sections={sections}
        keyExtractor={(p) => String(p.id)}
        onScroll={onScroll}
        scrollEventThrottle={16}
        onViewableItemsChanged={onViewable}
        stickySectionHeadersEnabled={false}
        initialNumToRender={12}
        maxToRenderPerBatch={12}
        windowSize={7}
        removeClippedSubviews
        // A far category is not drawn yet: scroll near it first, then jump to it.
        onScrollToIndexFailed={(info) => {
          list.current?.getScrollResponder()?.scrollTo({ y: info.averageItemLength * info.index, animated: false });
          setTimeout(() => list.current?.scrollToLocation({ sectionIndex: target.current, itemIndex: 0, viewOffset: topOffset, animated: true }), 100);
        }}
        contentContainerStyle={{ paddingBottom: BOTTOM_ROOM }}
        ListHeaderComponent={
          <>
            {header}
            <OfferCards store={store} onVouchers={onVouchers} />
            {sections.length ? <View onLayout={(e) => (tabsY.current = e.nativeEvent.layout.y)}>{tabs}</View> : <NoProducts />}
          </>
        }
        renderSectionHeader={({ section }) => (
          <View
            collapsable={false}
            ref={(view) => {
              if (view) titles.current.set(section.id, view);
              else titles.current.delete(section.id);
            }}
            onLayout={() => measureTitle(section.id)}
          >
            <SectionTitle title={section.name} />
          </View>
        )}
        renderItem={({ item }) => <ProductRow product={item} actions={actions} />}
      />
      {renderTopBar(solid && pinned ? tabs : null)}
      <CategoriesSheet
        visible={sheetOpen}
        title={store.name}
        categories={sections.map((c) => ({ id: c.id, name: c.name, count: c.products.length }))}
        active={active}
        onPick={(id) => {
          setSheetOpen(false);
          goTo(id);
        }}
        onClose={() => setSheetOpen(false)}
      />
    </>
  );
}

/** The market layout's "العروض" (§8.4): its discounted products side by side; "عرض الكل" opens them as one grid. */
function Deals({ store, actions }: { store: StorePage; actions: ProductActions }) {
  const styles = useStyles();
  const t = useT();
  // The first few only: a market can discount thousands; "عرض الكل" opens them all (owner, 2026-12-20).
  const deals = store.categories.flatMap((c) => c.products).filter((p) => p.active && productSaving(p) > 0).slice(0, DEALS_ROW);
  if (!deals.length) return null;
  return (
    <View testID="store-deals" style={styles.deals}>
      <View style={styles.dealsHead}>
        <SectionTitle title={t('offers.deals')} bar={false} />
        <PressableScale accessibilityRole="button" accessibilityLabel={t('offers.seeAll')} onPress={() => router.push(`/store/${store.id}/products?offers=1` as Href)} hitSlop={8} style={styles.seeAll}>
          <AppText weight="semibold" style={styles.underline}>
            {t('offers.seeAll')}
          </AppText>
        </PressableScale>
      </View>
      <SideScroll showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dealsRow}>
        {deals.map((p) => (
          <ProductCard key={p.id} product={p} actions={actions} width={DEAL_WIDTH} />
        ))}
      </SideScroll>
    </View>
  );
}

const DEAL_WIDTH = 150;
/** How many discounted products the العروض row shows. */
const DEALS_ROW = 20;
/** lamha's "الأقسام": four pictures to a row. */
const GRID = 4;

/** The market layout's "الأقسام" (contract §8.4): main categories as pictures; each opens its page. */
function CategoryGrid({ store }: { store: StorePage }) {
  const styles = useStyles();
  const t = useT();
  const mains = store.categories.filter((c) => c.parentId === null);
  if (!mains.length) return <NoProducts />;
  const rows: Category[][] = [];
  for (let i = 0; i < mains.length; i += GRID) rows.push(mains.slice(i, i + GRID));
  return (
    <View>
      <SectionTitle title={t('store.categories')} bar={false} />
      <View style={styles.grid}>
        {rows.map((row) => (
          <View key={row[0]!.id} style={styles.gridRow}>
            {row.map((c) => (
              <CategoryTile key={c.id} storeId={store.id} category={c} />
            ))}
            {Array.from({ length: GRID - row.length }, (_, i) => (
              <View key={`gap${i}`} style={styles.tile} />
            ))}
          </View>
        ))}
      </View>
    </View>
  );
}

function CategoryTile({ storeId, category }: { storeId: number; category: Category }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const uri = mediaUrl(category.image);
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={category.name}
      onPress={() => router.push(`/store/${storeId}/category/${category.id}` as Href)}
      scaleTo={0.97}
      style={styles.tile}
    >
      <View style={styles.tileImage}>{uri ? <Image source={{ uri }} contentFit="cover" style={StyleSheet.absoluteFill} /> : <LayoutGrid size={32} color={colors.line} />}</View>
      <AppText weight="medium" size={12.5} numberOfLines={2} style={styles.center}>
        {category.name}
      </AppText>
    </PressableScale>
  );
}

const useStyles = createStyles(({ colors }) => ({
  screen: { flex: 1, backgroundColor: colors.paper },
  errorBox: { padding: spacing.lg, gap: spacing.md },
  skeletonRows: { padding: spacing.lg, gap: spacing.md },
  grid: { gap: spacing.md, paddingHorizontal: spacing.lg, paddingTop: spacing.sm },
  gridRow: { flexDirection: 'row', gap: 10 },
  tile: { flex: 1, gap: 6, alignItems: 'center' },
  tileImage: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: radius.lg,
    backgroundColor: colors.sheet,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  center: { textAlign: 'center' },
  deals: { gap: spacing.sm, marginBottom: spacing.lg },
  dealsHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingEnd: spacing.lg },
  dealsRow: { gap: spacing.md, paddingHorizontal: spacing.lg },
  underline: { textDecorationLine: 'underline' },
  // The same padding as SectionTitle's row, so the link sits level with "العروض" (it sat higher).
  seeAll: { paddingTop: spacing.xl, paddingBottom: spacing.sm },
}));
