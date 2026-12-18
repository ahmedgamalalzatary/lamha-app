import type { StorePage, StoreReview } from '@tawsela/shared';
import { Star } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { AppText } from '@/components/AppText';
import { BottomSheet } from '@/components/BottomSheet';
import { Button } from '@/components/Button';
import { errorMessage } from '@/core/api/error-message';
import { useSession } from '@/core/auth/session';
import { useT } from '@/core/i18n';
import { fontSizes, radius, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { useStoreReviews } from '../api/store';
import { ReportReview } from './ReportReview';
import { daysAgo } from '../store-info';

/**
 * "تقييمات <store>" (L2 #5, the lamha demo's reviews sheet): the average, how many ratings, a bar per number
 * of stars, then each written review with the first name, stars, words, its age and the admin's reply.
 */
export function ReviewsSheet({ store, visible, onClose }: { store: Pick<StorePage, 'id' | 'name' | 'rating' | 'ratingCount'>; visible: boolean; onClose: () => void }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  // Signed-in customers may report a review (S4); guests and staff read only.
  const canReport = useSession((s) => s.user?.role === 'customer');
  const reviews = useStoreReviews(store.id, visible);
  const pages = reviews.data?.pages ?? [];
  const bars = pages[0]?.bars ?? [0, 0, 0, 0, 0];
  const total = bars.reduce((a, b) => a + b, 0);
  const list = pages.flatMap((p) => p.reviews);
  return (
    <BottomSheet visible={visible} title={t('reviews.title', { name: store.name })} onClose={onClose} scroll>
      <View style={styles.summary}>
        <View style={styles.average}>
          <AppText weight="bold" size={40} style={styles.big}>
            {store.rating === null ? '–' : store.rating.toFixed(1)}
          </AppText>
          <AppText size={fontSizes.caption} color={colors.ink3}>
            {t('reviews.count', { count: store.ratingCount })}
          </AppText>
        </View>
        <View style={styles.bars}>
          {bars.map((n, i) => (
            <View key={i} style={styles.barRow}>
              <AppText size={12} color={colors.ink3} style={styles.level}>
                {String(5 - i)}
              </AppText>
              <View style={styles.track}>
                <View style={[styles.fill, { width: `${total ? (n / total) * 100 : 0}%` }]} />
              </View>
            </View>
          ))}
        </View>
      </View>
      <AppText size={fontSizes.caption} color={colors.ink3}>
        {t('reviews.note')}
      </AppText>
      {reviews.isPending ? (
        <ActivityIndicator color={colors.primaryIcon} style={styles.loading} />
      ) : reviews.isError ? (
        <View style={styles.error}>
          <AppText color={colors.dangerText}>{errorMessage(reviews.error)}</AppText>
          <Button label={t('common.retry')} variant="soft" size="sm" onPress={() => void reviews.refetch()} />
        </View>
      ) : list.length === 0 ? (
        <AppText color={colors.ink2} style={styles.empty}>
          {t('reviews.empty')}
        </AppText>
      ) : (
        <View style={styles.list}>
          {list.map((r) => (
            <Review key={r.id} review={r}>
              {canReport ? <ReportReview reviewId={r.id} author={r.name} /> : null}
            </Review>
          ))}
          {reviews.hasNextPage ? (
            <Button label={t('reviews.more')} variant="ghost" size="sm" loading={reviews.isFetchingNextPage} onPress={() => void reviews.fetchNextPage()} />
          ) : null}
        </View>
      )}
    </BottomSheet>
  );
}

/**
 * One review: the first name, the stars, the words, its age and "رد وصّل", the admin's reply. The
 * customer's report button goes under it (`children`); the partner's آراء العملاء (L10 #23) shows it read only.
 */
export function Review({ review, children }: { review: StoreReview; children?: ReactNode }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const days = daysAgo(review.createdAt);
  return (
    <View style={styles.review}>
      <View style={styles.reviewHead}>
        <AppText weight="semibold">{review.name || t('reviews.customer')}</AppText>
        <View accessible accessibilityLabel={t('reviews.stars', { n: review.stars })} style={styles.stars}>
          {[0, 1, 2, 3, 4].map((k) => (
            <Star key={k} size={14} color={k < review.stars ? colors.star : colors.starOff} fill={k < review.stars ? colors.marker : 'transparent'} />
          ))}
        </View>
      </View>
      <AppText color={colors.ink2}>{review.text}</AppText>
      <AppText size={12} color={colors.ink3}>
        {days === 0 ? t('reviews.today') : t('reviews.daysAgo', { n: days })}
      </AppText>
      {review.reply ? (
        <View style={styles.reply}>
          <AppText weight="semibold" size={fontSizes.caption}>
            {t('reviews.reply')}
          </AppText>
          <AppText size={fontSizes.caption} color={colors.ink2}>
            {review.reply}
          </AppText>
        </View>
      ) : null}
      {children}
    </View>
  );
}

const useStyles = createStyles(({ colors }) => ({
  summary: { flexDirection: 'row', alignItems: 'center', gap: spacing.xl, padding: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.paper },
  average: { alignItems: 'center' },
  big: { lineHeight: 48 },
  bars: { flex: 1, gap: 6 },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  level: { width: 12 },
  track: { flex: 1, height: 6, borderRadius: 3, backgroundColor: colors.line, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3, backgroundColor: colors.star },
  loading: { paddingVertical: spacing.xl },
  error: { gap: spacing.sm, paddingVertical: spacing.lg, alignItems: 'flex-start' },
  empty: { paddingVertical: spacing.xl, textAlign: 'center' },
  list: { paddingBottom: spacing.lg },
  review: { gap: spacing.xs, paddingVertical: spacing.lg, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  reviewHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  stars: { flexDirection: 'row', gap: 1 },
  reply: { marginTop: spacing.xs, gap: 2, padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.paper, borderStartWidth: 3, borderStartColor: colors.primaryIcon },
}));
