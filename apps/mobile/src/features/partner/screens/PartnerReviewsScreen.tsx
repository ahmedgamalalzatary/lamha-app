import { REVIEW_REPLY, type StoreReview } from '@tawsela/shared';
import { MessageSquareText, Star } from 'lucide-react-native';
import { useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText } from '@/components/AppText';
import { BottomSheet } from '@/components/BottomSheet';
import { Button } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { PressableScale } from '@/components/PressableScale';
import { Skeleton } from '@/components/Skeleton';
import { toast } from '@/components/Toast';
import { TopBar } from '@/components/TopBar';
import { errorMessage } from '@/core/api/error-message';
import { useT, useTextStart } from '@/core/i18n';
import { colors, fonts, fontSizes, radius, shadows, spacing } from '@/core/theme';
import { Review } from '@/features/store/components/ReviewsSheet';
import { usePartnerReviews, usePartnerStore, useReplyReview } from '../api/partner';

/**
 * آراء العملاء (L10 #23, the reviews card of lamha's p04): the store's stars, then each review with words,
 * newest first, and under it "ردك: …" with عدّل الرد, or "رد على التقييم". The sheet "ردك على العميل"
 * posts it; everyone sees it under the review on the store page. The rest of p04 (reports) is التقارير (D4, PartnerReportsScreen).
 */
export function PartnerReviewsScreen() {
  const t = useT();
  const store = usePartnerStore();
  const reviews = usePartnerReviews();
  const [replying, setReplying] = useState<StoreReview | null>(null);

  return (
    <SafeAreaView edges={['top']} style={styles.screen}>
      <TopBar title={t('partner.reviews')} subtitle={store.data?.name} />
      {reviews.isPending ? (
        <View style={styles.list}>
          <Skeleton style={styles.skeleton} />
        </View>
      ) : reviews.isError ? (
        <View style={styles.list}>
          <AppText color={colors.danger}>{errorMessage(reviews.error)}</AppText>
          <Button label={t('common.retry')} variant="secondary" onPress={() => void reviews.refetch()} />
        </View>
      ) : reviews.data.reviews.length === 0 ? (
        <EmptyState icon={MessageSquareText} title={t('reviews.empty')} />
      ) : (
        <ScrollView
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={reviews.isRefetching} onRefresh={() => void reviews.refetch()} />}
        >
          <View style={styles.card}>
            <View style={styles.head}>
              <AppText weight="semibold" size={15}>
                {t('partner.reviews')}
              </AppText>
              {store.data?.rating != null ? (
                <View style={styles.stars}>
                  <Star size={16} color={colors.star} fill={colors.marker} />
                  <AppText weight="semibold">{store.data.rating.toFixed(1)}</AppText>
                </View>
              ) : null}
            </View>
            {reviews.data.reviews.map((r) => (
              <Review key={r.id} review={r} replyLabel={t('partner.yourReply')}>
                <PressableScale accessibilityRole="button" accessibilityLabel={t(r.reply ? 'partner.editReply' : 'partner.replyButton')} onPress={() => setReplying(r)} style={styles.replyButton}>
                  <AppText weight="medium" size={13.5} color={colors.primary}>
                    {t(r.reply ? 'partner.editReply' : 'partner.replyButton')}
                  </AppText>
                </PressableScale>
              </Review>
            ))}
          </View>
        </ScrollView>
      )}
      <ReplySheet review={replying} onClose={() => setReplying(null)} />
    </SafeAreaView>
  );
}

function ReplySheet({ review, onClose }: { review: StoreReview | null; onClose: () => void }) {
  const t = useT();
  const textAlign = useTextStart();
  const reply = useReplyReview();
  const [typed, setTyped] = useState<{ id: number; text: string } | null>(null);
  const text = review && typed?.id === review.id ? typed.text : (review?.reply ?? '');
  const ready = text.trim().length >= REVIEW_REPLY.min && text.trim().length <= REVIEW_REPLY.max;
  const close = () => {
    setTyped(null);
    reply.reset();
    onClose();
  };
  return (
    <BottomSheet visible={review !== null} title={t('partner.replyTitle')} description={t('partner.replyNote')} onClose={close}>
      {review ? (
        <View style={styles.sheet}>
          <TextInput
            accessibilityLabel={t('partner.replyTitle')}
            value={text}
            onChangeText={(v) => setTyped({ id: review.id, text: v })}
            placeholder={t('partner.replyPlaceholder')}
            placeholderTextColor={colors.ink3}
            maxLength={REVIEW_REPLY.max}
            multiline
            autoFocus
            style={[styles.input, { textAlign }]}
          />
          {reply.error ? (
            <AppText accessibilityRole="alert" color={colors.danger}>
              {errorMessage(reply.error)}
            </AppText>
          ) : null}
          <Button
            label={t('partner.publishReply')}
            size="lg"
            disabled={!ready}
            loading={reply.isPending}
            onPress={() =>
              reply.mutate(
                { reviewId: review.id, reply: text.trim() },
                {
                  onSuccess: () => {
                    toast.show(t('partner.replyPublished'), 'success');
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

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  list: { padding: spacing.lg, gap: spacing.md },
  skeleton: { height: 240, borderRadius: radius.card },
  card: { backgroundColor: colors.sheet, borderRadius: radius.lg + 4, paddingHorizontal: spacing.lg, paddingTop: spacing.lg, ...shadows.sheet },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  stars: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  replyButton: { alignSelf: 'flex-start', paddingVertical: spacing.xs },
  sheet: { gap: spacing.lg, paddingBottom: spacing.md },
  input: {
    minHeight: 110,
    borderRadius: radius.lg + 4,
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.line,
    padding: spacing.md,
    fontFamily: fonts.regular,
    fontSize: fontSizes.body + 1,
    color: colors.ink,
    textAlignVertical: 'top',
  },
});
