import { cardCustomizable, type HomeBanner, type Product, type RailItem, type RailProduct } from '@tawsela/shared';
import { Image } from 'expo-image';
import { type Href, router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { AppText } from '@/components/AppText';
import { PressableScale } from '@/components/PressableScale';
import { SideScroll, type SideScrollHandle } from '@/components/SideScroll';
import { mediaUrl } from '@/core/api/client';
import { useT } from '@/core/i18n';
import { fontSizes, radius, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { toast } from '@/components/Toast';
import { errorMessage } from '@/core/api/error-message';
import { ProductCard, type ProductActions } from '@/features/store/components/ProductItems';
import { fetchProduct } from '@/features/store/api/store';
import { ProductSheet } from '@/features/store/components/ProductSheet';
import { useProductTaps } from '@/features/store/hooks/useProductTaps';

/** Slides change by themselves this often. */
const SLIDE_MS = 4000;
const RAIL_CARD = 140;

/** Where a banner goes: its store page, or the store's products as one grid (the mart banner). */
const open = (b: HomeBanner) => router.push((b.opens === 'products' ? `/store/${b.store.id}/products` : `/store/${b.store.id}`) as Href);

function BannerImage({ banner, height }: { banner: HomeBanner; height: number }) {
  const styles = useStyles();
  const uri = mediaUrl(banner.image);
  return (
    <PressableScale accessibilityRole="button" accessibilityLabel={banner.store.name} onPress={() => open(banner)} scaleTo={0.98} style={[styles.image, { height }]}>
      {uri ? <Image source={{ uri }} contentFit="cover" style={StyleSheet.absoluteFill} transition={150} /> : null}
    </PressableScale>
  );
}

/**
 * "العروض اللي تستاهل تجربها دلوقتي…" (lamha):
 * the admin's banners sliding by themselves, with dots; each opens its store (§8.2).
 */
export function BannerCarousel({ banners, title }: { banners: HomeBanner[]; /** H3: the admin's heading; null keeps ours. */ title: string | null }) {
  const styles = useStyles();
  const t = useT();
  const { width } = useWindowDimensions();
  const slide = width - spacing.lg * 2;
  const scroll = useRef<SideScrollHandle>(null);
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (banners.length < 2) return;
    const id = setInterval(() => {
      setIndex((i) => {
        const next = (i + 1) % banners.length;
        scroll.current?.scrollFromStart(next * (slide + spacing.md));
        return next;
      });
    }, SLIDE_MS);
    return () => clearInterval(id);
  }, [banners.length, slide]);

  if (!banners.length) return null;
  const onSettle = (fromStart: number) => setIndex(Math.round(fromStart / (slide + spacing.md)));

  return (
    <View style={styles.section}>
      <AppText accessibilityRole="header" weight="bold" size={fontSizes.sectionTitle} style={styles.title}>
        {title ?? t('home.banners')}
      </AppText>
      <SideScroll
        ref={scroll}
        showsHorizontalScrollIndicator={false}
        snapToInterval={slide + spacing.md}
        decelerationRate="fast"
        onSettle={onSettle}
        contentContainerStyle={styles.row}
      >
        {banners.map((b) => (
          <View key={b.id} style={{ width: slide }}>
            <BannerImage banner={b} height={slide * 0.62} />
          </View>
        ))}
      </SideScroll>
      {banners.length > 1 ? (
        <View style={styles.dots}>
          {banners.map((b, i) => (
            <View key={b.id} style={[styles.dot, i === index && styles.dotOn]} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

/**
 * A rail (§8.2 "a banner that opens the mart directly, with a row of its products"): the banner opens
 * the store's products as one grid; its products sit under it with their "+" buttons. H4: the admin may
 * give it a heading and a line under it, and pick products from any stores (Tawsilty's "فطارك جاهز علي
 * ذوقك ❤️"); each card then shows its store's logo and its sticker, and "+" adds to that store's cart.
 */
export function BannerRail({ banner }: { banner: HomeBanner }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const { width } = useWindowDimensions();
  return (
    <View testID="banner-rail" style={styles.section}>
      {banner.title ? (
        <View style={styles.title}>
          <AppText accessibilityRole="header" weight="bold" size={fontSizes.sectionTitle}>
            {banner.title}
          </AppText>
          {banner.subtitle ? (
            <AppText size={fontSizes.caption} color={colors.primaryText}>
              {banner.subtitle}
            </AppText>
          ) : null}
        </View>
      ) : null}
      <View style={styles.title}>
        <BannerImage banner={banner} height={(width - spacing.lg * 2) * 0.4} />
      </View>
      {banner.items.length ? (
        <SideScroll showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
          {banner.items.map((item) => (
            <RailCard key={item.product.id} item={item} />
          ))}
        </SideScroll>
      ) : null}
    </View>
  );
}

/**
 * One product on a rail, with its own store's cart and product sheet (H4). The card is short (load test
 * v5, problem 4): opening it, or "‹" on one with choices, loads the whole product; "+" on a simple one
 * adds it at once.
 */
function RailCard({ item }: { item: RailItem }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const client = useQueryClient();
  const { cart, sheet, setSheet } = useProductTaps(item.store.id);
  const logo = mediaUrl(item.store.logo);
  const open = (p: RailProduct) =>
    void fetchProduct(client, p.id)
      .then(setSheet)
      .catch((e: unknown) => toast.show(errorMessage(e), 'error'));
  const actions: ProductActions<RailProduct> = {
    open,
    add: (p) => {
      if (cardCustomizable(p)) open(p);
      else void cart.add({ product: { id: p.id, price: p.price, optionGroups: [], ingredients: [] }, optionIds: [], removedIngredientIds: [], quantity: 1 }).catch((e: unknown) => toast.show(errorMessage(e), 'error'));
    },
    countOf: cart.countOf,
  };
  // "تُطلب معًا" needs whole products: on a rail the sheet shows the product alone.
  const menu: Product[] = [];
  return (
    <View>
      <ProductCard product={item.product} actions={actions} width={RAIL_CARD} />
      {item.sticker ? (
        <View pointerEvents="none" style={styles.sticker}>
          <AppText color={colors.onMarker} weight="semibold" size={11} numberOfLines={1}>
            {item.sticker}
          </AppText>
        </View>
      ) : null}
      {logo ? (
        <View pointerEvents="none" style={styles.logo}>
          <Image source={{ uri: logo }} contentFit="cover" style={StyleSheet.absoluteFill} accessible={false} />
        </View>
      ) : null}
      <ProductSheet product={sheet} menu={menu} countOf={cart.countOf} onAdd={cart.add} onOpen={setSheet} onClose={() => setSheet(null)} />
    </View>
  );
}

const useStyles = createStyles(({ colors }) => ({
  section: { gap: spacing.md },
  title: { paddingHorizontal: spacing.lg },
  sticker: { position: 'absolute', top: spacing.xs, start: spacing.xs, maxWidth: RAIL_CARD - 40, borderRadius: radius.sm, backgroundColor: colors.marker, paddingHorizontal: 6, paddingVertical: 2 },
  logo: { position: 'absolute', top: spacing.xs, end: spacing.xs, width: 28, height: 28, borderRadius: radius.sm, overflow: 'hidden', borderWidth: 1, borderColor: colors.line, backgroundColor: colors.sheet },
  row: { gap: spacing.md, paddingHorizontal: spacing.lg },
  image: { width: '100%', borderRadius: 20, backgroundColor: colors.primary50, overflow: 'hidden' },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: spacing.xs },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.leader },
  dotOn: { width: 18, backgroundColor: colors.primary },
}));
