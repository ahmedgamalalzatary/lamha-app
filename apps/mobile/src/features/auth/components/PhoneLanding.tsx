import type { HomeScreen } from '@tawsela/shared';
import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Phone } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText } from '@/components/AppText';
import { PressableScale } from '@/components/PressableScale';
import { api, mediaUrl } from '@/core/api/client';
import { useT } from '@/core/i18n';
import { radius, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';

const COLUMNS = 3;
const PER_COLUMN = 4;
/** The middle column sits higher than the side ones, like a wall of cards. */
const OFFSETS = [24, -56, 24];

/**
 * The phone step's first look (owner's reference, image 51, 2026-12-20): a wall of the app's own pictures
 * (the home tiles, from the public home) fading into the page, and a white card at the bottom with the
 * name, a line, and "كمّل برقم الموبايل", which opens the phone field. Under it: Google and Apple, browsing
 * without an account, and the terms. Without the pictures (offline) the wall shows its coloured cards only.
 */
export function PhoneLanding({ onPhone, below }: { onPhone: () => void; below: ReactNode }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const { width } = useWindowDimensions();
  const home = useQuery({ queryKey: ['landing-pictures'], queryFn: () => api<HomeScreen>('/catalog/home'), staleTime: Infinity, retry: false });
  const pictures = (home.data?.tiles ?? []).map((tile) => mediaUrl(tile.image)).filter((u): u is string => !!u);
  const tints = [colors.primary50, colors.violet50, colors.success50, colors.voucher50, colors.danger50];
  const tileWidth = (width - spacing.md * (COLUMNS - 1)) / 2.4;

  return (
    <View style={styles.screen}>
      <View style={styles.wall} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {OFFSETS.map((offset, col) => (
          <View key={col} style={[styles.column, { width: tileWidth, marginTop: offset }]}>
            {Array.from({ length: PER_COLUMN }, (_, row) => {
              const n = col * PER_COLUMN + row;
              const uri = pictures.length ? pictures[n % pictures.length] : undefined;
              return (
                <View key={row} style={[styles.tile, { height: tileWidth * 1.35, backgroundColor: tints[n % tints.length] }]}>
                  {uri ? <Image source={{ uri }} contentFit="cover" style={styles.picture} /> : null}
                </View>
              );
            })}
          </View>
        ))}
        <LinearGradient colors={[colors.paperClear, colors.paper]} locations={[0.35, 0.8]} style={styles.fade} />
      </View>

      <SafeAreaView edges={['bottom']} style={styles.bottom}>
        <View style={styles.card}>
          <AppText weight="bold" size={34} color={colors.primaryText} style={styles.center}>
            {t('app.name')}
          </AppText>
          <AppText accessibilityRole="header" weight="bold" size={18} style={styles.center}>
            {t('intro.allTitle')}
          </AppText>
          <PressableScale accessibilityRole="button" accessibilityLabel={t('auth.phoneStep.withPhone')} onPress={onPhone} scaleTo={0.98} style={styles.phone}>
            <AppText weight="semibold" size={15.5}>
              {t('auth.phoneStep.withPhone')}
            </AppText>
            <Phone size={20} color={colors.ink} />
          </PressableScale>
          {below}
        </View>
      </SafeAreaView>
    </View>
  );
}

const useStyles = createStyles(({ colors, shadows }) => ({
  screen: { flex: 1, backgroundColor: colors.paper },
  wall: { ...absolute, flexDirection: 'row', justifyContent: 'center', gap: spacing.md, overflow: 'hidden' },
  column: { gap: spacing.md },
  tile: { borderRadius: radius.xl, overflow: 'hidden' },
  picture: { width: '100%', height: '100%' },
  fade: absolute,
  bottom: { flex: 1, justifyContent: 'flex-end', paddingHorizontal: spacing.lg, paddingBottom: spacing.lg },
  card: { gap: spacing.md, padding: spacing.xl, borderRadius: 28, backgroundColor: colors.sheet, ...shadows.sheet },
  center: { textAlign: 'center' },
  phone: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
    minHeight: 54,
    marginTop: spacing.sm,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.fieldBorder,
    backgroundColor: colors.paper,
  },
}));

const absolute = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 } as const;
