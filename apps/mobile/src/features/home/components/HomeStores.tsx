import { RATING_FLOORS, type StoreFilter, type StoreSort, STORE_SORTS } from '@tawsela/shared';
import { SearchX, Star } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { Section } from '@/components/Section';
import { errorMessage } from '@/core/api/error-message';
import { useT } from '@/core/i18n';
import { fontSizes, spacing } from '@/core/theme';
import { useTheme } from '@/core/theme-mode';
import { useStores } from '@/features/stores/api/stores';
import { FilterChips } from '@/features/stores/components/FilterChips';
import { RadioSheet } from '@/features/stores/components/RadioSheet';
import { StoreRow, StoreRowSkeleton } from '@/features/stores/components/StoreRow';

const NO_FLOOR = 0;

/**
 * H5 (lamha's "كل المطاعم"): every restaurant that delivers to the chosen address, with the store lists'
 * sort and filter chips and their sheets, as one home block the admin switches on.
 */
export function HomeStores() {
  const { colors } = useTheme();
  const t = useT();
  const [filter, setFilter] = useState<StoreFilter>({});
  const [sheet, setSheet] = useState<'sort' | 'rating' | null>(null);
  const stores = useStores({ vertical: 'restaurant', ...filter });
  const count = stores.data?.length ?? 0;

  return (
    <Section title={t('home.allStores')} style={styles.section}>
      <View style={styles.body}>
        <FilterChips filter={filter} onChange={setFilter} onSort={() => setSheet('sort')} onRating={() => setSheet('rating')} />
        {count ? (
          <AppText size={fontSizes.caption} color={colors.ink3} style={styles.count}>
            {t('stores.count', { count })}
          </AppText>
        ) : null}
        {stores.isPending ? (
          <>
            <StoreRowSkeleton />
            <StoreRowSkeleton />
          </>
        ) : count ? (
          (stores.data ?? []).map((s) => <StoreRow key={s.id} store={s} />)
        ) : stores.isSuccess ? (
          <EmptyState icon={SearchX} title={t('stores.emptyTitle')} message={t('stores.emptyText')} />
        ) : stores.isError ? (
          <View style={styles.error}>
            <AppText color={colors.dangerText}>{errorMessage(stores.error)}</AppText>
            <Button label={t('common.retry')} variant="secondary" onPress={() => void stores.refetch()} />
          </View>
        ) : null}
      </View>
      <RadioSheet<StoreSort>
        visible={sheet === 'sort'}
        title={t('stores.sort')}
        value={filter.sort ?? 'default'}
        options={STORE_SORTS.map((s) => ({ value: s, label: t(`stores.sort.${s}`) }))}
        onChange={(sort) => setFilter((f) => ({ ...f, sort: sort === 'default' ? undefined : sort }))}
        onClose={() => setSheet(null)}
      />
      <RadioSheet<number>
        visible={sheet === 'rating'}
        title={t('stores.rating')}
        value={filter.minRating ?? NO_FLOOR}
        options={[
          { value: NO_FLOOR, label: t('stores.ratingAll') },
          ...RATING_FLOORS.map((r) => ({ value: r, label: t('stores.ratingFloor', { value: r.toFixed(1) }), icon: Star })),
        ]}
        onChange={(r) => setFilter((f) => ({ ...f, minRating: r === NO_FLOOR ? undefined : r }))}
        onClose={() => setSheet(null)}
      />
    </Section>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: 0 },
  body: { gap: spacing.md },
  count: { paddingHorizontal: spacing.lg },
  error: { paddingHorizontal: spacing.lg, gap: spacing.md },
});
