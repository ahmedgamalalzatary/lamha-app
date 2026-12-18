import { MessageSquareText, Star } from 'lucide-react-native';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PullToRefresh } from '@/components/PullToRefresh';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { Skeleton } from '@/components/Skeleton';
import { TopBar } from '@/components/TopBar';
import { errorMessage } from '@/core/api/error-message';
import { useT } from '@/core/i18n';
import { radius, spacing } from '@/core/theme';
import { createStyles, useTheme } from '@/core/theme-mode';
import { Review } from '@/features/store/components/ReviewsSheet';
import { usePartnerReviews, usePartnerStore } from '../api/partner';

/**
 * آراء العملاء (L10 #23, the reviews card of lamha's p04): the store's stars, then each review with words,
 * newest first, with "رد وصّل" under it as the store page shows it. Read only: the admin replies from the
 * dashboard, and the store owner tells the admin about a problem [Owner, 2026-12-03]. The rest of p04
 * (reports) is التقارير (D4, PartnerReportsScreen).
 */
export function PartnerReviewsScreen() {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useT();
  const store = usePartnerStore();
  const reviews = usePartnerReviews();

  return (
    <SafeAreaView edges={['top']} style={styles.screen}>
      <TopBar title={t('partner.reviews')} subtitle={store.data?.name} />
      {reviews.isPending ? (
        <View style={styles.list}>
          <Skeleton style={styles.skeleton} />
        </View>
      ) : reviews.isError ? (
        <View style={styles.list}>
          <AppText color={colors.dangerText}>{errorMessage(reviews.error)}</AppText>
          <Button label={t('common.retry')} variant="secondary" onPress={() => void reviews.refetch()} />
        </View>
      ) : reviews.data.reviews.length === 0 ? (
        <EmptyState icon={MessageSquareText} title={t('reviews.empty')} />
      ) : (
        <ScrollView
          contentContainerStyle={styles.list}
          refreshControl={<PullToRefresh refreshing={reviews.isRefetching} onRefresh={() => void reviews.refetch()} />}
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
              <Review key={r.id} review={r} />
            ))}
          </View>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const useStyles = createStyles(({ colors, shadows }) => ({
  screen: { flex: 1, backgroundColor: colors.paper },
  list: { padding: spacing.lg, gap: spacing.md },
  skeleton: { height: 240, borderRadius: radius.card },
  card: { backgroundColor: colors.sheet, borderRadius: radius.lg + 4, paddingHorizontal: spacing.lg, paddingTop: spacing.lg, ...shadows.sheet },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  stars: { flexDirection: 'row', alignItems: 'center', gap: 4 },
}));
