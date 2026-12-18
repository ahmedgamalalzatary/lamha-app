import { useQueryClient } from '@tanstack/react-query';
import { isBadRating, type RatingTag, ratingProblem, ratingTagLabel, ratingTags, ratingWord, RATING_TEXT_LIMIT } from '@tawsela/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { Info, Star, X } from 'lucide-react-native';
import { useState } from 'react';
import { ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { PressableScale } from '@/components/PressableScale';
import { StoreLogo } from '@/components/StoreLogo';
import { toast } from '@/components/Toast';
import { mediaUrl } from '@/core/api/client';
import { errorMessage } from '@/core/api/error-message';
import { useStillHere } from '@/core/hooks/useStillHere';
import { useLocale, useT, useTextStart } from '@/core/i18n';
import { fonts, fontSizes, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { ordersKey, useMyOrder } from '@/features/orders/api/orders';
import { supportApi } from '../api/support';

/**
 * The rating screen (contract §8.8) in lamha's look (L4, the rate sheet): ✕, the store's logo, "كيف كان
 * طلبك من <store>؟" with "تقييمك بيساعد الناس في الفيوم تختار صح.", five gold stars with their word. 1 to
 * 3 stars asks "ما هي المشكلة التي واجهتها مع طلبك؟" with Tawsilty's chips in red and the hint until one
 * is picked [Owner: 1-3 is bad]; 4 and 5 ask "إيه اللي عجبك؟" with lamha's good chips in green.
 * "أخبرنا المزيد" is always there; "ابعت التقييم" stays grey until the rating is complete.
 */
export function RatingScreen() {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const locale = useLocale();
  const textStart = useTextStart();
  const queries = useQueryClient();
  const { id, from } = useLocalSearchParams<{ id: string; from?: string }>();
  const orderId = Number(id);
  const order = useMyOrder(orderId);
  const [stars, setStars] = useState(0);
  const [tags, setTags] = useState<RatingTag[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const stillHere = useStillHere();

  const input = { stars, tags, text };
  const ready = stars > 0 && ratingProblem(input) === null;
  const store = order.data?.store;
  const bad = stars > 0 && isBadRating(stars);

  const close = () => {
    // ✕ on the popup: not asked again for this order.
    if (from === 'prompt') void supportApi.skip(orderId).catch(() => undefined);
    router.back();
  };

  const pick = (n: number) => {
    setStars(n);
    // Chips of the other kind go when the stars cross between bad and good.
    if (isBadRating(n) !== isBadRating(stars || n)) setTags([]);
  };

  async function send() {
    setBusy(true);
    try {
      await supportApi.rate(orderId, { stars, tags, text: text.trim() });
      void queries.invalidateQueries({ queryKey: ordersKey });
      toast.show(t('rating.thanks'));
      if (stillHere()) router.back();
    } catch (e) {
      if (stillHere()) toast.show(errorMessage(e), 'error');
    } finally {
      if (stillHere()) setBusy(false);
    }
  }

  return (
    <SafeAreaView edges={['bottom']} style={styles.screen}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <SafeAreaView edges={['top']} style={styles.top}>
          <PressableScale accessibilityRole="button" accessibilityLabel={t('common.close')} onPress={close} scaleTo={0.9} style={styles.close}>
            <X size={20} color={colors.ink2} />
          </PressableScale>
          {store ? <StoreLogo name={store.name} logo={mediaUrl(store.logo)} size={72} /> : null}
          <AppText accessibilityRole="header" weight="bold" size={fontSizes.screenTitle - 2} style={styles.question}>
            {store ? t('rating.question', { store: store.name }) : ''}
          </AppText>
          <AppText color={colors.ink2} style={styles.question}>
            {t('rating.description')}
          </AppText>
          <View style={styles.stars}>
            {[1, 2, 3, 4, 5].map((n) => (
              <PressableScale
                key={n}
                accessibilityRole="button"
                accessibilityLabel={t('rating.star', { count: n })}
                accessibilityState={{ selected: n === stars }}
                onPress={() => pick(n)}
                scaleTo={0.85}
              >
                <Star size={42} color={n <= stars ? colors.star : colors.starOff} fill={n <= stars ? colors.star : 'transparent'} strokeWidth={1.6} />
              </PressableScale>
            ))}
          </View>
          <AppText size={fontSizes.body} weight="medium" color={colors.ink2} style={styles.word}>
            {stars ? ratingWord(stars, locale) : ' '}
          </AppText>
        </SafeAreaView>

        {stars ? (
          <View style={styles.body}>
            <AppText weight="bold" size={fontSizes.listTitle}>
              {bad ? t('rating.problem') : t('rating.liked')}
            </AppText>
            <View style={styles.chips}>
              {ratingTags(stars).map((tag) => {
                const on = tags.includes(tag);
                return (
                  <PressableScale
                    key={tag}
                    accessibilityRole="checkbox"
                    accessibilityLabel={ratingTagLabel(tag, locale)}
                    accessibilityState={{ checked: on }}
                    onPress={() => setTags(on ? tags.filter((x) => x !== tag) : [...tags, tag])}
                    style={[styles.chip, on && (bad ? styles.chipBad : styles.chipGood)]}
                  >
                    <AppText size={fontSizes.body} color={on ? (bad ? colors.dangerText : colors.successText) : colors.ink}>
                      {ratingTagLabel(tag, locale)}
                    </AppText>
                  </PressableScale>
                );
              })}
            </View>
            {bad && tags.length === 0 ? (
              <View style={styles.hint}>
                <Info size={16} color={colors.dangerText} />
                <AppText size={13} color={colors.dangerText}>
                  {t('rating.pickReason')}
                </AppText>
              </View>
            ) : null}
            <AppText weight="bold" size={fontSizes.listTitle} style={styles.more}>
              {t('rating.tellMore')}
            </AppText>
            <TextInput
              accessibilityLabel={t('rating.tellMore')}
              placeholder={t(bad ? 'rating.textBad' : 'rating.textGood')}
              placeholderTextColor={colors.ink3}
              value={text}
              onChangeText={setText}
              maxLength={RATING_TEXT_LIMIT}
              multiline
              style={[styles.input, { textAlign: textStart }]}
            />
          </View>
        ) : null}
      </ScrollView>
      <View style={styles.footer}>
        <Button label={t('rating.done')} size="lg" disabled={!ready} loading={busy} onPress={() => void send()} />
      </View>
    </SafeAreaView>
  );
}

const useStyles = createStyles(({ colors, shadows }) => ({
  screen: { flex: 1, backgroundColor: colors.paper },
  scroll: { padding: spacing.lg, paddingBottom: spacing.xl, gap: spacing.lg },
  top: { backgroundColor: colors.sheet, borderRadius: 18, alignItems: 'center', padding: spacing.xl, paddingTop: spacing.md, gap: spacing.md, ...shadows.sheet },
  close: { alignSelf: 'flex-start', width: 36, height: 36, borderRadius: 18, backgroundColor: colors.paper, alignItems: 'center', justifyContent: 'center' },
  question: { textAlign: 'center' },
  // The first star on the reading start (right in Arabic).
  stars: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm },
  word: { textAlign: 'center' },
  body: { backgroundColor: colors.sheet, borderRadius: 18, padding: spacing.xl, gap: spacing.md, ...shadows.sheet },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: { borderWidth: 1, borderColor: colors.line, borderRadius: 999, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  chipBad: { borderColor: colors.dangerText, backgroundColor: colors.danger50 },
  chipGood: { borderColor: colors.successText, backgroundColor: colors.success50 },
  hint: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  more: { marginTop: spacing.sm },
  input: {
    minHeight: 96,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 16,
    backgroundColor: colors.paper,
    padding: spacing.md,
    fontFamily: fonts.regular,
    fontSize: fontSizes.listTitle - 1,
    color: colors.ink,
    textAlignVertical: 'top',
  },
  footer: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md, backgroundColor: colors.paper },
}));
