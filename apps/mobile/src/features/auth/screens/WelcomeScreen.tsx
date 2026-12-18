import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Bike, type LucideIcon, Pill, ShoppingBasket, UtensilsCrossed } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Marked } from '@/components/Marked';
import { Leader, Perforation, Receipt, ReceiptRow } from '@/components/Receipt';
import { type TranslationKey, useLocale, useT } from '@/core/i18n';
import { useOnboarding } from '@/core/onboarding';
import { radius, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { formatMoney } from '@tawsela/shared';
// The owner's logo (docs/brand/logo.png), on a transparent background.
import LOGO from '../../../../assets/images/logo.png';

const SLIDES: { title: TranslationKey; body: TranslationKey; art: () => React.JSX.Element }[] = [
  { title: 'intro.billTitle', body: 'intro.billBody', art: BillArt },
  { title: 'intro.allTitle', body: 'intro.allBody', art: AllArt },
];

/**
 * The first launch (L8 #17, lamha c01): two slides with the logo and "تخطي" on top, a picture, a big
 * title and a line, then the dots and "التالي" / "يلا نبدأ". Leaving them opens "أهلاً بيك" (the phone
 * step), and they are not shown again on this phone. [Owner, 2026-11-29] lamha's second slide (cancel
 * or edit before the store confirms) is left out: Tawsela has no cancel.
 */
export function WelcomeScreen() {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const seeIntro = useOnboarding((s) => s.seeIntro);
  const [slide, setSlide] = useState(0);
  const last = slide === SLIDES.length - 1;
  const done = () => {
    seeIntro();
    router.replace('/sign-in');
  };
  const { title, body, art: Art } = SLIDES[slide]!;

  return (
    <SafeAreaView edges={['top', 'bottom']} style={styles.screen}>
      <View style={styles.top}>
        <Image source={LOGO} contentFit="contain" style={styles.logo} accessible accessibilityRole="image" accessibilityLabel={t('app.name')} accessibilityIgnoresInvertColors />
        <Pressable accessibilityRole="button" hitSlop={10} onPress={done}>
          <AppText color={colors.ink2}>{t('intro.skip')}</AppText>
        </Pressable>
      </View>
      <View style={styles.art}>
        <Art />
      </View>
      <View style={styles.text}>
        <AppText accessibilityRole="header" weight="bold" size={26}>
          {t(title)}
        </AppText>
        <AppText size={15.5} color={colors.ink2} style={styles.body}>
          {t(body)}
        </AppText>
      </View>
      <View style={styles.bottom}>
        <View style={styles.dots} accessibilityLabel={t('intro.position', { n: slide + 1, of: SLIDES.length })}>
          {SLIDES.map((_, i) => (
            <View key={i} style={[styles.dot, i === slide && styles.dotOn]} />
          ))}
        </View>
        <Button label={last ? t('intro.start') : t('intro.next')} onPress={() => (last ? done() : setSlide(slide + 1))} style={styles.next} />
      </View>
    </SafeAreaView>
  );
}

/** "اللي تشوفه هو اللي تدفعه": a small receipt where every pound shows. */
function BillArt() {
  const styles = useStyles();
  const t = useT();
  const locale = useLocale();
  return (
    <View style={styles.bill}>
      <Receipt>
        <ReceiptRow label={t('intro.billLine')} amount={170} />
        <ReceiptRow label={t('orders.deliveryFee')} struck={15} value={t('stores.free')} tone="success" />
        <Perforation />
        <View style={styles.totalRow}>
          <Marked>
            <AppText weight="bold">{t('orders.grandTotal')}</AppText>
          </Marked>
          <Leader />
          <AppText weight="bold">{formatMoney(170, locale)}</AppText>
        </View>
      </Receipt>
    </View>
  );
}

/** "كل الفيوم في مكان واحد": the four things the app brings. */
function AllArt() {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const tiles: [LucideIcon, TranslationKey][] = [
    [UtensilsCrossed, 'intro.restaurants'],
    [ShoppingBasket, 'intro.markets'],
    [Pill, 'intro.pharmacies'],
    [Bike, 'intro.send'],
  ];
  return (
    <View style={styles.grid}>
      {tiles.map(([Icon, label]) => (
        <View key={label} style={styles.tile}>
          <Icon size={30} color={colors.primaryIcon} strokeWidth={1.6} />
          <AppText size={14} color={colors.ink2}>
            {t(label)}
          </AppText>
        </View>
      ))}
    </View>
  );
}

const useStyles = createStyles(({ colors, shadows }) => ({
  screen: { flex: 1, backgroundColor: colors.paper, paddingHorizontal: spacing.xl },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: spacing.md },
  logo: { width: 92, height: 50 },
  art: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  bill: { width: 260 },
  totalRow: { flexDirection: 'row', alignItems: 'center' },
  grid: { width: 260, flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  tile: { width: 124, height: 110, alignItems: 'center', justifyContent: 'center', gap: spacing.sm, borderRadius: radius.lg, backgroundColor: colors.sheet, ...shadows.sheet },
  text: { paddingBottom: spacing.xxl },
  body: { marginTop: spacing.md, lineHeight: 26 },
  bottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingBottom: spacing.lg },
  dots: { flexDirection: 'row', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.line },
  dotOn: { width: 32, backgroundColor: colors.primary },
  next: { minWidth: 120 },
}));
