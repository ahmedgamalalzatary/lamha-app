import type { HomeTexts, OfferKind } from '@tawsela/shared';
import { LinearGradient } from 'expo-linear-gradient';
import { type Href, router } from 'expo-router';
import { type LucideIcon, Percent, Sparkles, Ticket, Truck } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { AppText } from '@/components/AppText';
import { Photo } from '@/components/Photo';
import { mediaUrl } from '@/core/api/client';
import { PressableScale } from '@/components/PressableScale';
import { Section } from '@/components/Section';
import { SideScroll } from '@/components/SideScroll';
import { useT } from '@/core/i18n';
import { colors, spacing } from '@/core/theme';

const TILES: { kind: OfferKind; icon: LucideIcon; from: string; to: string }[] = [
  { kind: 'discounts', icon: Sparkles, from: colors.primary, to: colors.primary700 },
  { kind: 'coupons', icon: Ticket, from: colors.cocoa, to: colors.cocoa700 },
  { kind: 'delivery', icon: Truck, from: colors.success, to: colors.success700 },
];

/**
 * "العروض والكوبونات" (lamha's tiles): عروض حصرية لك · استخدم كوبون · عروض التوصيل on pen, cocoa and green
 * gradients with a faint icon and a % mark, each opening the offers screen on its tab (§8.10). H3: the admin
 * may set the heading and each tile's title and picture; a picture fills the tile, under its title.
 */
export function OfferTiles({ texts }: { texts: HomeTexts }) {
  const t = useT();
  return (
    <Section title={texts.offersTitle ?? t('offers.section')} style={styles.section}>
      <SideScroll showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {TILES.map(({ kind, icon: Icon, from, to }) => {
          const { title, image } = texts.offerTiles[kind];
          const label = title ?? t(`offers.tile.${kind}`);
          return (
            <PressableScale key={kind} accessibilityRole="button" accessibilityLabel={label} onPress={() => router.push(`/offers?kind=${kind}` as Href)}>
              {image ? (
                <View style={styles.tile}>
                  <Photo uri={mediaUrl(image)} style={StyleSheet.absoluteFill} />
                  <LinearGradient colors={[colors.pillDark, colors.bgClear]} style={styles.scrim} />
                  <AppText weight="bold" size={16} color={colors.sheet}>
                    {label}
                  </AppText>
                </View>
              ) : (
                <LinearGradient colors={[from, to]} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} style={styles.tile}>
                  <AppText weight="bold" size={16} color={colors.sheet}>
                    {label}
                  </AppText>
                  <Icon size={48} color={colors.sheet} strokeWidth={1.5} style={styles.icon} />
                  <Percent size={64} color={colors.sheet} style={styles.percent} />
                </LinearGradient>
              )}
            </PressableScale>
          );
        })}
      </SideScroll>
    </Section>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: 0 },
  row: { gap: spacing.md, paddingHorizontal: spacing.lg, paddingBottom: spacing.xs },
  tile: { width: 132, height: 120, borderRadius: 18, padding: spacing.md, overflow: 'hidden' },
  icon: { position: 'absolute', bottom: spacing.sm, start: spacing.sm, opacity: 0.3 },
  percent: { position: 'absolute', bottom: -12, end: -12, opacity: 0.15 },
  scrim: { position: 'absolute', top: 0, start: 0, end: 0, height: 64 },
});
